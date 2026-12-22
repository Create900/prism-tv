import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PrismVlcView, PrismVlcViewRef, VlcTrack } from '../modules/prism-vlc';
import { LiquidGlassContainer, LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS, PRISM_SPECTRUM_GRADIENT } from '@/theme/prismTheme';
import { getFallbackEngine } from '@/services/streamRouter';
import { saveWatchProgress } from '@/db/database';
import { resolveStalkerPlayback } from '@/providers/stalkerAdapter';
import { downloadSubtitleToCache, searchOpenSubtitles } from '@/services/openSubtitles';
import { OpenSubtitleResult, SeriesEpisode, StreamItem } from '@/types/iptv';

type AspectMode = 'contain' | 'fill' | '16:9' | '4:3';
const ASPECT_MODES: AspectMode[] = ['contain', 'fill', '16:9', '4:3'];
const ASPECT_LABELS: Record<AspectMode, string> = {
  contain: 'Doğal',
  fill: 'Doldur',
  '16:9': '16:9',
  '4:3': '4:3',
};

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function PlayerScreen() {
  useKeepAwake();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const vlcRef = useRef<PrismVlcViewRef>(null);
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
    userAgent,
    openSubtitlesApiKey,
    externalSubtitleUri,
    subtitleDelayMs,
    setNowPlaying,
    setActiveEngine,
    setIsPlaying,
    toggleYadif2x,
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
  const [locked, setLocked] = useState(false);
  const [zappingOpen, setZappingOpen] = useState(false);
  const [subPanelOpen, setSubPanelOpen] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [aspectMode, setAspectMode] = useState<AspectMode>('contain');
  const [progressState, setProgressState] = useState({ currentTime: 0, duration: 0 });

  const [audioTracks, setAudioTracks] = useState<VlcTrack[]>([]);
  const [subTracks, setSubTracks] = useState<VlcTrack[]>([]);
  const [audioIdx, setAudioIdx] = useState<number | undefined>(undefined);
  const [subIdx, setSubIdx] = useState<number | undefined>(undefined);
  const [subResults, setSubResults] = useState<OpenSubtitleResult[]>([]);
  const [subLoading, setSubLoading] = useState(false);

  const bufferSpin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!isBuffering) {
      bufferSpin.stopAnimation();
      return;
    }
    bufferSpin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(bufferSpin, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [isBuffering, bufferSpin]);

  const bufferRotate = bufferSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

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

  const persistProgress = (item: StreamItem | null, currentTime: number, duration: number, completed = false) => {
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

  // Next episode lookup from activeEpisodeQueue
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

  // Resolve Stalker playback link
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
          Alert.alert('Stalker Oynatma Hatası', msg);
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
      const targetSeek = pendingSeekRef.current;
      if (nowPlaying && targetSeek > 10 && didInitialSeekRef.current !== nowPlaying.id) {
        didInitialSeekRef.current = nowPlaying.id;
        avPlayer.currentTime = targetSeek;
      }
      if (isPlaying) {
        avPlayer.play();
      }
    } else if (status === 'error') {
      setIsBuffering(false);
      if (!fallbackAttemptedRef.current) {
        fallbackAttemptedRef.current = true;
        handleEngineFallback();
      } else {
        Alert.alert('Oynatma Hatası', error?.message || 'Yayın açılamadı.');
      }
    }
  });

  useEventListener(avPlayer, 'timeUpdate', ({ currentTime }) => {
    if (activeEngine !== 'AVPlayer' || !nowPlaying) return;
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
    persistProgress(nowPlaying, progressRef.current.duration || progressRef.current.currentTime, progressRef.current.duration, true);
    if (nextEpisode) {
      playNextEpisode();
    }
  });

  // Orientation unlock on mount, portrait lock + save progress on unmount
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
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

  // Reset per-stream state on stream change / zapping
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
    setAudioTracks([]);
    setSubTracks([]);
    setAudioIdx(undefined);
    setSubIdx(undefined);
    setSubResults([]);
  }, [nowPlaying?.id, resumeSeekSec]);

  // Sync play/pause to AVPlayer
  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      if (isPlaying) avPlayer.play();
      else avPlayer.pause();
    }
  }, [isPlaying, activeEngine, avPlayer]);

  // Auto-hide HUD after 4.5s of inactivity during playback
  useEffect(() => {
    if (!hudVisible || !isPlaying || locked || zappingOpen || subPanelOpen) return;
    const timer = setTimeout(() => setHudVisible(false), 4500);
    return () => clearTimeout(timer);
  }, [hudVisible, isPlaying, locked, zappingOpen, subPanelOpen, nowPlaying?.id]);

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
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center', gap: 16 }]}>
        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>Oynatılacak yayın seçilmedi.</Text>
        <Pressable style={styles.emptyBackBtn} onPress={() => router.back()}>
          <Text style={styles.emptyBackText}>Geri Dön</Text>
        </Pressable>
      </View>
    );
  }

  const buildSubtitleQuery = (rawTitle: string): string => {
    const epMatch = rawTitle.match(/^(.+?)\s*·\s*S(\d+)\s*B(\d+)/i);
    if (epMatch) {
      const title = epMatch[1].trim();
      const s = epMatch[2].padStart(2, '0');
      const e = epMatch[3].padStart(2, '0');
      return `${title} S${s}E${e}`;
    }
    return rawTitle.replace(/\s*\(\d{4}\)\s*$/, '').trim();
  };

  const handleOpenSubtitles = async () => {
    setSubPanelOpen(true);
    setZappingOpen(false);
    if (!openSubtitlesApiKey.trim()) {
      setSubResults([]);
      setSubLoading(false);
      return;
    }
    setSubLoading(true);
    try {
      const list = await searchOpenSubtitles(buildSubtitleQuery(nowPlaying.name), openSubtitlesApiKey);
      setSubResults(list);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Altyazı araması başarısız.';
      Alert.alert('OpenSubtitles', msg);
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
        Alert.alert('Altyazı Eklendi', `${res.language} yüklendi.`);
      } else {
        Alert.alert('API Anahtarı Gerekli', 'Gerçek .srt indirmek için Ayarlar’dan OpenSubtitles API anahtarınızı girin.');
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'İndirilemedi.';
      Alert.alert('Altyazı Hatası', msg);
    }
  };

  const handleSeek = (deltaSec: number) => {
    if (activeEngine === 'AVPlayer') {
      avPlayer.seekBy(deltaSec);
    } else {
      const next = Math.max(0, progressRef.current.currentTime + deltaSec);
      progressRef.current.currentTime = next;
      setProgressState((prev) => ({ ...prev, currentTime: next }));
      vlcRef.current?.seekTo(next).catch(() => {});
    }
  };

  const handleSeekToAbsolute = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(targetSec, progressState.duration || targetSec));
    if (activeEngine === 'AVPlayer') {
      avPlayer.currentTime = clamped;
    } else {
      vlcRef.current?.seekTo(clamped).catch(() => {});
    }
    progressRef.current.currentTime = clamped;
    setProgressState((prev) => ({ ...prev, currentTime: clamped }));
  };

  const handleScrubPress = (e: GestureResponderEvent) => {
    const w = seekBarWidthRef.current;
    if (w <= 0 || progressState.duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
    handleSeekToAbsolute(ratio * progressState.duration);
  };

  const cycleAspectMode = () => {
    const nextIdx = (ASPECT_MODES.indexOf(aspectMode) + 1) % ASPECT_MODES.length;
    setAspectMode(ASPECT_MODES[nextIdx]);
  };

  const isVod = nowPlaying.kind !== 'live';
  const seekProgressPct =
    isVod && progressState.duration > 0
      ? Math.min(100, Math.max(0, (progressState.currentTime / progressState.duration) * 100))
      : 0;

  return (
    <View style={styles.root}>
      {activeEngine === 'AVPlayer' ? (
        <VideoView
          style={StyleSheet.absoluteFill}
          player={avPlayer}
          allowsPictureInPicture
          startsPictureInPictureAutomatically
          contentFit={aspectMode === 'fill' ? 'cover' : 'contain'}
          nativeControls={false}
        />
      ) : (
        <PrismVlcView
          ref={vlcRef}
          style={StyleSheet.absoluteFill}
          sourceUrl={sourceUrl}
          userAgent={sourceHeaders?.['User-Agent'] || userAgent}
          httpHeaders={sourceHeaders}
          paused={!isPlaying || !sourceUrl}
          aspectRatio={aspectMode}
          deinterlaceYadif2x={yadif2xEnabled}
          smoothMotion={smoothMotionMode !== 'off'}
          smoothMotionMode={smoothMotionMode}
          externalSubtitleUri={externalSubtitleUri}
          subtitleDelayMs={subtitleDelayMs}
          audioTrackIndex={audioIdx}
          subtitleTrackIndex={subIdx}
          onLoad={() => {
            setIsBuffering(false);
            const targetSeek = pendingSeekRef.current;
            if (targetSeek > 10 && didInitialSeekRef.current !== nowPlaying.id) {
              didInitialSeekRef.current = nowPlaying.id;
              vlcRef.current?.seekTo(targetSeek).catch(() => {});
            }
          }}
          onTracksLoaded={(e) => {
            setAudioTracks(e.nativeEvent.audioTracks || []);
            setSubTracks(e.nativeEvent.subtitleTracks || []);
          }}
          onProgress={(e) => {
            setIsBuffering(false);
            progressRef.current = e.nativeEvent;
            setProgressState(e.nativeEvent);
            const now = Date.now();
            if (
              nowPlaying.kind !== 'live' &&
              now - lastSavedRef.current > 5000 &&
              e.nativeEvent.currentTime > 15
            ) {
              lastSavedRef.current = now;
              persistProgress(nowPlaying, e.nativeEvent.currentTime, e.nativeEvent.duration, false);
            }
          }}
          onError={() => {
            setIsBuffering(false);
            if (!fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              handleEngineFallback();
            } else {
              Alert.alert('Oynatma Hatası', 'VLCKit ve AVPlayer yayın bağlantısını açamadı.');
            }
          }}
        />
      )}

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (!locked) {
            setHudVisible((v) => !v);
            setZappingOpen(false);
            setSubPanelOpen(false);
          }
        }}
      />

      {isBuffering ? (
        <View style={styles.bufferOverlay} pointerEvents="none">
          <LiquidGlassSurface style={styles.bufferPill}>
            <View style={styles.bufferInner}>
              <Animated.View style={[styles.prismRingWrap, { transform: [{ rotate: bufferRotate }] }]}>
                <LinearGradient
                  colors={[...PRISM_SPECTRUM_GRADIENT]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.prismRingGrad}
                />
                <View style={styles.prismRingCore} />
              </Animated.View>
              <Text style={styles.bufferLabel}>Yayın hazırlanıyor...</Text>
            </View>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {locked ? (
        <View style={[styles.lockedPillWrap, { top: insets.top + 12, left: Math.max(insets.left, 16) }]}>
          <Pressable onPress={() => setLocked(false)}>
            <LiquidGlassSurface style={styles.lockedPill} interactive>
              <View style={styles.rowCenter}>
                <Ionicons name="lock-closed" size={15} color="#FFFFFF" />
                <Text style={styles.pillText}>Ekran Kilitli</Text>
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </View>
      ) : hudVisible ? (
        <View
          style={[
            styles.hudOverlay,
            {
              paddingTop: insets.top + 8,
              paddingBottom: Math.max(insets.bottom, 18),
              paddingLeft: Math.max(insets.left, 14),
              paddingRight: Math.max(insets.right, 14),
            },
          ]}
          pointerEvents="box-none"
        >
          <LinearGradient
            colors={['rgba(0,0,0,0.62)', 'rgba(0,0,0,0)']}
            style={styles.topScrim}
            pointerEvents="none"
          />
          <LinearGradient
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']}
            style={styles.bottomScrim}
            pointerEvents="none"
          />
          <View style={styles.topRow}>
            <LiquidGlassContainer spacing={8} style={styles.topLeft}>
              <Pressable onPress={() => router.back()} accessibilityLabel="Oynatıcıyı kapat">
                <LiquidGlassSurface style={styles.orbBtn} interactive>
                  <Ionicons name="chevron-down" size={20} color="#FFFFFF" />
                </LiquidGlassSurface>
              </Pressable>
              <LiquidGlassSurface style={styles.titlePill}>
                <View style={styles.titlePillInner}>
                  <Text style={styles.titleText} numberOfLines={1}>{nowPlaying.name}</Text>
                  <Pressable style={styles.engineChip} onPress={handleEngineFallback}>
                    <Text style={styles.engineChipText}>{activeEngine}</Text>
                  </Pressable>
                </View>
              </LiquidGlassSurface>
            </LiquidGlassContainer>

            <LiquidGlassContainer spacing={6} style={styles.topRight}>
              {Platform.OS === 'ios' ? (
                <LiquidGlassSurface style={styles.orbBtn} interactive>
                  <VideoAirPlayButton
                    style={styles.airplayBtn}
                    tint="#FFFFFF"
                    activeTint="#30D158"
                  />
                </LiquidGlassSurface>
              ) : null}
              <Pressable onPress={cycleAspectMode} accessibilityLabel="En boy oranı">
                <LiquidGlassSurface style={styles.fpsPill} interactive>
                  <Text style={styles.fpsText}>{ASPECT_LABELS[aspectMode]}</Text>
                </LiquidGlassSurface>
              </Pressable>
              <Pressable onPress={toggleYadif2x}>
                <LiquidGlassSurface
                  style={styles.fpsPill}
                  tintColor={yadif2xEnabled ? 'rgba(48,209,88,0.32)' : undefined}
                  interactive
                >
                  <Text style={styles.fpsText}>{yadif2xEnabled ? '60 FPS' : 'Doğal'}</Text>
                </LiquidGlassSurface>
              </Pressable>
              {activePlaylist.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setZappingOpen((v) => !v);
                    setSubPanelOpen(false);
                  }}
                  accessibilityLabel="Kanal listesi"
                >
                  <LiquidGlassSurface style={styles.orbBtn} interactive>
                    <Ionicons name="list" size={18} color="#FFFFFF" />
                  </LiquidGlassSurface>
                </Pressable>
              ) : null}
            </LiquidGlassContainer>
          </View>

          <LiquidGlassSurface style={styles.bottomCapsule}>
            {isVod ? (
              <View style={styles.seekSection}>
                <Text style={styles.timeText}>{fmtTime(progressState.currentTime)}</Text>
                <Pressable
                  style={styles.seekTrackWrap}
                  onLayout={(e: LayoutChangeEvent) => {
                    seekBarWidthRef.current = e.nativeEvent.layout.width;
                  }}
                  onPress={handleScrubPress}
                >
                  <View style={styles.seekTrack}>
                    <View style={[styles.seekFillWrap, { width: `${seekProgressPct}%` }]}>
                      <LinearGradient
                        colors={[...PRISM_SPECTRUM_GRADIENT]}
                        locations={[0, 0.34, 0.68, 1]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={StyleSheet.absoluteFill}
                      />
                    </View>
                    {seekProgressPct > 0 ? (
                      <View
                        style={[
                          styles.seekThumb,
                          { left: `${Math.min(98, Math.max(0, seekProgressPct))}%` },
                        ]}
                      />
                    ) : null}
                  </View>
                </Pressable>
                <Text style={styles.timeText}>{fmtTime(progressState.duration)}</Text>
              </View>
            ) : null}

            <View style={styles.controlsRow}>
              <View style={styles.ctrlGroup}>
                <Pressable style={styles.smallBtn} onPress={() => setLocked(true)} accessibilityLabel="Ekranı kilitle">
                  <Ionicons name="lock-open-outline" size={18} color="#FFFFFF" />
                </Pressable>
                <Pressable style={styles.subBtn} onPress={handleOpenSubtitles}>
                  <Ionicons name="chatbox-ellipses-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.pillText}>Ses/Altyazı</Text>
                </Pressable>
              </View>

              <View style={styles.ctrlGroup}>
                {isVod ? (
                  <Pressable style={styles.smallBtn} onPress={() => handleSeek(-10)} accessibilityLabel="10 saniye geri">
                    <Ionicons name="play-back" size={19} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.playCenter}
                  onPress={() => setIsPlaying(!isPlaying)}
                  accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
                >
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#FFFFFF" />
                </Pressable>
                {isVod ? (
                  <Pressable style={styles.smallBtn} onPress={() => handleSeek(10)} accessibilityLabel="10 saniye ileri">
                    <Ionicons name="play-forward" size={19} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.ctrlGroup}>
                {nextEpisode ? (
                  <Pressable style={styles.subBtn} onPress={playNextEpisode}>
                    <Ionicons name="play-skip-forward" size={15} color="#FFFFFF" />
                    <Text style={styles.pillText}>Sonraki</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={styles.subBtn}
                    onPress={() => {
                      setIsPlaying(false);
                      router.replace('/multiview');
                    }}
                  >
                    <Ionicons name="grid-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.pillText}>2x2</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {zappingOpen ? (
        <View
          style={[
            styles.drawer,
            styles.drawerBackdrop,
            {
              top: insets.top + 58,
              bottom: Math.max(insets.bottom, 18),
              right: Math.max(insets.right, 12),
            },
          ]}
        >
          <View style={styles.drawerHead}>
            <Text style={styles.drawerTitle}>Hızlı Zapping</Text>
            <Pressable onPress={() => setZappingOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {activePlaylist.slice(0, 80).map((ch) => (
              <Pressable
                key={ch.id}
                style={[styles.zapRow, nowPlaying.id === ch.id && styles.zapRowActive]}
                onPress={() => setNowPlaying(ch, { playlist: activePlaylist })}
              >
                <Text style={styles.zapName} numberOfLines={1}>{ch.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {subPanelOpen ? (
        <View
          style={[
            styles.drawer,
            styles.drawerBackdrop,
            {
              width: 290,
              top: insets.top + 58,
              bottom: Math.max(insets.bottom, 18),
              right: Math.max(insets.right, 12),
            },
          ]}
        >
          <View style={styles.drawerHead}>
            <Text style={styles.drawerTitle}>Ses & Altyazı</Text>
            <Pressable onPress={() => setSubPanelOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {audioTracks.length > 0 ? (
              <>
                <Text style={styles.secLbl}>GÖMÜLÜ SES İZLERİ</Text>
                {audioTracks.map((t) => (
                  <Pressable
                    key={`a-${t.id}`}
                    style={[styles.zapRow, audioIdx === t.id && styles.zapRowActive]}
                    onPress={() => setAudioIdx(t.id)}
                  >
                    <Text style={styles.zapName}>{t.name}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}

            {subTracks.length > 0 ? (
              <>
                <Text style={styles.secLbl}>GÖMÜLÜ ALTYAZILAR</Text>
                {subTracks.map((t) => (
                  <Pressable
                    key={`s-${t.id}`}
                    style={[styles.zapRow, subIdx === t.id && styles.zapRowActive]}
                    onPress={() => setSubIdx(t.id)}
                  >
                    <Text style={styles.zapName}>{t.name}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}

            <View style={styles.syncRow}>
              <Text style={styles.syncLabel}>Senkron: {(subtitleDelayMs / 1000).toFixed(1)}s</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Pressable style={styles.syncBtn} onPress={() => setSubtitleDelayMs(subtitleDelayMs - 500)}>
                  <Text style={styles.pillText}>-0.5s</Text>
                </Pressable>
                <Pressable style={styles.syncBtn} onPress={() => setSubtitleDelayMs(subtitleDelayMs + 500)}>
                  <Text style={styles.pillText}>+0.5s</Text>
                </Pressable>
              </View>
            </View>

            <Text style={styles.secLbl}>OPENSUBTITLES</Text>
            {!openSubtitlesApiKey.trim() ? (
              <Text style={styles.zapEpg}>
                Altyazı aramak için Ayarlar &gt; OpenSubtitles bölümünden API anahtarı girin.
              </Text>
            ) : subLoading ? (
              <Text style={styles.zapEpg}>Aranıyor...</Text>
            ) : subResults.length === 0 ? (
              <Text style={styles.zapEpg}>Eşleşen altyazı bulunamadı.</Text>
            ) : (
              subResults.map((r) => (
                <Pressable key={r.id} style={styles.zapRow} onPress={() => handlePickSubtitle(r)}>
                  <Text style={styles.zapName}>{r.language}</Text>
                  <Text style={styles.zapEpg} numberOfLines={1}>{r.release}</Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  emptyBackBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  emptyBackText: { color: '#000000', fontSize: 14, fontWeight: '700' },
  bufferOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  bufferPill: { borderRadius: 24, paddingHorizontal: 18, paddingVertical: 12 },
  bufferInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prismRingWrap: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  prismRingGrad: { ...StyleSheet.absoluteFillObject },
  prismRingCore: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#09090D' },
  bufferLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', letterSpacing: 0.2 },
  hudOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  bottomScrim: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 180 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  topLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  orbBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  airplayBtn: { width: 22, height: 22 },
  titlePill: { flex: 1, height: 40, borderRadius: 20, justifyContent: 'center', minWidth: 0 },
  titlePillInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6 },
  titleText: { flex: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  engineChip: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  engineChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  fpsPill: { height: 40, paddingHorizontal: 10, borderRadius: 20, justifyContent: 'center' },
  fpsText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  bottomCapsule: { borderRadius: 26, paddingHorizontal: 10, paddingVertical: 9, gap: 8 },
  seekSection: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  seekTrackWrap: { flex: 1, height: 24, justifyContent: 'center' },
  seekTrack: { height: 4.5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)', justifyContent: 'center' },
  seekFillWrap: { height: '100%', borderRadius: 3, overflow: 'hidden' },
  seekThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: PRISM_COLORS.iceBlue,
  },
  timeText: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  controlsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  ctrlGroup: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  smallBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  playCenter: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  subBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 34, paddingHorizontal: 9, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.14)' },
  pillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  lockedPillWrap: { position: 'absolute' },
  lockedPill: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drawer: { position: 'absolute', width: 250, borderRadius: 24, padding: 12 },
  drawerBackdrop: {
    backgroundColor: 'rgba(14, 16, 24, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  drawerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.14)', marginBottom: 8 },
  drawerTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  secLbl: { color: 'rgba(255,255,255,0.48)', fontSize: 11, fontWeight: '700', marginTop: 10, marginBottom: 4 },
  zapRow: { padding: 10, borderRadius: 10, marginBottom: 3 },
  zapRowActive: { backgroundColor: 'rgba(255,255,255,0.18)' },
  zapName: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  zapEpg: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 2 },
  syncRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, marginBottom: 4 },
  syncLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  syncBtn: { backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
});
