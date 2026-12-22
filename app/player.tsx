import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  View,
} from 'react-native';
import { useEventListener } from 'expo';
import { useKeepAwake } from 'expo-keep-awake';
import { VideoAirPlayButton, VideoView, useVideoPlayer } from 'expo-video';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { PrismVlcView, PrismVlcViewRef, VlcStats, VlcTrack } from '../modules/prism-vlc';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { getFallbackEngine } from '@/services/streamRouter';
import { saveWatchProgress } from '@/db/database';
import { resolveStalkerPlayback } from '@/providers/stalkerAdapter';
import { downloadSubtitleToCache, searchOpenSubtitles } from '@/services/openSubtitles';
import { AspectRatioMode, OpenSubtitleResult, SeriesEpisode, StreamItem } from '@/types/iptv';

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
    profiles,
    activeProfileId,
    resumeSeekSec,
    activeEngine,
    isPlaying,
    yadif2xEnabled,
    smoothMotionMode,
    aspectRatioMode: aspectMode,
    networkCachingMs,
    userAgent,
    openSubtitlesApiKey,
    externalSubtitleUri,
    subtitleDelayMs,
    setNowPlaying,
    setActiveEngine,
    setIsPlaying,
    toggleYadif2x,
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

  const isStalkerStream = Boolean(
    nowPlaying && (activeProfile?.type === 'stalker' || nowPlaying.id.includes('_stk_'))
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
    saveWatchProgress({
      streamId: item.id,
      positionSec: currentTime,
      durationSec: duration,
      updatedAt: new Date().toISOString(),
      completed: completed || (duration > 0 && currentTime / duration > 0.92),
    }).catch(() => {});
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

  const playNextEpisode = () => {
    if (!nowPlaying || !nextEpisode) return;
    const baseSeriesId = nowPlaying.id.replace(/_ep_.+$/, '');
    const seriesTitle = nowPlaying.name.split(' · S')[0] || nowPlaying.name;
    const epStream: StreamItem = {
      id: `${baseSeriesId}_ep_${nextEpisode.id}`,
      profileId: nowPlaying.profileId,
      categoryId: nowPlaying.categoryId,
      kind: 'series',
      name: `${seriesTitle} · S${nextEpisode.seasonNum} B${nextEpisode.episodeNum}`,
      streamUrl: nextEpisode.streamUrl,
      logoUrl: nowPlaying.logoUrl,
      backdropUrl: nextEpisode.stillUrl || nowPlaying.backdropUrl,
      containerExt: nextEpisode.containerExt,
      epgNow: nextEpisode.title,
      engineHint:
        nextEpisode.containerExt === 'mkv' || nextEpisode.containerExt === 'avi'
          ? 'VLCKit'
          : 'AVPlayer',
    };
    setNowPlaying(epStream, { episodeQueue: activeEpisodeQueue, seekSec: 0 });
  };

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
    if (nextEpisode) playNextEpisode();
  });

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ScreenOrientation.unlockAsync().catch(() => {});
    }
    return () => {
      if (Platform.OS !== 'web') {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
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
  }, [nowPlaying?.id, resumeSeekSec]);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      if (isPlaying) avPlayer.play();
      else avPlayer.pause();
    }
  }, [isPlaying, activeEngine, avPlayer]);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      avPlayer.preservesPitch = true;
      avPlayer.playbackRate = playbackRate;
    }
  }, [playbackRate, activeEngine, avPlayer]);

  useEffect(() => {
    if (!hudVisible || !isPlaying || drawerOpen) return;
    const timer = setTimeout(() => setHudVisible(false), 4500);
    return () => clearTimeout(timer);
  }, [hudVisible, isPlaying, drawerOpen, nowPlaying?.id]);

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

  const handleSeek = (deltaSec: number) => {
    Haptics.selectionAsync().catch(() => {});
    if (activeEngine === 'AVPlayer') {
      avPlayer.seekBy(deltaSec);
    } else if (progressState.duration > 0) {
      const next = Math.max(0, Math.min(progressState.duration, progressState.currentTime + deltaSec));
      vlcRef.current?.seekTo(next);
    }
  };

  const handleScrubPress = (e: GestureResponderEvent) => {
    const w = seekBarWidthRef.current;
    if (w <= 0 || progressState.duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
    if (activeEngine === 'AVPlayer') {
      avPlayer.currentTime = ratio * progressState.duration;
    } else {
      vlcRef.current?.seekTo(ratio * progressState.duration);
    }
  };

  const handleCycleAspect = () => {
    Haptics.selectionAsync().catch(() => {});
    const idx = ASPECT_MODES.indexOf(aspectMode);
    setAspectRatioMode(ASPECT_MODES[(idx + 1) % ASPECT_MODES.length]);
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
  const progressRatio =
    !isLive && progressState.duration > 0
      ? Math.max(0, Math.min(1, progressState.currentTime / progressState.duration))
      : 0;
  const elapsedLabel = isLive ? 'CANLI' : fmtTime(progressState.currentTime);
  const remainingLabel =
    isLive || progressState.duration <= 0
      ? 'Canlı Yayın'
      : `-${fmtTime(Math.max(0, progressState.duration - progressState.currentTime))}`;

  const fpsBadge =
    smoothMotionMode === 'cinema120'
      ? '120Hz'
      : smoothMotionMode === 'smooth60'
        ? '60 FPS'
        : 'Doğal';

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
          onTracksLoaded={(e) => {
            setAudioTracks(e.nativeEvent.audioTracks ?? []);
            setSubTracks(e.nativeEvent.subtitleTracks ?? []);
          }}
          onProgress={(e) => {
            const ct = e.nativeEvent.currentTime;
            const dur = e.nativeEvent.duration;
            setIsBuffering(false);
            progressRef.current = { currentTime: ct, duration: dur };
            setProgressState({ currentTime: ct, duration: dur });
          }}
          onError={() => {
            setIsBuffering(false);
            if (!fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              handleEngineFallback();
            }
          }}
        />
      ) : null}

      {/* Tap to toggle HUD */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (drawerOpen) setDrawerOpen(false);
          else setHudVisible((v) => !v);
        }}
      />

      {isBuffering ? (
        <View style={styles.bufferOverlay} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" size="large" />
        </View>
      ) : null}

      {/* HUD Overlay */}
      {hudVisible && !drawerOpen ? (
        <View
          style={[
            styles.hudLayer,
            {
              paddingTop: Math.max(insets.top + 8, 16),
              paddingBottom: Math.max(insets.bottom + 10, 18),
              paddingHorizontal: Math.max(insets.left, insets.right, 22),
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
              <PrismPressable onPress={handleCycleRate} accessibilityLabel="Oynatma Hızı">
                <LiquidGlassSurface style={styles.fpsPill} interactive>
                  <Text style={styles.fpsText}>{playbackRate}x</Text>
                </LiquidGlassSurface>
              </PrismPressable>

              <PrismPressable onPress={toggleYadif2x}>
                <LiquidGlassSurface style={styles.fpsPill} interactive>
                  <Text style={styles.fpsText}>{fpsBadge}</Text>
                </LiquidGlassSurface>
              </PrismPressable>

              <LiquidGlassSurface style={styles.topCapsule} interactive>
                <View style={styles.topCapsuleRow}>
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

                  <PrismPressable
                    style={styles.capsuleIconBtn}
                    onPress={() => router.push('/multiview')}
                  >
                    <PrismIcon name="rectangle.grid.2x2" size={16} color="#FFFFFF" />
                  </PrismPressable>
                </View>
              </LiquidGlassSurface>
            </View>
          </View>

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
            <PrismPressable onPress={() => handleSeek(-15)} accessibilityLabel="15 saniye geri">
              <LiquidGlassSurface style={styles.seekCircle} interactive>
                <PrismIcon name="gobackward.15" size={20} color="#FFFFFF" />
              </LiquidGlassSurface>
            </PrismPressable>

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

            <PrismPressable onPress={() => handleSeek(15)} accessibilityLabel="15 saniye ileri">
              <LiquidGlassSurface style={styles.seekCircle} interactive>
                <PrismIcon name="goforward.15" size={20} color="#FFFFFF" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>

          {/* Bottom Floating Liquid Glass Playback Console */}
          <LiquidGlassSurface style={styles.bottomConsole} interactive>
            <View style={styles.scrubberSection}>
              <Pressable
                style={styles.scrubberHit}
                onLayout={(e: LayoutChangeEvent) => {
                  seekBarWidthRef.current = e.nativeEvent.layout.width;
                }}
                onPress={handleScrubPress}
              >
                <View style={styles.scrubberTrack}>
                  <View
                    style={[
                      styles.scrubberFill,
                      { width: `${Math.round((isLive ? 1 : progressRatio) * 100)}%` },
                    ]}
                  />
                </View>
                {!isLive ? (
                  <View
                    style={[
                      styles.scrubberThumb,
                      { left: `${Math.round(progressRatio * 100)}%` },
                    ]}
                  />
                ) : null}
              </Pressable>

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
              { paddingTop: Math.max(insets.top + 8, 20) },
            ]}
          >
            <PrismPressable onPress={() => setDrawerOpen(false)} accessibilityLabel="Kapat">
              <LiquidGlassSurface style={styles.circleGlassBtn} interactive>
                <PrismIcon name="xmark" size={16} color="#FFFFFF" weight="semibold" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>

          <LiquidGlassSurface style={styles.drawerSheet} tintColor="rgba(22, 22, 24, 0.85)">
            <View style={styles.grabber} />

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.drawerContent,
                { paddingBottom: Math.max(insets.bottom + 12, 24) },
              ]}
            >
              {/* OYNATMA HIZI */}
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

              {/* SES PARÇASI */}
              <View style={styles.drawerSection}>
                <Text style={styles.drawerHeading}>SES PARÇASI</Text>
                <View style={styles.audioGrid}>
                  {(audioTracks.length > 0
                    ? audioTracks
                    : [
                        { id: 0, name: 'Türkçe 5.1' },
                        { id: 1, name: 'Original Atmos' },
                      ]
                  ).map((trk) => {
                    const selected = (audioIdx ?? 0) === trk.id;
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
              </View>

              {/* ALTYAZILAR + OpenSubtitles Ara */}
              <View style={styles.drawerSection}>
                <View style={styles.drawerHeaderRow}>
                  <Text style={styles.drawerHeading}>ALTYAZILAR</Text>
                  <PrismPressable style={styles.openSubBtn} onPress={handleOpenSubtitles}>
                    {subLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <PrismIcon name="magnifyingglass" size={12} color="#FFFFFF" />
                    )}
                    <Text style={styles.openSubText}>OpenSubtitles Ara</Text>
                  </PrismPressable>
                </View>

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
                  <Text style={styles.delaySub}>Senkron ayarı</Text>
                </View>
                <View style={styles.delayControls}>
                  <PrismPressable
                    style={styles.delayBtn}
                    onPress={() => setSubtitleDelayMs(subtitleDelayMs - 50)}
                  >
                    <Text style={styles.delayBtnText}>−</Text>
                  </PrismPressable>
                  <Text style={styles.delayValue}>
                    {subtitleDelayMs > 0 ? `+${subtitleDelayMs}` : subtitleDelayMs} ms
                  </Text>
                  <PrismPressable
                    style={styles.delayBtn}
                    onPress={() => setSubtitleDelayMs(subtitleDelayMs + 50)}
                  >
                    <Text style={styles.delayBtnText}>+</Text>
                  </PrismPressable>
                </View>
              </View>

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
          </LiquidGlassSurface>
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
    height: 22,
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
});
