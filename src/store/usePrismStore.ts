import { create } from 'zustand';
import {
  Category,
  DownloadItem,
  PlaybackEngine,
  Profile,
  SmoothMotionMode,
  StreamItem,
  WatchProgress,
} from '@/types/iptv';
import { DEMO_CATEGORIES, DEMO_PROFILES, DEMO_STREAMS } from '@/data/demoCatalog';
import { selectInitialEngine } from '@/services/streamRouter';

interface PrismStore {
  profiles: Profile[];
  categories: Category[];
  streams: StreamItem[];
  downloads: DownloadItem[];
  favorites: string[];
  watchProgress: Record<string, WatchProgress>;
  unlockedCategoryIds: Record<string, boolean>;

  // Playback state
  nowPlaying: StreamItem | null;
  activeEngine: PlaybackEngine;
  isPlaying: boolean;
  externalSubtitleUri: string | null;
  subtitleDelayMs: number;
  multiviewIds: string[];
  multiviewAudioIdx: number;

  // Motion / 60 FPS & Network Preferences
  yadif2xEnabled: boolean;
  smoothMotionMode: SmoothMotionMode;
  userAgent: string;
  openSubtitlesApiKey: string;

  // Actions
  setNowPlaying: (item: StreamItem | null) => void;
  setActiveEngine: (engine: PlaybackEngine) => void;
  setIsPlaying: (playing: boolean) => void;
  setExternalSubtitle: (uri: string | null) => void;
  setSubtitleDelayMs: (ms: number) => void;
  toggleYadif2x: () => void;
  setSmoothMotionMode: (mode: SmoothMotionMode) => void;
  setUserAgent: (ua: string) => void;
  setOpenSubtitlesApiKey: (key: string) => void;
  toggleCategoryHidden: (catId: string) => void;
  toggleCategoryLocked: (catId: string) => void;
  unlockCategory: (catId: string) => void;
  addProfile: (p: Profile) => void;
  toggleProfileActive: (id: string) => void;
  setCatalog: (categories: Category[], streams: StreamItem[]) => void;
  updateStreamSnapshot: (streamId: string, snapshotUri: string) => void;
  upsertDownloadState: (item: DownloadItem) => void;
  updateDownloadProgress: (id: string, progress: number, status: DownloadItem['status']) => void;
  removeDownloadState: (id: string) => void;
  setMultiviewAudioIdx: (idx: number) => void;
  toggleFavorite: (streamId: string) => void;
}

export const usePrismStore = create<PrismStore>((set) => ({
  profiles: DEMO_PROFILES,
  categories: DEMO_CATEGORIES,
  streams: DEMO_STREAMS,
  downloads: [
    {
      id: 'dl-demo-1',
      streamId: 'mv-dune',
      title: 'Çölün Yankısı: Bölüm İki',
      subtitle: '4K Dolby Vision · MKV · 6.4 GB',
      remoteUrl: DEMO_STREAMS[6].streamUrl,
      localUri: DEMO_STREAMS[6].streamUrl,
      backdropUrl: DEMO_STREAMS[6].backdropUrl,
      progress: 1,
      sizeLabel: '6.4 GB',
      status: 'done',
    },
  ],
  favorites: ['ch-trt1', 'mv-dune'],
  watchProgress: {
    'mv-dune': {
      streamId: 'mv-dune',
      positionSec: 4120,
      durationSec: 9960,
      updatedAt: new Date().toISOString(),
      completed: false,
    },
  },
  unlockedCategoryIds: {},

  nowPlaying: DEMO_STREAMS[0],
  activeEngine: 'AVPlayer',
  isPlaying: false,
  externalSubtitleUri: null,
  subtitleDelayMs: 0,
  multiviewIds: ['ch-trt1', 'ch-bein1', 'ch-ssport', 'ch-bbcearth'],
  multiviewAudioIdx: 0,

  yadif2xEnabled: true,
  smoothMotionMode: 'smooth60',
  userAgent: 'VLC/3.0.20 LibVLC',
  openSubtitlesApiKey: '',

  setNowPlaying: (item) =>
    set({
      nowPlaying: item,
      activeEngine: item ? selectInitialEngine(item) : 'AVPlayer',
      isPlaying: Boolean(item),
      externalSubtitleUri: null,
      subtitleDelayMs: 0,
    }),

  setActiveEngine: (engine) => set({ activeEngine: engine }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setExternalSubtitle: (uri) => set({ externalSubtitleUri: uri }),
  setSubtitleDelayMs: (ms) => set({ subtitleDelayMs: ms }),
  toggleYadif2x: () => set((s) => ({ yadif2xEnabled: !s.yadif2xEnabled })),
  setSmoothMotionMode: (mode) => set({ smoothMotionMode: mode }),
  setUserAgent: (ua) => set({ userAgent: ua }),
  setOpenSubtitlesApiKey: (key) => set({ openSubtitlesApiKey: key }),

  toggleCategoryHidden: (catId) =>
    set((s) => ({
      categories: s.categories.map((c) =>
        c.id === catId ? { ...c, isHidden: !c.isHidden } : c
      ),
    })),

  toggleCategoryLocked: (catId) =>
    set((s) => {
      const nextUnlocked = { ...s.unlockedCategoryIds };
      delete nextUnlocked[catId];
      return {
        categories: s.categories.map((c) =>
          c.id === catId ? { ...c, isLocked: !c.isLocked } : c
        ),
        unlockedCategoryIds: nextUnlocked,
      };
    }),

  unlockCategory: (catId) =>
    set((s) => ({
      unlockedCategoryIds: { ...s.unlockedCategoryIds, [catId]: true },
    })),

  addProfile: (p) => set((s) => ({ profiles: [...s.profiles, p] })),

  toggleProfileActive: (id) =>
    set((s) => ({
      profiles: s.profiles.map((p) => (p.id === id ? { ...p, active: !p.active } : p)),
    })),

  setCatalog: (categories, streams) => set({ categories, streams }),

  updateStreamSnapshot: (streamId, snapshotUri) =>
    set((s) => ({
      streams: s.streams.map((st) =>
        st.id === streamId ? { ...st, snapshotUri } : st
      ),
    })),

  upsertDownloadState: (item) =>
    set((s) => {
      const exists = s.downloads.some((d) => d.id === item.id);
      return {
        downloads: exists
          ? s.downloads.map((d) => (d.id === item.id ? item : d))
          : [item, ...s.downloads],
      };
    }),

  updateDownloadProgress: (id, progress, status) =>
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, progress, status } : d
      ),
    })),

  removeDownloadState: (id) =>
    set((s) => ({
      downloads: s.downloads.filter((d) => d.id !== id),
    })),

  setMultiviewAudioIdx: (idx) => set({ multiviewAudioIdx: idx }),

  toggleFavorite: (streamId) =>
    set((s) => ({
      favorites: s.favorites.includes(streamId)
        ? s.favorites.filter((id) => id !== streamId)
        : [...s.favorites, streamId],
    })),
}));
