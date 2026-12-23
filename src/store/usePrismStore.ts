import { AccessibilityInfo, Platform } from 'react-native';
import { create } from 'zustand';
import {
  AspectRatioMode,
  DownloadItem,
  LiveStreamFormat,
  PlaybackEngine,
  Profile,
  SeriesEpisode,
  SmoothMotionMode,
  StreamItem,
  UiAnimationMode,
} from '@/types/iptv';
import {
  getPref,
  listDownloads,
  listFavoriteIds,
  listProfiles,
  setPref,
  toggleFavoriteDb,
  updateXtreamLiveFormat,
} from '@/db/database';
import { selectInitialEngine } from '@/services/streamRouter';
import { scheduleAutoLocalBackup } from '@/services/backupService';
import { runBackgroundDeltaSync } from '@/providers/unifiedSync';
import { syncNativeBackgroundDownloads } from '@/services/downloadManager';

let deltaSyncInFlight = false;
let deltaSyncNoticeTimer: ReturnType<typeof setTimeout> | null = null;

interface PrismStore {
  isHydrated: boolean;
  profiles: Profile[];
  activeProfileId: string | null;
  downloads: DownloadItem[];
  favorites: string[];
  unlockedCategoryIds: Record<string, boolean>;
  catalogVersion: number;

  // Playback state
  nowPlaying: StreamItem | null;
  activePlaylist: StreamItem[];
  activeEpisodeQueue: SeriesEpisode[];
  resumeSeekSec: number;
  activeEngine: PlaybackEngine;
  isPlaying: boolean;
  externalSubtitleUri: string | null;
  subtitleDelayMs: number;
  multiviewIds: string[];
  multiviewAudioIdx: number;

  // Motion / 60 FPS & Network Preferences
  yadif2xEnabled: boolean;
  smoothMotionMode: SmoothMotionMode;
  aspectRatioMode: AspectRatioMode;
  networkCachingMs: number;
  liveFormat: LiveStreamFormat;
  userAgent: string;
  openSubtitlesApiKey: string;
  tmdbApiKey: string;
  autoDeleteWatchedDownloads: boolean;
  autoLocalBackupEnabled: boolean;

  // Accessibility / Liquid Glass & UI Animations
  reduceTransparency: boolean;
  uiAnimationMode: UiAnimationMode;
  deltaSyncNotice: string | null;
  hydrationError: string | null;

  // Actions
  hydrate: () => Promise<void>;
  refreshProfiles: () => Promise<void>;
  setActiveProfileId: (id: string | null) => Promise<void>;
  bumpCatalogVersion: () => void;
  setDeltaSyncNotice: (msg: string | null) => void;
  triggerBackgroundDeltaSync: (force?: boolean) => Promise<void>;
  setNowPlaying: (
    item: StreamItem | null,
    opts?: { seekSec?: number; playlist?: StreamItem[]; episodeQueue?: SeriesEpisode[] }
  ) => void;
  setActiveEngine: (engine: PlaybackEngine) => void;
  setIsPlaying: (playing: boolean) => void;
  setExternalSubtitle: (uri: string | null) => void;
  setSubtitleDelayMs: (ms: number) => void;
  toggleYadif2x: () => void;
  setSmoothMotionMode: (mode: SmoothMotionMode) => void;
  setAspectRatioMode: (mode: AspectRatioMode) => void;
  setNetworkCachingMs: (ms: number) => void;
  setUiAnimationMode: (mode: UiAnimationMode) => void;
  setLiveFormat: (fmt: LiveStreamFormat) => void;
  setUserAgent: (ua: string) => void;
  setOpenSubtitlesApiKey: (key: string) => void;
  setTmdbApiKey: (key: string) => void;
  toggleAutoDeleteWatchedDownloads: () => void;
  toggleAutoLocalBackupEnabled: () => void;
  unlockCategory: (catId: string) => void;
  toggleFavorite: (streamId: string) => Promise<void>;
  upsertDownloadState: (item: DownloadItem) => void;
  updateDownloadProgress: (
    id: string,
    progress: number,
    status: DownloadItem['status'],
    extra?: Partial<DownloadItem>
  ) => void;
  removeDownloadState: (id: string) => void;
  setMultiviewIds: (ids: string[]) => void;
  setMultiviewAudioIdx: (idx: number) => void;
}

