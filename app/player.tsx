import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Brightness from 'expo-brightness';
import { useEventListener } from 'expo';
import { useKeepAwake } from 'expo-keep-awake';
import { VideoAirPlayButton, VideoView, useVideoPlayer } from 'expo-video';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { PrismBgDownload, PrismVlcView, PrismVlcViewRef, VlcStats, VlcTrack } from '../modules/prism-vlc';
import { syncDefaultOrientation } from '@/utils/responsive';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { getFallbackEngine } from '@/services/streamRouter';
import { findAlternativeQualityStreams, saveWatchProgress } from '@/db/database';
import { scheduleAutoLocalBackup } from '@/services/backupService';
import { cleanupWatchedOfflineDownload } from '@/services/downloadManager';
import { resolveStalkerPlayback } from '@/providers/stalkerAdapter';
import { buildXtreamCatchupUrl, fetchXtreamCatchupEpg } from '@/providers/xtreamAdapter';
import { downloadSubtitleToCache, searchOpenSubtitles } from '@/services/openSubtitles';
import { detectChannelQuality } from '@/utils/channelQuality';
import {
  AspectRatioMode,
  CatchupProgram,
  OpenSubtitleResult,
  SeriesEpisode,
  StreamItem,
} from '@/types/iptv';

const PLAYBACK_RATES = [0.5, 1.0, 1.25, 1.5, 2.0] as const;
const ASPECT_MODES: AspectRatioMode[] = ['stretch', 'contain', 'fill', '16:9'];
const ASPECT_LABELS: Record<AspectRatioMode, string> = {
  stretch: 'Tam Doldur',
  contain: 'Orijinal',
  fill: 'Yakınlaştır',
  '16:9': '16:9',
};

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function PlayerScreen() {
  useKeepAwake();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const vlcRef = useRef<PrismVlcViewRef>(null);
  const videoViewRef = useRef<VideoView>(null);
  const progressRef = useRef({ currentTime: 0, duration: 0 });
  const lastSavedRef = useRef(0);
  const didInitialSeekRef = useRef<string | null>(null);
  const pendingSeekRef = useRef(0);
  const fallbackAttemptedRef = useRef(false);
  const nowPlayingRef = useRef<StreamItem | null>(null);
  const seekBarWidthRef = useRef(0);

  const {
    nowPlaying,
    activePlaylist,
    activeEpisodeQueue,
    downloads,
    profiles,
    activeProfileId,
    unlockedCategoryIds,
    resumeSeekSec,
    activeEngine,
    isPlaying,
    yadif2xEnabled,
    smoothMotionMode,
    aspectRatioMode: aspectMode,
    networkCachingMs,
    liveFormat,
    userAgent,
    openSubtitlesApiKey,
    externalSubtitleUri,
    subtitleDelayMs,
    setNowPlaying,
    setActiveEngine,
    setIsPlaying,
    setSmoothMotionMode,
    setAspectRatioMode,
    setExternalSubtitle,
    setSubtitleDelayMs,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;
  const [resolvedStalker, setResolvedStalker] = useState<{
    streamId: string;
    url: string;
    headers: Record<string, string>;
  } | null>(null);

  const [hudVisible, setHudVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [progressState, setProgressState] = useState({ currentTime: 0, duration: 0 });
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [isHold2x, setIsHold2x] = useState(false);
  const isHold2xRef = useRef(false);
  const savedRateRef = useRef<number>(1.0);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const lastSeekGuardRef = useRef<{ targetSec: number; atMs: number } | null>(null);
  const [volume, setVolume] = useState<number>(1.0);
  const volumeRef = useRef<number>(1.0);
  const [brightness, setBrightness] = useState<number>(0.7);
  const brightnessRef = useRef<number>(0.7);
  const initialBrightnessRef = useRef<number | null>(null);
  const didChangeBrightnessRef = useRef(false);
  const navigatingToMultiviewRef = useRef(false);
  const panStartValueRef = useRef<number>(0.7);
  const panModeRef = useRef<'brightness' | 'volume' | null>(null);
  const [osdIndicator, setOsdIndicator] = useState<{
    kind: 'brightness' | 'volume';
    value: number;
  } | null>(null);
  const osdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seekToast, setSeekToast] = useState<'-10 sn' | '+10 sn' | null>(null);
  const seekToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [screenLocked, setScreenLocked] = useState(false);
  const [unlockHintVisible, setUnlockHintVisible] = useState(false);
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [sleepTarget, setSleepTarget] = useState<
    { type: 'timer'; endsAt: number } | { type: 'episode_end' } | null
  >(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(null);
  const [autoNextDismissedId, setAutoNextDismissedId] = useState<string | null>(null);
  const [nerdStatsOpen, setNerdStatsOpen] = useState(false);
  const [streamStats, setStreamStats] = useState<VlcStats>({
    engine: activeEngine,
    width: 0,
    height: 0,
    bitrateKbps: 0,
    fps: 0,
    lostPictures: 0,
  });

  const [audioTracks, setAudioTracks] = useState<VlcTrack[]>([]);
  const [subTracks, setSubTracks] = useState<VlcTrack[]>([]);
  const [audioIdx, setAudioIdx] = useState<number | undefined>(undefined);
  const [subIdx, setSubIdx] = useState<number | undefined>(undefined);
  const [subResults, setSubResults] = useState<OpenSubtitleResult[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subHint, setSubHint] = useState<string | null>(null);
  const [altQualities, setAltQualities] = useState<StreamItem[]>([]);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [catchupPrograms, setCatchupPrograms] = useState<CatchupProgram[]>([]);
  const [catchupLoading, setCatchupLoading] = useState(false);

  const hasNativeSystemVolume =
    (Platform.OS === 'ios' || Platform.OS === 'android') &&
    Boolean(PrismBgDownload?.setSystemVolume);
  const isLocalFile = Boolean(
    nowPlaying?.streamUrl &&
      (nowPlaying.streamUrl.startsWith('file://') || nowPlaying.streamUrl.startsWith('/'))
  );
  const isStalkerStream = Boolean(
    nowPlaying &&
      !isLocalFile &&
      (activeProfile?.type === 'stalker' || nowPlaying.id.includes('_stk_'))
  );
  const sourceUrl = isStalkerStream
    ? resolvedStalker?.streamId === nowPlaying?.id
      ? resolvedStalker?.url || ''
      : ''
    : nowPlaying?.streamUrl || '';
  const sourceHeaders = isStalkerStream
    ? resolvedStalker?.streamId === nowPlaying?.id
      ? resolvedStalker?.headers
      : undefined
    : nowPlaying?.httpHeaders;

  const persistProgress = (
    item: StreamItem | null,
    currentTime: number,
    duration: number,
    completed = false
  ) => {
    if (!item || item.kind === 'live') return;
    if (!completed && currentTime <= 15) return;
    const ratio = duration > 0 ? currentTime / duration : 0;
    const isDone = completed || ratio > 0.92;
    saveWatchProgress({
      streamId: item.id,
      positionSec: currentTime,
      durationSec: duration,
      updatedAt: new Date().toISOString(),
      completed: isDone,
    })
      .then(() => {
        scheduleAutoLocalBackup();
        const state = usePrismStore.getState();
        if (state.autoDeleteWatchedDownloads && (completed || ratio >= 0.95)) {
          cleanupWatchedOfflineDownload(
            item.id,
            completed ? 1 : ratio,
            state.downloads,
            state.removeDownloadState
          ).catch(() => {});
        }
      })
      .catch(() => {});
  };

  const nextEpisode = useMemo<SeriesEpisode | null>(() => {
    if (!nowPlaying || nowPlaying.kind !== 'series' || activeEpisodeQueue.length === 0) return null;
    const epIdMatch = nowPlaying.id.match(/_ep_(.+)$/);
    const currentEpId = epIdMatch ? epIdMatch[1] : null;
    const idx = activeEpisodeQueue.findIndex(
      (ep) => (currentEpId && ep.id === currentEpId) || ep.streamUrl === nowPlaying.streamUrl
    );
    if (idx >= 0 && idx + 1 < activeEpisodeQueue.length) {
      return activeEpisodeQueue[idx + 1];
    }
    return null;
  }, [nowPlaying, activeEpisodeQueue]);

  const playNextEpisode = useCallback(() => {
    if (!nowPlaying || !nextEpisode) return;
    const baseSeriesId = nowPlaying.id.replace(/_ep_.+$/, '');
    const nextStreamId = `${baseSeriesId}_ep_${nextEpisode.id}`;
    const offlineItem = downloads.find(
      (d) => d.status === 'done' && d.streamId === nextStreamId && d.localUri
    );
    const resolvedUrl = offlineItem ? offlineItem.localUri : nextEpisode.streamUrl;
    const ext = offlineItem
      ? offlineItem.localUri.split('.').pop()?.toLowerCase()
      : nextEpisode.containerExt;
    const seriesTitle = nowPlaying.name.split(' · S')[0] || nowPlaying.name;
    const epStream: StreamItem = {
      id: nextStreamId,
      profileId: offlineItem ? 'offline' : nowPlaying.profileId,
      categoryId: offlineItem ? 'offline' : nowPlaying.categoryId,
      kind: 'series',
      name: `${seriesTitle} · S${nextEpisode.seasonNum} B${nextEpisode.episodeNum}`,
      streamUrl: resolvedUrl,
      logoUrl: nowPlaying.logoUrl,
      backdropUrl: offlineItem?.backdropUrl || nextEpisode.stillUrl || nowPlaying.backdropUrl,
      containerExt: ext,
      epgNow: nextEpisode.title,
      engineHint:
        ext === 'mkv' || ext === 'avi' || ext === 'ts' || ext === 'flv' || ext === 'm2ts'
          ? 'VLCKit'
          : 'AVPlayer',
    };
    setAutoNextCountdown(null);
    setNowPlaying(epStream, { episodeQueue: activeEpisodeQueue, seekSec: 0 });
  }, [nowPlaying, nextEpisode, downloads, activeEpisodeQueue, setNowPlaying]);

  // Load alternative quality sources (4K / FHD / HD / HEVC) for live channels
  useEffect(() => {
    let cancelled = false;
    setQualityMenuOpen(false);
    if (!nowPlaying || nowPlaying.kind !== 'live') {
      setAltQualities([]);
      return;
    }
    findAlternativeQualityStreams(nowPlaying, unlockedCategoryIds)
      .then((list) => {
        if (!cancelled) setAltQualities(list);
      })
      .catch(() => {
        if (!cancelled) setAltQualities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [nowPlaying?.id, nowPlaying?.kind, nowPlaying?.name, unlockedCategoryIds]);

  // Lazily load Catch-Up EPG programs when drawer opens for tv_archive channels
  useEffect(() => {
    let cancelled = false;
    if (
      !drawerOpen ||
      !nowPlaying ||
      nowPlaying.kind !== 'live' ||
      activeProfile?.type !== 'xtream' ||
      !(nowPlaying.catchupDays && nowPlaying.catchupDays > 0) ||
      !nowPlaying.remoteId
    ) {
      return;
    }
    setCatchupLoading(true);
    fetchXtreamCatchupEpg(activeProfile, nowPlaying.remoteId)
      .then((items) => {
        if (!cancelled) setCatchupPrograms(items);
      })
      .catch(() => {
        if (!cancelled) setCatchupPrograms([]);
      })
      .finally(() => {
        if (!cancelled) setCatchupLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [drawerOpen, nowPlaying?.id, nowPlaying?.kind, nowPlaying?.catchupDays, nowPlaying?.remoteId, activeProfile]);

  useEffect(() => {
    if (!nowPlaying || !isStalkerStream || !activeProfile) {
      setResolvedStalker(null);
      return;
    }
    let cancelled = false;
    setResolvedStalker(null);
    resolveStalkerPlayback(activeProfile, nowPlaying.streamUrl, nowPlaying.kind)
      .then((res) => {
        if (!cancelled) {
          setResolvedStalker({ streamId: nowPlaying.id, url: res.url, headers: res.headers });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Stalker akışı çözümlenemedi.';
          Alert.alert('Stalker oynatma hatası', msg);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [nowPlaying?.id, nowPlaying?.streamUrl, nowPlaying?.kind, isStalkerStream, activeProfile]);

  const avPlayerSource = useMemo(() => {
    if (activeEngine !== 'AVPlayer' || !sourceUrl) return null;
    const mergedHeaders: Record<string, string> = {
      'User-Agent': sourceHeaders?.['User-Agent'] || userAgent,
      ...(sourceHeaders ?? {}),
    };
    return { uri: sourceUrl, headers: mergedHeaders };
  }, [activeEngine, sourceUrl, sourceHeaders, userAgent]);

  const avPlayer = useVideoPlayer(avPlayerSource, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.5;
    p.play();
  });

  useEventListener(avPlayer, 'statusChange', ({ status, error }) => {
    if (activeEngine !== 'AVPlayer') return;
    if (status === 'loading') {
      setIsBuffering(true);
    } else if (status === 'readyToPlay') {
      setIsBuffering(false);
      avPlayer.preservesPitch = true;
      avPlayer.playbackRate = playbackRate;
      const targetSeek = pendingSeekRef.current;
      if (nowPlaying && targetSeek > 5 && didInitialSeekRef.current !== nowPlaying.id) {
        didInitialSeekRef.current = nowPlaying.id;
        avPlayer.currentTime = targetSeek;
      }
      if (isPlaying) avPlayer.play();
    } else if (status === 'error') {
      setIsBuffering(false);
      if (!fallbackAttemptedRef.current) {
        fallbackAttemptedRef.current = true;
        handleEngineFallback();
      } else {
        Alert.alert('Oynatma hatası', error?.message || 'Yayın açılamadı.');
      }
    }
  });

  useEventListener(avPlayer, 'playingChange', ({ isPlaying: nowActive }) => {
    if (activeEngine !== 'AVPlayer') return;
    if (nowActive) {
      setIsBuffering(false);
    }
  });

  useEventListener(avPlayer, 'videoTrackChange', ({ videoTrack }) => {
    if (activeEngine !== 'AVPlayer') return;
    setStreamStats({
      engine: 'AVPlayer',
      width: videoTrack?.size?.width ? Math.round(videoTrack.size.width) : 0,
      height: videoTrack?.size?.height ? Math.round(videoTrack.size.height) : 0,
      bitrateKbps: videoTrack?.bitrate ? Math.round(videoTrack.bitrate / 1000) : 0,
      fps: videoTrack?.frameRate ? Math.round(videoTrack.frameRate) : 0,
      lostPictures: 0,
    });
  });

  useEventListener(avPlayer, 'timeUpdate', ({ currentTime }) => {
    if (activeEngine !== 'AVPlayer' || !nowPlaying) return;
    if (currentTime > 0 || currentTime !== progressRef.current.currentTime || avPlayer.playing) {
      setIsBuffering(false);
    }
    const dur = Number.isFinite(avPlayer.duration) ? avPlayer.duration : 0;
    progressRef.current = { currentTime, duration: dur };
    setProgressState({ currentTime, duration: dur });

    const now = Date.now();
    if (nowPlaying.kind !== 'live' && now - lastSavedRef.current > 5000 && currentTime > 15) {
      lastSavedRef.current = now;
      persistProgress(nowPlaying, currentTime, dur, false);
    }
  });

  useEventListener(avPlayer, 'playToEnd', () => {
    if (activeEngine !== 'AVPlayer' || !nowPlaying) return;
    persistProgress(
      nowPlaying,
      progressRef.current.duration || progressRef.current.currentTime,
      progressRef.current.duration,
      true
    );
    if (sleepTarget?.type === 'episode_end') {
      setSleepTarget(null);
      setIsPlaying(false);
      avPlayer.pause();
      router.back();
      return;
    }
    if (nextEpisode) playNextEpisode();
  });

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ScreenOrientation.unlockAsync().catch(() => {});
    }
    return () => {
      if (!navigatingToMultiviewRef.current) {
        syncDefaultOrientation();
      }
      if (
        Platform.OS !== 'web' &&
        didChangeBrightnessRef.current &&
        initialBrightnessRef.current !== null
      ) {
        Brightness.setBrightnessAsync(initialBrightnessRef.current).catch(() => {});
      }
      persistProgress(
        nowPlayingRef.current,
        progressRef.current.currentTime,
        progressRef.current.duration,
        false
      );
      setIsPlaying(false);
      setNowPlaying(null);
    };
  }, []);

  useEffect(() => {
    if (nowPlayingRef.current && nowPlayingRef.current.id !== nowPlaying?.id) {
      persistProgress(
        nowPlayingRef.current,
        progressRef.current.currentTime,
        progressRef.current.duration,
        false
      );
    }
    nowPlayingRef.current = nowPlaying;
    progressRef.current = { currentTime: 0, duration: 0 };
    setProgressState({ currentTime: 0, duration: 0 });
    lastSavedRef.current = 0;
    didInitialSeekRef.current = null;
    pendingSeekRef.current = resumeSeekSec;
    fallbackAttemptedRef.current = false;
    setIsBuffering(Boolean(nowPlaying));
    setPlaybackRate(1.0);
    setIsHold2x(false);
    setAutoNextCountdown(null);
    setAutoNextDismissedId(null);
    setStreamStats({
      engine: activeEngine,
      width: 0,
      height: 0,
      bitrateKbps: 0,
      fps: 0,
      lostPictures: 0,
    });
    setAudioTracks([]);
    setSubTracks([]);
    setAudioIdx(undefined);
    setSubIdx(undefined);
    setSubResults([]);
    lastSeekGuardRef.current = null;
    setScrubRatio(null);
    setCatchupPrograms([]);
    setSubHint(null);
    setQualityMenuOpen(false);
    setSleepMenuOpen(false);
    isHold2xRef.current = false;
  }, [nowPlaying?.id, resumeSeekSec]);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      if (isPlaying) avPlayer.play();
      else avPlayer.pause();
    } else {
      try {
        avPlayer.pause();
      } catch {}
    }
  }, [isPlaying, activeEngine, avPlayer]);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      avPlayer.preservesPitch = true;
      avPlayer.playbackRate = playbackRate;
    }
  }, [playbackRate, activeEngine, avPlayer]);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      avPlayer.volume = volume;
    }
  }, [volume, activeEngine, avPlayer]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    Brightness.getBrightnessAsync()
      .then((val) => {
        if (Number.isFinite(val)) {
          initialBrightnessRef.current = val;
          brightnessRef.current = val;
          setBrightness(val);
        }
      })
      .catch(() => {});
    PrismBgDownload?.getSystemVolume?.()
      .then((sysVol) => {
        if (Number.isFinite(sysVol)) {
          const clamped = Math.max(0, Math.min(1, sysVol));
          volumeRef.current = clamped;
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!unlockHintVisible) return;
    const t = setTimeout(() => setUnlockHintVisible(false), 3000);
    return () => clearTimeout(t);
  }, [unlockHintVisible]);

  useEffect(() => {
    if (!sleepTarget || sleepTarget.type !== 'timer') {
      setSleepRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTarget.endsAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        setSleepTarget(null);
        setIsPlaying(false);
        if (activeEngine === 'AVPlayer') avPlayer.pause();
        router.back();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sleepTarget, activeEngine, avPlayer, router, setIsPlaying]);

  // Auto next episode countdown when 15s remaining
  useEffect(() => {
    if (
      !nowPlaying ||
      nowPlaying.kind !== 'series' ||
      !nextEpisode ||
      sleepTarget?.type === 'episode_end' ||
      autoNextDismissedId === nowPlaying.id
    ) {
      setAutoNextCountdown(null);
      return;
    }
    const { currentTime, duration } = progressState;
    const remaining = duration - currentTime;
    if (duration > 30 && remaining > 0 && remaining <= 15) {
      setAutoNextCountdown((prev) => (prev === null ? 5 : prev));
    } else if (remaining > 16) {
      setAutoNextCountdown(null);
    }
  }, [nowPlaying, nextEpisode, progressState, sleepTarget, autoNextDismissedId]);

  useEffect(() => {
    if (autoNextCountdown === null || !isPlaying) return;
    if (autoNextCountdown <= 0) {
      playNextEpisode();
      return;
    }
    const t = setTimeout(() => {
      setAutoNextCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(t);
  }, [autoNextCountdown, isPlaying, playNextEpisode]);

  useEffect(() => {
    if (!hudVisible || !isPlaying || drawerOpen || sleepMenuOpen) return;
    const timer = setTimeout(() => setHudVisible(false), 4500);
    return () => clearTimeout(timer);
  }, [hudVisible, isPlaying, drawerOpen, sleepMenuOpen, nowPlaying?.id]);

  // Safety watchdog: never let buffering spinner stay stuck once playback is active
  useEffect(() => {
    if (!isBuffering || !isPlaying || !nowPlaying) return;
    const watchdog = setTimeout(() => setIsBuffering(false), 6000);
    return () => clearTimeout(watchdog);
  }, [isBuffering, isPlaying, nowPlaying?.id]);

  const handleEngineFallback = () => {
    if (progressRef.current.currentTime > 3) {
      pendingSeekRef.current = progressRef.current.currentTime;
    }
    didInitialSeekRef.current = null;
    setIsBuffering(true);
    setActiveEngine(getFallbackEngine(activeEngine));
  };

  if (!nowPlaying) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text style={styles.emptyTitle}>Oynatılacak yayın seçilmedi.</Text>
        <PrismPressable style={styles.backPill} onPress={() => router.back()}>
          <Text style={styles.backPillText}>Geri dön</Text>
        </PrismPressable>
      </View>
    );
  }

  const buildSubtitleQuery = (rawTitle: string): string => {
    const epMatch = rawTitle.match(/^(.+?)\s*·\s*S(\d+)\s*B(\d+)/i);
    if (epMatch) {
      return `${epMatch[1].trim()} S${epMatch[2].padStart(2, '0')}E${epMatch[3].padStart(2, '0')}`;
    }
    return rawTitle.replace(/\s*\(\d{4}\)\s*$/, '').trim();
  };

  const handleOpenSubtitles = async () => {
    if (!openSubtitlesApiKey.trim()) {
      Alert.alert(
        'OpenSubtitles',
        'Gerçek altyazı araması için Ayarlar’dan OpenSubtitles API anahtarı girebilirsiniz.'
      );
      return;
    }
    setSubLoading(true);
    try {
      const list = await searchOpenSubtitles(
        buildSubtitleQuery(nowPlaying.name),
        openSubtitlesApiKey
      );
      setSubResults(list);
    } catch (e: unknown) {
      Alert.alert('OpenSubtitles', e instanceof Error ? e.message : 'Altyazı araması başarısız.');
    } finally {
      setSubLoading(false);
    }
  };

  const handlePickSubtitle = async (res: OpenSubtitleResult) => {
    try {
      const localSrt = await downloadSubtitleToCache(res.fileId, openSubtitlesApiKey);
      if (localSrt) {
        setExternalSubtitle(localSrt);
        if (activeEngine !== 'VLCKit') {
          if (progressRef.current.currentTime > 3) {
            pendingSeekRef.current = progressRef.current.currentTime;
          }
          didInitialSeekRef.current = null;
          setActiveEngine('VLCKit');
        }
        Alert.alert('Altyazı eklendi', `${res.language} yüklendi.`);
      }
    } catch (e: unknown) {
      Alert.alert('Altyazı hatası', e instanceof Error ? e.message : 'İndirilemedi.');
    }
  };

  const applySeekToSec = (targetSec: number) => {
    const dur = progressRef.current.duration || progressState.duration;
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, targetSec)) : Math.max(0, targetSec);
    lastSeekGuardRef.current = { targetSec: clamped, atMs: Date.now() };
    progressRef.current = { currentTime: clamped, duration: dur };
    setProgressState({ currentTime: clamped, duration: dur });

    if (activeEngine === 'AVPlayer') {
      avPlayer.currentTime = clamped;
    } else {
      vlcRef.current?.seekTo(clamped).catch(() => {});
    }
  };

  const handleSeek = (deltaSec: number) => {
    Haptics.selectionAsync().catch(() => {});
    const baseTime = progressRef.current.currentTime || progressState.currentTime;
    const dur = progressRef.current.duration || progressState.duration;
    if (activeEngine === 'AVPlayer' && dur <= 0) {
      avPlayer.seekBy(deltaSec);
      return;
    }
    if (dur > 0) {
      applySeekToSec(baseTime + deltaSec);
    }
  };

  const handleScrubAtX = (locationX: number) => {
    const w = seekBarWidthRef.current;
    const dur = progressRef.current.duration || progressState.duration;
    if (w <= 0 || dur <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / w));
    applySeekToSec(ratio * dur);
  };

  const handleCycleAspect = () => {
    Haptics.selectionAsync().catch(() => {});
    const idx = ASPECT_MODES.indexOf(aspectMode);
    setAspectRatioMode(ASPECT_MODES[(idx + 1) % ASPECT_MODES.length]);
  };

  const handleCycleSmoothMotion = () => {
    Haptics.selectionAsync().catch(() => {});
    const order = ['off', 'smooth60', 'cinema120'] as const;
    const idx = order.indexOf(smoothMotionMode);
    setSmoothMotionMode(order[(idx + 1) % order.length]);
  };

  const handleCycleRate = () => {
    Haptics.selectionAsync().catch(() => {});
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
  };

  const handlePiP = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (activeEngine === 'AVPlayer' && videoViewRef.current) {
      try {
        await videoViewRef.current.startPictureInPicture();
      } catch {}
    } else {
      Alert.alert('Resim İçinde Resim', 'PiP modu yalnızca AVPlayer akışlarında desteklenir.');
    }
  };

  const isLive = nowPlaying.kind === 'live';
  const isTimeshift = isLive && nowPlaying.streamUrl.includes('/timeshift/');
  const isSeekableStream = !isLive || isTimeshift;
  const isLandscape = screenWidth > screenHeight;
  const hudTopOffset = isLandscape
    ? Math.max(Math.min(insets.top, 16), 12)
    : Math.max(insets.top + 8, 16);
  const effectiveCurrentTime =
    scrubRatio !== null && progressState.duration > 0
      ? scrubRatio * progressState.duration
      : progressState.currentTime;
  const progressRatio =
    isSeekableStream && progressState.duration > 0
      ? Math.max(0, Math.min(1, effectiveCurrentTime / progressState.duration))
      : 0;
  const elapsedLabel = !isSeekableStream ? 'CANLI' : fmtTime(effectiveCurrentTime);
  const remainingLabel =
    !isSeekableStream || progressState.duration <= 0
      ? isTimeshift
        ? 'Geçmiş Yayın'
        : 'Canlı Yayın'
      : `-${fmtTime(Math.max(0, progressState.duration - effectiveCurrentTime))}`;

  const fpsBadge =
    smoothMotionMode === 'cinema120'
      ? '120Hz'
      : smoothMotionMode === 'smooth60'
        ? '60 FPS'
        : 'Doğal';

  const showOsd = (kind: 'brightness' | 'volume', value: number) => {
    setOsdIndicator({ kind, value });
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = setTimeout(() => setOsdIndicator(null), 1100);
  };

  const triggerSeekToast = (label: '-10 sn' | '+10 sn') => {
    setSeekToast(label);
    if (seekToastTimerRef.current) clearTimeout(seekToastTimerRef.current);
    seekToastTimerRef.current = setTimeout(() => setSeekToast(null), 850);
  };

  const startHold2x = () => {
    if (isHold2xRef.current) return;
    isHold2xRef.current = true;
    savedRateRef.current = playbackRate;
    setIsHold2x(true);
    setPlaybackRate(2.0);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const endHold2x = () => {
    if (!isHold2xRef.current) return;
    isHold2xRef.current = false;
    setIsHold2x(false);
    setPlaybackRate(savedRateRef.current);
  };

  const scrubPanGesture = Gesture.Pan()
    .enabled(isSeekableStream && progressState.duration > 0)
    .minDistance(2)
    .runOnJS(true)
    .onStart((e) => {
      const w = seekBarWidthRef.current;
      if (w > 0) {
        setScrubRatio(Math.max(0, Math.min(1, e.x / w)));
      }
    })
    .onUpdate((e) => {
      const w = seekBarWidthRef.current;
      if (w > 0) {
        setScrubRatio(Math.max(0, Math.min(1, e.x / w)));
      }
    })
    .onEnd((e) => {
      setScrubRatio(null);
      handleScrubAtX(e.x);
    })
    .onFinalize(() => {
      setScrubRatio(null);
    });

  const scrubTapGesture = Gesture.Tap()
    .enabled(isSeekableStream && progressState.duration > 0)
    .runOnJS(true)
    .onEnd((e) => {
      handleScrubAtX(e.x);
    });

  const scrubberGestures = Gesture.Race(scrubPanGesture, scrubTapGesture);

  const panGesture = Gesture.Pan()
    .enabled(!screenLocked && !drawerOpen)
    .minDistance(14)
    .runOnJS(true)
    .onStart((e) => {
      const isLeft = e.x < screenWidth / 2;
      panModeRef.current = isLeft ? 'brightness' : 'volume';
      panStartValueRef.current = isLeft ? brightnessRef.current : volumeRef.current;
    })
    .onUpdate((e) => {
      if (!panModeRef.current) return;
      if (Math.abs(e.translationY) < 8 && Math.abs(e.translationX) > Math.abs(e.translationY)) {
        return;
      }
      const span = Math.max(220, screenHeight * 0.6);
      const delta = -e.translationY / span;
      if (panModeRef.current === 'brightness') {
        const next = Math.max(0.05, Math.min(1.0, panStartValueRef.current + delta));
        brightnessRef.current = next;
        setBrightness(next);
        if (Platform.OS !== 'web') {
          didChangeBrightnessRef.current = true;
          Brightness.setBrightnessAsync(next).catch(() => {});
        }
        showOsd('brightness', next);
      } else {
        const next = Math.max(0, Math.min(1.0, panStartValueRef.current + delta));
        volumeRef.current = next;
        if (hasNativeSystemVolume) {
          PrismBgDownload?.setSystemVolume(next).catch(() => {});
        } else {
          setVolume(next);
        }
        showOsd('volume', next);
      }
    })
    .onEnd(() => {
      panModeRef.current = null;
    });

  const longPressGesture = Gesture.LongPress()
    .enabled(!screenLocked && !drawerOpen && isSeekableStream)
    .minDuration(350)
    .maxDistance(20)
    .runOnJS(true)
    .onStart(() => {
      startHold2x();
    })
    .onFinalize(() => {
      endHold2x();
    });

  const doubleTapGesture = Gesture.Tap()
    .enabled(!screenLocked && !drawerOpen && isSeekableStream)
    .numberOfTaps(2)
    .maxDuration(260)
    .runOnJS(true)
    .onEnd((e, success) => {
      if (!success) return;
      if (e.x < screenWidth / 2) {
        handleSeek(-10);
        triggerSeekToast('-10 sn');
      } else {
        handleSeek(10);
        triggerSeekToast('+10 sn');
      }
    });

  const singleTapGesture = Gesture.Tap()
    .numberOfTaps(1)
    .maxDuration(250)
    .runOnJS(true)
    .onEnd((_e, success) => {
      if (!success) return;
      if (screenLocked) {
        setUnlockHintVisible((v) => !v);
      } else if (sleepMenuOpen) {
        setSleepMenuOpen(false);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else {
        setHudVisible((v) => !v);
      }
    });

  const playerGestures = Gesture.Race(
    panGesture,
    longPressGesture,
    Gesture.Exclusive(doubleTapGesture, singleTapGesture)
  );

  const quickChannels = activePlaylist.slice(0, 6);

  return (
    <View style={styles.root}>
      {/* Native Video Surface */}
      {activeEngine === 'AVPlayer' && avPlayerSource ? (
        <VideoView
          ref={videoViewRef}
          player={avPlayer}
          style={StyleSheet.absoluteFill}
          contentFit={aspectMode === 'stretch' ? 'fill' : aspectMode === 'fill' ? 'cover' : 'contain'}
          nativeControls={false}
          allowsPictureInPicture
        />
      ) : sourceUrl ? (
        <PrismVlcView
          ref={vlcRef}
          style={StyleSheet.absoluteFill}
          sourceUrl={sourceUrl}
          paused={!isPlaying}
          aspectRatio={aspectMode}
          userAgent={sourceHeaders?.['User-Agent'] || userAgent}
          httpHeaders={sourceHeaders}
          deinterlaceYadif2x={yadif2xEnabled}
          smoothMotionMode={smoothMotionMode}
          networkCachingMs={networkCachingMs}
          playbackRate={playbackRate}
          volume={volume}
          audioTrackIndex={audioIdx}
          subtitleTrackIndex={subIdx}
          externalSubtitleUri={externalSubtitleUri ?? undefined}
          subtitleDelayMs={subtitleDelayMs}
          onLoad={() => {
            setIsBuffering(false);
            const targetSeek = pendingSeekRef.current;
            if (nowPlaying && targetSeek > 5 && didInitialSeekRef.current !== nowPlaying.id) {
              didInitialSeekRef.current = nowPlaying.id;
              vlcRef.current?.seekTo(targetSeek).catch(() => {});
            }
          }}
          onStats={(e) => {
            setStreamStats(e.nativeEvent);
          }}
          onBuffering={(e) => {
            setIsBuffering(e.nativeEvent.isBuffering);
          }}
          onTracksLoaded={(e) => {
            setAudioTracks(e.nativeEvent.audioTracks ?? []);
            setSubTracks(e.nativeEvent.subtitleTracks ?? []);
          }}
          onProgress={(e) => {
            const rawCt = e.nativeEvent.currentTime;
            const dur = e.nativeEvent.duration;
            setIsBuffering(false);

            // Prevent 0.45s native throttle from snapping thumb backward right after a user seek
            const guard = lastSeekGuardRef.current;
            let ct = rawCt;
            if (guard && Date.now() - guard.atMs < 950 && Math.abs(rawCt - guard.targetSec) > 1.5) {
              ct = guard.targetSec;
            } else if (guard && Math.abs(rawCt - guard.targetSec) <= 1.5) {
              lastSeekGuardRef.current = null;
            }

            progressRef.current = { currentTime: ct, duration: dur };
            setProgressState({ currentTime: ct, duration: dur });

            const now = Date.now();
            if (nowPlaying.kind !== 'live' && now - lastSavedRef.current > 5000 && ct > 15) {
              lastSavedRef.current = now;
              persistProgress(nowPlaying, ct, dur, false);
            }

            if (
              sleepTarget?.type === 'episode_end' &&
              dur > 10 &&
              dur - ct <= 1.0
            ) {
              setSleepTarget(null);
              setIsPlaying(false);
              router.back();
            }
          }}
          onPausedBySystem={() => {
            setIsPlaying(false);
          }}
          onEnded={() => {
            setIsBuffering(false);
            if (nowPlaying.kind !== 'live') {
              persistProgress(
                nowPlaying,
                progressRef.current.duration || progressRef.current.currentTime,
                progressRef.current.duration,
                true
              );
            }
            if (sleepTarget?.type === 'episode_end') {
              setSleepTarget(null);
              setIsPlaying(false);
              router.back();
              return;
            }
            if (nextEpisode) {
              playNextEpisode();
            }
          }}
          onError={() => {
            setIsBuffering(false);
            if (!fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              handleEngineFallback();
            } else {
              Alert.alert('Oynatma hatası', 'Yayın hem AVPlayer hem VLCKit motorunda açılamadı.');
            }
          }}
        />
      ) : null}

      {/* Gesture Surface: Pan (Brightness/Volume), LongPress (2x), DoubleTap (+/-10s), SingleTap (HUD) */}
      <GestureDetector gesture={playerGestures}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>

      {/* 2x Hold Pill */}
      {isHold2x ? (
        <View style={[styles.hold2xWrap, { top: isLandscape ? 14 : Math.max(insets.top + 14, 24) }]} pointerEvents="none">
          <LiquidGlassSurface style={styles.hold2xPill} tintColor="rgba(16, 16, 20, 0.85)">
            <PrismIcon name="forward.fill" size={12} color="#D4AF7A" />
            <Text style={styles.hold2xText}>2x Hızda</Text>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {/* Brightness / Volume OSD */}
      {osdIndicator ? (
        <View style={[styles.osdWrap, { top: isLandscape ? 52 : Math.max(insets.top + 52, 64) }]} pointerEvents="none">
          <LiquidGlassSurface style={styles.osdPill} tintColor="rgba(16, 16, 20, 0.85)">
            <PrismIcon
              name={
                osdIndicator.kind === 'brightness'
                  ? 'sun.max.fill'
                  : osdIndicator.value <= 0.01
                    ? 'speaker.slash'
                    : 'speaker.wave.2.fill'
              }
              size={16}
              color="#FFFFFF"
            />
            <View style={styles.osdBarTrack}>
              <View
                style={[
                  styles.osdBarFill,
                  { width: `${Math.round(osdIndicator.value * 100)}%` },
                ]}
              />
            </View>
            <Text style={styles.osdValText}>{Math.round(osdIndicator.value * 100)}%</Text>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {/* Double-tap Seek Toast */}
      {seekToast ? (
        <View style={styles.seekToastWrap} pointerEvents="none">
          <LiquidGlassSurface style={styles.seekToastPill} tintColor="rgba(16, 16, 20, 0.85)">
            <PrismIcon
              name={seekToast === '-10 sn' ? 'gobackward.10' : 'goforward.10'}
              size={16}
              color="#FFFFFF"
            />
            <Text style={styles.seekToastText}>{seekToast}</Text>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {/* Screen Lock Unlock Pill */}
      {screenLocked && unlockHintVisible ? (
        <View
          style={[styles.lockOverlayWrap, { bottom: Math.max(insets.bottom + 24, 34) }]}
          pointerEvents="box-none"
        >
          <PrismPressable
            onPress={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setScreenLocked(false);
              setUnlockHintVisible(false);
              setHudVisible(true);
            }}
            accessibilityLabel="Ekran Kilidini Aç"
          >
            <LiquidGlassSurface style={styles.unlockPill} tintColor="rgba(22, 22, 26, 0.88)" interactive>
              <PrismIcon name="lock.open.fill" size={16} color="#D4AF7A" />
              <Text style={styles.unlockPillText}>Kilidi Aç</Text>
            </LiquidGlassSurface>
          </PrismPressable>
        </View>
      ) : null}

      {/* Auto Next Episode Countdown Pill */}
      {autoNextCountdown !== null && nextEpisode && !screenLocked && !drawerOpen ? (
        <View
          style={[
            styles.autoNextWrap,
            {
              bottom: hudVisible ? Math.max(insets.bottom + 148, 160) : Math.max(insets.bottom + 22, 30),
              right: Math.max(insets.right, 22),
            },
          ]}
          pointerEvents="box-none"
        >
          <LiquidGlassSurface style={styles.autoNextCard} tintColor="rgba(18, 18, 22, 0.9)" interactive>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.autoNextTitle}>
                Sonraki Bölüm ({autoNextCountdown})
              </Text>
              <Text style={styles.autoNextSub} numberOfLines={1}>
                S{nextEpisode.seasonNum} B{nextEpisode.episodeNum} • {nextEpisode.title}
              </Text>
            </View>
            <PrismPressable
              style={styles.autoNextCancelBtn}
              onPress={() => {
                setAutoNextCountdown(null);
                setAutoNextDismissedId(nowPlaying.id);
              }}
              accessibilityLabel="İptal"
            >
              <PrismIcon name="xmark" size={13} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
            <PrismPressable
              style={styles.autoNextPlayBtn}
              onPress={playNextEpisode}
              accessibilityLabel="Şimdi Geç"
            >
              <PrismIcon name="forward.end.fill" size={13} color="#000000" />
            </PrismPressable>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {isBuffering ? (
        <View style={styles.bufferOverlay} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" size="large" />
        </View>
      ) : null}

      {/* HUD Overlay */}
      {hudVisible && !drawerOpen && !screenLocked ? (
        <View
          style={[
            styles.hudLayer,
            {
              paddingTop: hudTopOffset,
              paddingBottom: isLandscape ? Math.max(insets.bottom, 14) : Math.max(insets.bottom + 10, 18),
              paddingLeft: isLandscape ? Math.max(insets.left, 20) : Math.max(insets.left, 16),
              paddingRight: isLandscape ? Math.max(insets.right, 20) : Math.max(insets.right, 16),
            },
          ]}
          pointerEvents="box-none"
        >
          {/* Top Floating Liquid Glass Bar */}
          <View style={styles.topBar}>
            <View style={styles.topLeft}>
              <PrismPressable onPress={() => router.back()} accessibilityLabel="Geri">
                <LiquidGlassSurface style={styles.circleGlassBtn} interactive>
                  <PrismIcon name="chevron.left" size={18} color="#FFFFFF" weight="semibold" />
                </LiquidGlassSurface>
              </PrismPressable>
              <View style={styles.titleMeta}>
                <Text style={styles.playerTitle} numberOfLines={1}>
                  {nowPlaying.name}
                </Text>
                <Text style={styles.playerSub} numberOfLines={1}>
                  {nowPlaying.epgNow || `${activeEngine} • 4K HDR`}
                </Text>
              </View>
            </View>

            <View style={styles.topRight}>
              {isLive && altQualities.length > 1 ? (
                <PrismPressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setQualityMenuOpen((v) => !v);
                    setSleepMenuOpen(false);
                  }}
                  accessibilityLabel="Yedek Kaynaklar"
                >
                  <LiquidGlassSurface style={styles.fpsPill} interactive>
                    <Text style={[styles.fpsText, qualityMenuOpen && { color: '#D4AF7A' }]}>
                      {detectChannelQuality(nowPlaying.name).label} ▾
                    </Text>
                  </LiquidGlassSurface>
                </PrismPressable>
              ) : null}

              {isLandscape && isSeekableStream ? (
                <PrismPressable onPress={handleCycleRate} accessibilityLabel="Oynatma Hızı">
                  <LiquidGlassSurface style={styles.fpsPill} interactive>
                    <Text style={styles.fpsText}>{playbackRate}x</Text>
                  </LiquidGlassSurface>
                </PrismPressable>
              ) : null}

              {isLandscape ? (
                <PrismPressable onPress={handleCycleSmoothMotion} accessibilityLabel="Akıcı Hareket Modu">
                  <LiquidGlassSurface style={styles.fpsPill} interactive>
                    <Text style={styles.fpsText}>{fpsBadge}</Text>
                  </LiquidGlassSurface>
                </PrismPressable>
              ) : null}

              <LiquidGlassSurface style={styles.topCapsule} interactive>
                <View style={styles.topCapsuleRow}>
                  {isLandscape ? (
                    <PrismPressable
                      style={styles.capsuleIconBtn}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setNerdStatsOpen((v) => !v);
                      }}
                      accessibilityLabel="Yayın Teşhis Bilgisi"
                    >
                      <PrismIcon
                        name="info.circle"
                        size={16}
                        color={nerdStatsOpen ? '#D4AF7A' : '#FFFFFF'}
                      />
                    </PrismPressable>
                  ) : null}
                  {Platform.OS === 'ios' ? (
                    <View style={styles.capsuleIconBtn}>
                      <VideoAirPlayButton tint="#FFFFFF" style={{ width: 20, height: 20 }} />
                    </View>
                  ) : (
                    <PrismPressable
                      style={styles.capsuleIconBtn}
                      onPress={() => Alert.alert('AirPlay', 'Yayın cihazları yalnızca iOS üzerinde taranır.')}
                    >
                      <PrismIcon name="airplayvideo" size={16} color="#FFFFFF" />
                    </PrismPressable>
                  )}

                  <PrismPressable style={styles.capsuleIconBtn} onPress={handlePiP}>
                    <PrismIcon name="pip" size={16} color="#FFFFFF" />
                  </PrismPressable>

                  {isLandscape ? (
                    <PrismPressable
                      style={styles.capsuleIconBtn}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setSleepMenuOpen((v) => !v);
                      }}
                      accessibilityLabel="Uyku Zamanlayıcısı"
                    >
                      <PrismIcon
                        name={sleepTarget ? 'moon.fill' : 'moon'}
                        size={16}
                        color={sleepTarget ? '#D4AF7A' : '#FFFFFF'}
                      />
                    </PrismPressable>
                  ) : null}
                  <PrismPressable
                    style={styles.capsuleIconBtn}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setScreenLocked(true);
                      setHudVisible(false);
                      setSleepMenuOpen(false);
                      setUnlockHintVisible(true);
                    }}
                    accessibilityLabel="Ekran Kilidi"
                  >
                    <PrismIcon name="lock.fill" size={15} color="#FFFFFF" />
                  </PrismPressable>
                  <PrismPressable
                    style={styles.capsuleIconBtn}
                    onPress={() => {
                      navigatingToMultiviewRef.current = true;
                      if (activeEngine === 'AVPlayer') {
                        try {
                          avPlayer.pause();
                        } catch {}
                      }
                      router.replace('/multiview');
                    }}
                  >
                    <PrismIcon name="rectangle.grid.2x2" size={16} color="#FFFFFF" />
                  </PrismPressable>
                </View>
              </LiquidGlassSurface>
            </View>
          </View>

          {/* Active Sleep Timer Status Pill */}
          {sleepTarget ? (
            <View style={styles.sleepBadgeRow} pointerEvents="none">
              <LiquidGlassSurface style={styles.sleepBadgePill} tintColor="rgba(16, 16, 20, 0.8)">
                <PrismIcon name="moon.fill" size={11} color="#D4AF7A" />
                <Text style={styles.sleepBadgeText}>
                  {sleepTarget.type === 'episode_end'
                    ? 'Bölüm Sonunda Durdur'
                    : `Uyku: ${fmtTime(sleepRemainingSec)}`}
                </Text>
              </LiquidGlassSurface>
            </View>
          ) : null}

          {/* Multi-Quality Switcher Popover */}
          {qualityMenuOpen && isLive && altQualities.length > 1 ? (
            <LiquidGlassSurface
              style={styles.sleepMenuCard}
              tintColor="rgba(18, 18, 22, 0.92)"
            >
              <Text style={styles.nerdStatsTitle}>YEDEK KAYNAKLAR (4K / FHD / HD)</Text>
              <View style={styles.sleepOptionList}>
                {altQualities.map((alt) => {
                  const active = alt.id === nowPlaying.id;
                  const q = detectChannelQuality(alt.name);
                  return (
                    <PrismPressable
                      key={alt.id}
                      style={[styles.sleepOptBtn, active && styles.sleepOptBtnActive]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setQualityMenuOpen(false);
                        if (!active) {
                          setNowPlaying(alt, { playlist: activePlaylist });
                        }
                      }}
                    >
                      <Text
                        style={[styles.sleepOptText, active && styles.sleepOptTextActive]}
                        numberOfLines={1}
                      >
                        {q.label} • {alt.name}
                      </Text>
                    </PrismPressable>
                  );
                })}
              </View>
            </LiquidGlassSurface>
          ) : null}

          {/* Sleep Timer Menu Popover */}
          {sleepMenuOpen ? (
            <LiquidGlassSurface
              style={styles.sleepMenuCard}
              tintColor="rgba(18, 18, 22, 0.9)"
            >
              <Text style={styles.nerdStatsTitle}>UYKU ZAMANLAYICISI</Text>
              <View style={styles.sleepOptionList}>
                {(
                  [
                    { key: 'off', label: 'Kapalı', minutes: 0 },
                    { key: '15', label: '15 dk', minutes: 15 },
                    { key: '30', label: '30 dk', minutes: 30 },
                    { key: '60', label: '60 dk', minutes: 60 },
                    { key: 'ep', label: 'Bölüm Sonunda', minutes: -1 },
                  ] as const
                ).map((opt) => {
                  const active =
                    (opt.key === 'off' && !sleepTarget) ||
                    (opt.key === 'ep' && sleepTarget?.type === 'episode_end');
                  return (
                    <PrismPressable
                      key={opt.key}
                      style={[styles.sleepOptBtn, active && styles.sleepOptBtnActive]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        if (opt.minutes === 0) {
                          setSleepTarget(null);
                        } else if (opt.minutes === -1) {
                          setSleepTarget({ type: 'episode_end' });
                        } else {
                          setSleepTarget({
                            type: 'timer',
                            endsAt: Date.now() + opt.minutes * 60 * 1000,
                          });
                        }
                        setSleepMenuOpen(false);
                      }}
                    >
                      <Text style={[styles.sleepOptText, active && styles.sleepOptTextActive]}>
                        {opt.label}
                      </Text>
                    </PrismPressable>
                  );
                })}
              </View>
            </LiquidGlassSurface>
          ) : null}

          {/* Nerd Stats Floating Liquid Glass Card */}
          {nerdStatsOpen ? (
            <LiquidGlassSurface
              style={styles.nerdStatsCard}
              tintColor="rgba(16, 16, 20, 0.82)"
            >
              <View style={styles.nerdStatsHeader}>
                <Text style={styles.nerdStatsTitle}>YAYIN TEŞHİSİ (NERD STATS)</Text>
                <PrismPressable onPress={() => setNerdStatsOpen(false)} hitSlop={8}>
                  <PrismIcon name="xmark" size={12} color={PRISM_COLORS.textSecondary} />
                </PrismPressable>
              </View>
              <View style={styles.nerdStatsGrid}>
                <View style={styles.nerdStatItem}>
                  <Text style={styles.nerdStatLabel}>MOTOR</Text>
                  <Text style={styles.nerdStatVal}>{streamStats.engine || activeEngine}</Text>
                </View>
                <View style={styles.nerdStatItem}>
                  <Text style={styles.nerdStatLabel}>ÇÖZÜNÜRLÜK</Text>
                  <Text style={styles.nerdStatVal}>
                    {streamStats.width > 0 && streamStats.height > 0
                      ? `${streamStats.width}×${streamStats.height}`
                      : 'Algılanıyor'}
                  </Text>
                </View>
                <View style={styles.nerdStatItem}>
                  <Text style={styles.nerdStatLabel}>BİT HIZI</Text>
                  <Text style={styles.nerdStatVal}>
                    {streamStats.bitrateKbps > 0
                      ? streamStats.bitrateKbps >= 1000
                        ? `${(streamStats.bitrateKbps / 1000).toFixed(1)} Mbps`
                        : `${streamStats.bitrateKbps} kbps`
                      : '—'}
                  </Text>
                </View>
                <View style={styles.nerdStatItem}>
                  <Text style={styles.nerdStatLabel}>FPS / DÜŞEN</Text>
                  <Text style={styles.nerdStatVal}>
                    {streamStats.fps > 0 ? `${streamStats.fps} fps` : '—'} · {streamStats.lostPictures}
                  </Text>
                </View>
              </View>
            </LiquidGlassSurface>
          ) : null}

          {/* Center Liquid Glass Transport Controls */}
          <View style={styles.centerControls} pointerEvents="box-none">
            {isSeekableStream ? (
              <PrismPressable onPress={() => handleSeek(-15)} accessibilityLabel="15 saniye geri">
                <LiquidGlassSurface style={styles.seekCircle} interactive>
                  <PrismIcon name="gobackward.15" size={20} color="#FFFFFF" />
                </LiquidGlassSurface>
              </PrismPressable>
            ) : null}

            <PrismPressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsPlaying(!isPlaying);
              }}
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              <LiquidGlassSurface style={styles.playCircle} interactive>
                <PrismIcon
                  name={isPlaying ? 'pause.fill' : 'play.fill'}
                  size={26}
                  color="#FFFFFF"
                />
              </LiquidGlassSurface>
            </PrismPressable>

            {isSeekableStream ? (
              <PrismPressable onPress={() => handleSeek(15)} accessibilityLabel="15 saniye ileri">
                <LiquidGlassSurface style={styles.seekCircle} interactive>
                  <PrismIcon name="goforward.15" size={20} color="#FFFFFF" />
                </LiquidGlassSurface>
              </PrismPressable>
            ) : null}
          </View>

          {/* Bottom Floating Liquid Glass Playback Console */}
          <LiquidGlassSurface style={styles.bottomConsole} interactive>
            <View style={styles.scrubberSection}>
              {isSeekableStream ? (
                <GestureDetector gesture={scrubberGestures}>
                  <View
                    style={styles.scrubberHit}
                    onLayout={(e: LayoutChangeEvent) => {
                      seekBarWidthRef.current = e.nativeEvent.layout.width;
                    }}
                  >
                    <View style={styles.scrubberTrack}>
                      <View
                        style={[
                          styles.scrubberFill,
                          { width: `${Math.round(progressRatio * 100)}%` },
                        ]}
                      />
                    </View>
                    <View
                      style={[
                        styles.scrubberThumb,
                        { left: `${Math.round(progressRatio * 100)}%` },
                      ]}
                    />
                  </View>
                </GestureDetector>
              ) : (
                <View style={styles.scrubberTrack}>
                  <View style={[styles.scrubberFill, { width: '100%' }]} />
                </View>
              )}

              <View style={styles.timeRow}>
                <Text style={styles.timeElapsed}>{elapsedLabel}</Text>
                <Text style={styles.timeRemaining}>{remainingLabel}</Text>
              </View>
            </View>

            <View style={styles.quickActionRow}>
              <PrismPressable
                style={styles.quickActionBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setDrawerOpen(true);
                }}
              >
                <PrismIcon name="captions.bubble" size={18} color="#FFFFFF" />
                <Text style={styles.quickActionLabel}>Ses & Altyazı</Text>
              </PrismPressable>

              <PrismPressable style={styles.quickActionBtn} onPress={handleCycleAspect}>
                <PrismIcon name="aspectratio" size={18} color={PRISM_COLORS.textSecondary} />
                <Text style={styles.quickActionLabelMuted}>{ASPECT_LABELS[aspectMode]}</Text>
              </PrismPressable>

              <PrismPressable
                style={styles.quickActionBtn}
                onPress={playNextEpisode}
                disabled={!nextEpisode}
              >
                <PrismIcon
                  name="forward.end.fill"
                  size={18}
                  color={nextEpisode ? '#FFFFFF' : 'rgba(255,255,255,0.3)'}
                />
                <Text
                  style={[
                    styles.quickActionLabelMuted,
                    nextEpisode && { color: '#FFFFFF' },
                  ]}
                >
                  Sonraki Bölüm
                </Text>
              </PrismPressable>

              <PrismPressable
                style={styles.quickActionBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setDrawerOpen(true);
                }}
              >
                <PrismIcon name="tv" size={18} color={PRISM_COLORS.textSecondary} />
                <Text style={styles.quickActionLabelMuted}>Kanallar</Text>
              </PrismPressable>
            </View>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {/* Liquid Glass Drawer: Ses, Altyazı & Hızlı Kanal */}
      {drawerOpen ? (
        <View style={styles.drawerBackdrop} pointerEvents="box-none">
          <View
            style={[
              styles.drawerTopRow,
              {
                paddingTop: hudTopOffset,
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}
          >
            <PrismPressable onPress={() => setDrawerOpen(false)} accessibilityLabel="Kapat">
              <LiquidGlassSurface style={styles.circleGlassBtn} interactive>
                <PrismIcon name="xmark" size={16} color="#FFFFFF" weight="semibold" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>

          <View style={styles.drawerSheet}>
            <LiquidGlassSurface style={StyleSheet.absoluteFill} tintColor="rgba(22, 22, 24, 0.85)">
              <View />
            </LiquidGlassSurface>
            <View style={styles.grabber} />

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.drawerContent,
                {
                  paddingBottom: Math.max(insets.bottom + 12, 24),
                  paddingLeft: Math.max(insets.left, 16),
                  paddingRight: Math.max(insets.right, 16),
                },
              ]}
            >
              {/* PORTRE HIZLI ARAÇLAR + AKIŞ MODU */}
              {!isLandscape ? (
                <View style={styles.drawerSection}>
                  <Text style={styles.drawerHeading}>ARAÇLAR & HAREKET MODU</Text>
                  <View style={styles.rateRow}>
                    <PrismPressable style={styles.rateChip} onPress={handleCycleSmoothMotion}>
                      <Text style={styles.rateChipText}>{fpsBadge}</Text>
                    </PrismPressable>
                    <PrismPressable
                      style={[styles.rateChip, nerdStatsOpen && styles.rateChipActive]}
                      onPress={() => {
                        setNerdStatsOpen((v) => !v);
                        setDrawerOpen(false);
                      }}
                    >
                      <Text style={[styles.rateChipText, nerdStatsOpen && styles.rateChipTextActive]}>
                        Nerd Stats
                      </Text>
                    </PrismPressable>
                    <PrismPressable
                      style={[styles.rateChip, Boolean(sleepTarget) && styles.rateChipActive]}
                      onPress={() => {
                        setSleepMenuOpen(true);
                        setDrawerOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.rateChipText,
                          Boolean(sleepTarget) && styles.rateChipTextActive,
                        ]}
                      >
                        {sleepTarget ? 'Uyku Aktif' : 'Uyku'}
                      </Text>
                    </PrismPressable>
                  </View>
                </View>
              ) : null}

              {/* OYNATMA HIZI */}
              {isSeekableStream ? (
                <View style={styles.drawerSection}>
                  <Text style={styles.drawerHeading}>OYNATMA HIZI</Text>
                  <View style={styles.rateRow}>
                    {PLAYBACK_RATES.map((r) => {
                      const selected = playbackRate === r;
                      return (
                        <PrismPressable
                          key={r}
                          style={[styles.rateChip, selected && styles.rateChipActive]}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setPlaybackRate(r);
                          }}
                        >
                          <Text style={[styles.rateChipText, selected && styles.rateChipTextActive]}>
                            {r}x
                          </Text>
                        </PrismPressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* SES PARÇASI */}
              <View style={styles.drawerSection}>
                <Text style={styles.drawerHeading}>SES PARÇASI</Text>
                {audioTracks.length > 0 ? (
                  <View style={styles.audioGrid}>
                    {audioTracks.map((trk, idx) => {
                      const selected = audioIdx !== undefined ? audioIdx === trk.id : idx === 0;
                      return (
                        <PrismPressable
                          key={trk.id}
                          style={[styles.audioCard, selected && styles.audioCardActive]}
                          onPress={() => setAudioIdx(trk.id)}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.audioTitle} numberOfLines={1}>
                              {trk.name}
                            </Text>
                            <Text style={styles.audioSub}>
                              {selected ? 'Aktif Parça' : 'Ses Kanalı'}
                            </Text>
                          </View>
                          {selected ? (
                            <PrismIcon name="checkmark" size={14} color="#FFFFFF" weight="semibold" />
                          ) : null}
                        </PrismPressable>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.delaySub}>
                    {activeEngine === 'AVPlayer'
                      ? 'Varsayılan Sistem Ses İzi (AVPlayer)'
                      : 'Varsayılan Ses İzi'}
                  </Text>
                )}
              </View>

              {/* ALTYAZILAR + OpenSubtitles Ara */}
              <View style={styles.drawerSection}>
                <View style={styles.drawerHeaderRow}>
                  <Text style={styles.drawerHeading}>ALTYAZILAR</Text>
                  <PrismPressable
                    style={styles.openSubBtn}
                    onPress={() => {
                      if (!openSubtitlesApiKey) {
                        setSubHint('Ayarlar > OpenSubtitles API Key girin.');
                      } else {
                        setSubHint(null);
                      }
                      void handleOpenSubtitles();
                    }}
                  >
                    {subLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <PrismIcon name="magnifyingglass" size={12} color="#FFFFFF" />
                    )}
                    <Text style={styles.openSubText}>OpenSubtitles Ara</Text>
                  </PrismPressable>
                </View>

                {subHint ? <Text style={styles.delaySub}>{subHint}</Text> : null}

                <View style={styles.subListCard}>
                  {subResults.map((res) => (
                    <PrismPressable
                      key={res.id}
                      style={[styles.subListRow, styles.subListDivider]}
                      onPress={() => handlePickSubtitle(res)}
                    >
                      <Text style={styles.subListLabel} numberOfLines={1}>
                        {res.language} • {res.release}
                      </Text>
                      <PrismIcon name="arrow.down.circle" size={15} color="#FFFFFF" />
                    </PrismPressable>
                  ))}

                  {subTracks.map((trk) => {
                    const active = subIdx === trk.id;
                    return (
                      <PrismPressable
                        key={trk.id}
                        style={[
                          styles.subListRow,
                          styles.subListDivider,
                          active && styles.subListRowActive,
                        ]}
                        onPress={() => setSubIdx(trk.id)}
                      >
                        <Text
                          style={[
                            styles.subListLabel,
                            !active && { color: PRISM_COLORS.textSecondary },
                          ]}
                        >
                          {trk.name}
                        </Text>
                        {active ? <PrismIcon name="checkmark" size={14} color="#FFFFFF" /> : null}
                      </PrismPressable>
                    );
                  })}

                  <PrismPressable
                    style={[
                      styles.subListRow,
                      subIdx === -1 && styles.subListRowActive,
                    ]}
                    onPress={() => {
                      setSubIdx(-1);
                      setExternalSubtitle(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.subListLabel,
                        subIdx !== -1 && { color: PRISM_COLORS.textSecondary },
                      ]}
                    >
                      Kapalı
                    </Text>
                    {subIdx === -1 ? (
                      <PrismIcon name="checkmark" size={14} color="#FFFFFF" />
                    ) : null}
                  </PrismPressable>
                </View>
              </View>

              {/* ALTYAZI GECİKMESİ (-/+ 50 ms) */}
              <View style={styles.delayBox}>
                <View>
                  <Text style={styles.delayTitle}>Altyazı Gecikmesi</Text>
                  <Text style={styles.delaySub}>
                    {activeEngine === 'VLCKit'
                      ? 'Senkron ayarı'
                      : 'Yalnızca VLCKit motorunda geçerlidir'}
                  </Text>
                </View>
                <View style={styles.delayControls}>
                  <PrismPressable
                    style={[styles.delayBtn, activeEngine !== 'VLCKit' && { opacity: 0.4 }]}
                    disabled={activeEngine !== 'VLCKit'}
                    onPress={() => setSubtitleDelayMs(subtitleDelayMs - 50)}
                  >
                    <Text style={styles.delayBtnText}>−</Text>
                  </PrismPressable>
                  <Text style={styles.delayValue}>
                    {subtitleDelayMs > 0 ? `+${subtitleDelayMs}` : subtitleDelayMs} ms
                  </Text>
                  <PrismPressable
                    style={[styles.delayBtn, activeEngine !== 'VLCKit' && { opacity: 0.4 }]}
                    disabled={activeEngine !== 'VLCKit'}
                    onPress={() => setSubtitleDelayMs(subtitleDelayMs + 50)}
                  >
                    <Text style={styles.delayBtnText}>+</Text>
                  </PrismPressable>
                </View>
              </View>

              {/* YEDEK KAYNAKLAR (MULTI-QUALITY SWITCHER) */}
              {isLive && altQualities.length > 1 ? (
                <View style={styles.drawerSection}>
                  <Text style={styles.drawerHeading}>YEDEK KAYNAKLAR (4K / FHD / HD)</Text>
                  <View style={styles.subListCard}>
                    {altQualities.map((alt, i) => {
                      const active = alt.id === nowPlaying.id;
                      const q = detectChannelQuality(alt.name);
                      return (
                        <PrismPressable
                          key={alt.id}
                          style={[
                            styles.subListRow,
                            i < altQualities.length - 1 && styles.subListDivider,
                            active && styles.subListRowActive,
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            if (!active) {
                              setNowPlaying(alt, { playlist: activePlaylist });
                            }
                            setDrawerOpen(false);
                          }}
                        >
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View style={styles.qualityTagPill}>
                              <Text style={styles.qualityTagText}>{q.label}</Text>
                            </View>
                            <Text style={styles.subListLabel} numberOfLines={1}>
                              {alt.name}
                            </Text>
                          </View>
                          {active ? <PrismIcon name="checkmark" size={14} color="#D4AF7A" /> : null}
                        </PrismPressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* CATCH-UP / TIMESHIFT (GEÇMİŞ YAYINLAR) */}
              {isLive &&
              activeProfile?.type === 'xtream' &&
              (nowPlaying.catchupDays ?? 0) > 0 &&
              nowPlaying.remoteId ? (
                <View style={styles.drawerSection}>
                  <View style={styles.drawerHeaderRow}>
                    <Text style={styles.drawerHeading}>
                      GEÇMİŞ YAYINLAR ({nowPlaying.catchupDays} GÜN CATCH-UP)
                    </Text>
                    {nowPlaying.streamUrl.includes('/timeshift/') ? (
                      <PrismPressable
                        style={styles.openSubBtn}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          const liveUrl = `${activeProfile.serverUrl.replace(/\/+$/, '')}/live/${encodeURIComponent(activeProfile.username ?? '')}/${encodeURIComponent(activeProfile.password ?? '')}/${nowPlaying.remoteId}.${liveFormat}`;
                          setNowPlaying(
                            {
                              ...nowPlaying,
                              id: nowPlaying.id.replace(/_catchup_\d+$/, ''),
                              streamUrl: liveUrl,
                              epgNow: undefined,
                              engineHint: liveFormat === 'ts' ? 'VLCKit' : 'AVPlayer',
                            },
                            { playlist: activePlaylist }
                          );
                          setDrawerOpen(false);
                        }}
                      >
                        <Text style={styles.openSubText}>Canlı Yayına Dön</Text>
                      </PrismPressable>
                    ) : null}
                  </View>

                  {catchupLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" style={{ alignSelf: 'flex-start' }} />
                  ) : catchupPrograms.length === 0 ? (
                    <Text style={styles.delaySub}>Bu kanal için geçmiş program kaydı bulunamadı.</Text>
                  ) : (
                    <View style={styles.subListCard}>
                      {catchupPrograms.slice(0, 12).map((prog, i) => (
                        <PrismPressable
                          key={prog.id}
                          style={[
                            styles.subListRow,
                            i < Math.min(catchupPrograms.length, 12) - 1 && styles.subListDivider,
                          ]}
                          onPress={() => {
                            if (!nowPlaying.remoteId) return;
                            Haptics.selectionAsync().catch(() => {});
                            const timeshiftUrl = buildXtreamCatchupUrl(
                              activeProfile,
                              nowPlaying.remoteId,
                              prog.durationMin,
                              prog.rawStart || prog.startTimestamp,
                              'ts'
                            );
                            const baseId = nowPlaying.id.replace(/_catchup_\d+$/, '');
                            setNowPlaying(
                              {
                                ...nowPlaying,
                                id: `${baseId}_catchup_${prog.startTimestamp}`,
                                streamUrl: timeshiftUrl,
                                epgNow: `⏪ ${prog.startLabel} • ${prog.title}`,
                                engineHint: 'VLCKit',
                              },
                              { playlist: activePlaylist }
                            );
                            setDrawerOpen(false);
                          }}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.subListLabel} numberOfLines={1}>
                              {prog.title}
                            </Text>
                            <Text style={styles.delaySub}>
                              {prog.dateLabel} • {prog.startLabel} – {prog.endLabel} ({prog.durationMin} dk)
                            </Text>
                          </View>
                          <PrismIcon name="clock.arrow.circlepath" size={15} color="#D4AF7A" />
                        </PrismPressable>
                      ))}
                    </View>
                  )}
                </View>
              ) : null}

              {/* HIZLI KANAL GEÇİŞİ */}
              {quickChannels.length > 0 ? (
                <View style={styles.drawerSection}>
                  <View style={styles.drawerHeaderRow}>
                    <Text style={styles.drawerHeading}>HIZLI KANAL GEÇİŞİ</Text>
                    <PrismPressable
                      onPress={() => {
                        setDrawerOpen(false);
                        router.back();
                      }}
                    >
                      <Text style={styles.allChannelsLink}>Tüm Kanallar</Text>
                    </PrismPressable>
                  </View>

                  <View style={styles.zapGrid}>
                    {quickChannels.map((ch) => (
                      <PrismPressable
                        key={ch.id}
                        style={styles.zapCard}
                        onPress={() => {
                          setNowPlaying(ch, { playlist: activePlaylist });
                          setDrawerOpen(false);
                        }}
                      >
                        <View style={styles.zapTop}>
                          <Text style={styles.zapName} numberOfLines={1}>
                            {ch.name}
                          </Text>
                          <View style={styles.zapDot} />
                        </View>
                        <Text style={styles.zapSub} numberOfLines={1}>
                          {ch.epgNow || 'Canlı Yayın'}
                        </Text>
                      </PrismPressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  backPill: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 9999,
    backgroundColor: '#1C1C1E',
  },
  backPillText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  bufferOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  circleGlassBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleMeta: {
    flex: 1,
    minWidth: 0,
  },
  playerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  playerSub: {
    fontSize: 11,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fpsPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  fpsText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  topCapsule: {
    borderRadius: 9999,
    padding: 3,
  },
  topCapsuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  capsuleIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
  },
  seekCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomConsole: {
    width: '84%',
    maxWidth: 500,
    alignSelf: 'center',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 8,
  },
  scrubberSection: {
    gap: 6,
  },
  scrubberHit: {
    height: 40,
    justifyContent: 'center',
  },
  scrubberTrack: {
    width: '100%',
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    overflow: 'hidden',
  },
  scrubberFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 3,
  },
  scrubberThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    marginLeft: -7,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeElapsed: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  timeRemaining: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  quickActionRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingTop: 10,
  },
  quickActionBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  quickActionLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  quickActionLabelMuted: {
    fontSize: 11,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  drawerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  drawerTopRow: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    alignItems: 'flex-end',
  },
  drawerSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '78%',
    paddingTop: 10,
    overflow: 'hidden',
    borderTopWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  drawerContent: {
    paddingHorizontal: 16,
    gap: 18,
  },
  drawerSection: {
    gap: 8,
  },
  drawerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerHeading: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: PRISM_COLORS.textSecondary,
  },
  audioGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  audioCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(28, 28, 30, 0.7)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  audioCardActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  audioTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  audioSub: {
    fontSize: 11,
    color: PRISM_COLORS.textSecondary,
    marginTop: 2,
  },
  openSubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  openSubText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '500',
  },
  subListCard: {
    borderRadius: 12,
    backgroundColor: 'rgba(28, 28, 30, 0.65)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  subListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  subListDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  subListRowActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  subListLabel: {
    fontSize: 14,
    color: '#FFFFFF',
    flex: 1,
  },
  qualityTagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(212, 175, 122, 0.2)',
    borderWidth: 0.5,
    borderColor: 'rgba(212, 175, 122, 0.45)',
  },
  qualityTagText: {
    color: '#D4AF7A',
    fontSize: 10,
    fontWeight: '700',
  },
  delayBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(28, 28, 30, 0.65)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  delayTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  delaySub: {
    fontSize: 11,
    color: PRISM_COLORS.textSecondary,
  },
  delayControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  delayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(22, 22, 24, 0.85)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  delayBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  delayValue: {
    minWidth: 64,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  allChannelsLink: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
  },
  zapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  zapCard: {
    width: '31.8%',
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(28, 28, 30, 0.7)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    gap: 4,
  },
  zapTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  zapName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  zapDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  zapSub: {
    fontSize: 11,
    color: PRISM_COLORS.textSecondary,
  },
  nerdStatsCard: {
    alignSelf: 'flex-start',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    minWidth: 250,
    maxWidth: 340,
  },
  nerdStatsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  nerdStatsTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#D4AF7A',
  },
  nerdStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  nerdStatItem: {
    minWidth: 105,
    gap: 2,
  },
  nerdStatLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: PRISM_COLORS.textSecondary,
  },
  nerdStatVal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  rateRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rateChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(28, 28, 30, 0.7)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  rateChipActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  rateChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  rateChipTextActive: {
    color: '#000000',
  },
  hold2xWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 30,
  },
  hold2xPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  hold2xText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  osdWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 30,
  },
  osdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9999,
    minWidth: 170,
  },
  osdBarTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  osdBarFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  osdValText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    minWidth: 34,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  seekToastWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 25,
  },
  seekToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 9999,
  },
  seekToastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lockOverlayWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 40,
  },
  unlockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 9999,
  },
  unlockPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  autoNextWrap: {
    position: 'absolute',
    zIndex: 35,
  },
  autoNextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    maxWidth: 310,
  },
  autoNextTitle: {
    color: '#D4AF7A',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  autoNextSub: {
    color: '#FFFFFF',
    fontSize: 11,
    marginTop: 2,
  },
  autoNextCancelBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoNextPlayBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sleepBadgeRow: {
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  sleepBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  sleepBadgeText: {
    color: '#D4AF7A',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sleepMenuCard: {
    alignSelf: 'flex-end',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    minWidth: 190,
  },
  sleepOptionList: {
    gap: 6,
  },
  sleepOptBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  sleepOptBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  sleepOptText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  sleepOptTextActive: {
    color: '#000000',
  },
});