let reduceTransparencySubscribed = false;

export const usePrismStore = create<PrismStore>((set, get) => ({
  isHydrated: false,
  profiles: [],
  activeProfileId: null,
  downloads: [],
  favorites: [],
  unlockedCategoryIds: {},
  catalogVersion: 0,

  nowPlaying: null,
  activePlaylist: [],
  activeEpisodeQueue: [],
  resumeSeekSec: 0,
  activeEngine: 'VLCKit',
  isPlaying: false,
  externalSubtitleUri: null,
  subtitleDelayMs: 0,
  multiviewIds: [],
  multiviewAudioIdx: 0,

  yadif2xEnabled: false,
  smoothMotionMode: 'smooth60',
  aspectRatioMode: 'contain',
  networkCachingMs: 4000,
  liveFormat: 'ts',
  userAgent: 'VLC/3.0.20 LibVLC',
  openSubtitlesApiKey: '',
  tmdbApiKey: '',
  autoDeleteWatchedDownloads: false,
  autoLocalBackupEnabled: true,
  reduceTransparency: false,
  uiAnimationMode: 'subtle',
  deltaSyncNotice: null,
  hydrationError: null,

  hydrate: async () => {
    set({ hydrationError: null });
    try {
      const [profiles, favs, dls, savedActiveId, yadif, motion, aspectStr, cachingStr, uiAnim, fmt, ua, osKey, tmdbKey, autoDelStr, autoBakStr, reduceTrans] =
        await Promise.all([
          listProfiles(),
          listFavoriteIds(),
          listDownloads(),
          getPref('activeProfileId', ''),
          getPref('yadif2xEnabled', '0'),
          getPref('smoothMotionMode', 'smooth60'),
          getPref('aspectRatioMode', 'contain'),
          getPref('networkCachingMs', '4000'),
          getPref('uiAnimationMode', 'subtle'),
          getPref('liveFormat', 'ts'),
          getPref('userAgent', 'VLC/3.0.20 LibVLC'),
          getPref('openSubtitlesApiKey', ''),
          getPref('tmdbApiKey', ''),
          getPref('autoDeleteWatchedDownloads', '0'),
          getPref('autoLocalBackupEnabled', '1'),
          Platform.OS === 'ios' && typeof AccessibilityInfo.isReduceTransparencyEnabled === 'function'
            ? AccessibilityInfo.isReduceTransparencyEnabled().catch(() => false)
            : Promise.resolve(false),
        ]);

      if (!reduceTransparencySubscribed && Platform.OS === 'ios') {
        reduceTransparencySubscribed = true;
        AccessibilityInfo.addEventListener('reduceTransparencyChanged', (val) => {
          set({ reduceTransparency: val });
        });
      }

      const resolvedActive =
        savedActiveId && profiles.some((p) => p.id === savedActiveId)
          ? savedActiveId
          : profiles[0]?.id ?? null;

      const resolvedUiAnim: UiAnimationMode =
        uiAnim === 'off' || uiAnim === 'subtle' || uiAnim === 'dynamic' ? uiAnim : 'subtle';

      set((s) => {
        const liveMap = new Map(s.downloads.map((d) => [d.id, d]));
        const mergedDownloads = dls.map((d) => liveMap.get(d.id) ?? d);
        return {
          profiles,
          activeProfileId: resolvedActive,
          favorites: favs,
          downloads: mergedDownloads,
          yadif2xEnabled: yadif === '1',
          smoothMotionMode: (motion as SmoothMotionMode) || 'smooth60',
          aspectRatioMode:
            aspectStr === 'stretch' || aspectStr === 'contain' || aspectStr === 'fill' || aspectStr === '16:9'
              ? aspectStr
              : 'contain',
          networkCachingMs: Number(cachingStr) || 4000,
          uiAnimationMode: resolvedUiAnim,
          liveFormat: (fmt as LiveStreamFormat) || 'ts',
          userAgent: ua || 'VLC/3.0.20 LibVLC',
          openSubtitlesApiKey: osKey || '',
          tmdbApiKey: tmdbKey || '',
          autoDeleteWatchedDownloads: autoDelStr === '1',
          autoLocalBackupEnabled: autoBakStr !== '0',
          reduceTransparency: reduceTrans,
          isHydrated: true,
        };
      });

      await syncNativeBackgroundDownloads((id, progress, status, extra) =>
        usePrismStore.getState().updateDownloadProgress(id, progress, status, extra)
      );
    } catch (err: unknown) {
      set({
        hydrationError:
          err instanceof Error ? err.message : 'Yerel veritabanı açılamadı.',
        isHydrated: true,
      });
    }
  },

  refreshProfiles: async () => {
    const profiles = await listProfiles();
    const current = get().activeProfileId;
    const nextActive =
      current && profiles.some((p) => p.id === current) ? current : profiles[0]?.id ?? null;
    set({ profiles, activeProfileId: nextActive, catalogVersion: get().catalogVersion + 1 });
    scheduleAutoLocalBackup();
  },

  setActiveProfileId: async (id) => {
    set({
      activeProfileId: id,
      catalogVersion: get().catalogVersion + 1,
      unlockedCategoryIds: {},
      multiviewIds: [],
      multiviewAudioIdx: 0,
      activePlaylist: [],
    });
    await setPref('activeProfileId', id ?? '');
    scheduleAutoLocalBackup();
  },

  bumpCatalogVersion: () => set((s) => ({ catalogVersion: s.catalogVersion + 1 })),

  setDeltaSyncNotice: (msg) => set({ deltaSyncNotice: msg }),

  triggerBackgroundDeltaSync: async (force = false) => {
    if (deltaSyncInFlight) return;
    const { activeProfileId, profiles, liveFormat } = get();
    const profile = profiles.find((p) => p.id === activeProfileId);
    if (!profile) return;

    if (!force && profile.lastSyncedAt) {
      const lastMs = Date.parse(profile.lastSyncedAt);
      if (Number.isFinite(lastMs) && Date.now() - lastMs < 6 * 60 * 60 * 1000) {
        return;
      }
    }

    deltaSyncInFlight = true;
    try {
      const result = await runBackgroundDeltaSync(
        profile,
        liveFormat,
        () => !get().profiles.some((p) => p.id === profile.id)
      );
      if (!result || !get().profiles.some((p) => p.id === profile.id)) return;

      set((s) => ({
        profiles: s.profiles.map((p) =>
          p.id === result.updatedProfile.id ? result.updatedProfile : p
        ),
        catalogVersion: result.addedCount > 0 ? s.catalogVersion + 1 : s.catalogVersion,
        deltaSyncNotice:
          result.addedCount > 0
            ? `${result.addedCount.toLocaleString('tr-TR')} yeni içerik eklendi`
            : s.deltaSyncNotice,
      }));

      if (result.addedCount > 0) {
        if (deltaSyncNoticeTimer) clearTimeout(deltaSyncNoticeTimer);
        deltaSyncNoticeTimer = setTimeout(() => {
          set({ deltaSyncNotice: null });
          deltaSyncNoticeTimer = null;
        }, 5000);
      }
    } finally {
      deltaSyncInFlight = false;
    }
  },

  setNowPlaying: (item, opts) =>
    set((s) => {
      if (!item) {
        return {
          nowPlaying: null,
          activePlaylist: [],
          activeEpisodeQueue: [],
          resumeSeekSec: 0,
          activeEngine: 'VLCKit',
          isPlaying: false,
          externalSubtitleUri: null,
          subtitleDelayMs: 0,
        };
      }
      return {
        nowPlaying: item,
        activePlaylist:
          opts?.playlist ?? (item.kind === 'live' && !opts?.episodeQueue ? s.activePlaylist : []),
        activeEpisodeQueue: opts?.episodeQueue ?? [],
        resumeSeekSec: opts?.seekSec ?? 0,
        activeEngine: selectInitialEngine(item),
        isPlaying: true,
        externalSubtitleUri: null,
        subtitleDelayMs: 0,
      };
    }),

  setActiveEngine: (engine) => set({ activeEngine: engine }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setExternalSubtitle: (uri) => set({ externalSubtitleUri: uri }),
  setSubtitleDelayMs: (ms) => set({ subtitleDelayMs: ms }),

  toggleYadif2x: () => {
    const next = !get().yadif2xEnabled;
    set({ yadif2xEnabled: next });
    setPref('yadif2xEnabled', next ? '1' : '0').catch(() => {});
  },

  setSmoothMotionMode: (mode) => {
    set({ smoothMotionMode: mode });
    setPref('smoothMotionMode', mode).catch(() => {});
  },

  setAspectRatioMode: (mode) => {
    set({ aspectRatioMode: mode });
    setPref('aspectRatioMode', mode).catch(() => {});
  },

  setNetworkCachingMs: (ms) => {
    set({ networkCachingMs: ms });
    setPref('networkCachingMs', String(ms)).catch(() => {});
  },

  setUiAnimationMode: (mode) => {
    set({ uiAnimationMode: mode });
    setPref('uiAnimationMode', mode).catch(() => {});
  },

  setLiveFormat: (fmt) => {
    set({ liveFormat: fmt });
    setPref('liveFormat', fmt).catch(() => {});
    updateXtreamLiveFormat(fmt)
      .then(() => set((s) => ({ catalogVersion: s.catalogVersion + 1 })))
      .catch(() => {});
  },

  setUserAgent: (ua) => {
    set({ userAgent: ua });
    setPref('userAgent', ua).catch(() => {});
  },

  setOpenSubtitlesApiKey: (key) => {
    set({ openSubtitlesApiKey: key });
    setPref('openSubtitlesApiKey', key).catch(() => {});
  },

  setTmdbApiKey: (key) => {
    set({ tmdbApiKey: key });
    setPref('tmdbApiKey', key).catch(() => {});
  },

  toggleAutoDeleteWatchedDownloads: () => {
    const next = !get().autoDeleteWatchedDownloads;
    set({ autoDeleteWatchedDownloads: next });
    setPref('autoDeleteWatchedDownloads', next ? '1' : '0').catch(() => {});
  },

  toggleAutoLocalBackupEnabled: () => {
    const next = !get().autoLocalBackupEnabled;
    set({ autoLocalBackupEnabled: next });
    setPref('autoLocalBackupEnabled', next ? '1' : '0').catch(() => {});
    if (next) {
      scheduleAutoLocalBackup(300);
    }
  },

  unlockCategory: (catId) =>
    set((s) => ({
      unlockedCategoryIds: { ...s.unlockedCategoryIds, [catId]: true },
    })),

  toggleFavorite: async (streamId) => {
    const added = await toggleFavoriteDb(streamId);
    set((s) => ({
      favorites: added
        ? [streamId, ...s.favorites.filter((id) => id !== streamId)]
        : s.favorites.filter((id) => id !== streamId),
    }));
    scheduleAutoLocalBackup();
  },

  upsertDownloadState: (item) =>
    set((s) => {
      const exists = s.downloads.some((d) => d.id === item.id);
      return {
        downloads: exists
          ? s.downloads.map((d) => (d.id === item.id ? item : d))
          : [item, ...s.downloads],
      };
    }),

  updateDownloadProgress: (id, progress, status, extra) =>
    set((s) => ({
      downloads: s.downloads.map((d) => (d.id === id ? { ...d, progress, status, ...extra } : d)),
    })),

  removeDownloadState: (id) =>
    set((s) => ({
      downloads: s.downloads.filter((d) => d.id !== id),
    })),

  setMultiviewIds: (ids) => set({ multiviewIds: ids }),
  setMultiviewAudioIdx: (idx) => set({ multiviewAudioIdx: idx }),
}));
