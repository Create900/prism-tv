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
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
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
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
        duration: 1200,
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
      const targetSeek = pendingSeekRef.current;
      if (nowPlaying && targetSeek > 10 && didInitialSeekRef.current !== nowPlaying.id) {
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
    setSubPanelOpen(true);
    setZappingOpen(false);
    if (!openSubtitlesApiKey.trim()) {
      setSubResults([]);
      setSubLoading(false);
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
      } else {
        Alert.alert(
          'API anahtarı gerekli',
          'Gerçek .srt indirmek için Ayarlar’dan OpenSubtitles API anahtarınızı girin.'
        );
      }
    } catch (e: unknown) {
      Alert.alert('Altyazı hatası', e instanceof Error ? e.message : 'İndirilemedi.');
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
          onProgress={(ev) => {
            const { currentTime, duration } = ev.nativeEvent;
            progressRef.current = { currentTime, duration };
            setProgressState({ currentTime, duration });
            const now = Date.now();
            if (isVod && now - lastSavedRef.current > 5000 && currentTime > 15) {
              lastSavedRef.current = now;
              persistProgress(nowPlaying, currentTime, duration, false);
            }
          }}
          onTracksLoaded={(ev) => {
            setAudioTracks(ev.nativeEvent.audioTracks || []);
            setSubTracks(ev.nativeEvent.subtitleTracks || []);
          }}
          onError={() => {
            setIsBuffering(false);
            if (!fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              handleEngineFallback();
            }
          }}
        />
      )}

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (locked) return;
          setHudVisible((v) => !v);
        }}
      />

      {isBuffering ? (
        <View style={styles.bufferOverlay} pointerEvents="none">
          <Animated.View style={[styles.bufferRing, { transform: [{ rotate: bufferRotate }] }]} />
          <Text style={styles.bufferText}>Yükleniyor...</Text>
        </View>
      ) : null}

      {hudVisible && !locked ? (
        <LinearGradient
          colors={['rgba(0,0,0,0.72)', 'rgba(0,0,0,0)']}
          style={[styles.topOverlay, { paddingTop: insets.top + 12 }]}
          pointerEvents="box-none"
        >
          <PrismPressable style={styles.topOrb} onPress={() => router.back()}>
            <Ionicons name="chevron-down" size={20} color="#FFFFFF" />
          </PrismPressable>

          <View style={styles.topMeta}>
            <Text style={styles.topTitle} numberOfLines={1}>
              {nowPlaying.name}
            </Text>
            <Text style={styles.topSub} numberOfLines={1}>
              {activeEngine} · {nowPlaying.epgNow || nowPlaying.genre || 'Canlı'}
            </Text>
          </View>

          <View style={styles.topRightRow}>
            {Platform.OS === 'ios' ? (
              <VideoAirPlayButton style={styles.airplayBtn} tint="#FFFFFF" activeTint="#FFFFFF" />
            ) : null}
            <PrismPressable style={styles.topOrb} onPress={() => setLocked(true)}>
              <Ionicons name="lock-open-outline" size={18} color="#FFFFFF" />
            </PrismPressable>
          </View>
        </LinearGradient>
      ) : null}

      {locked ? (
        <PrismPressable
          style={[styles.unlockPill, { bottom: insets.bottom + 24 }]}
          onPress={() => {
            setLocked(false);
            setHudVisible(true);
          }}
        >
          <Ionicons name="lock-closed" size={16} color="#000000" />
          <Text style={styles.unlockText}>Kilidi aç</Text>
        </PrismPressable>
      ) : null}

      {hudVisible && !locked ? (
        <View style={[styles.commandDeckHost, { bottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.commandDeck}>
            {isVod ? (
              <View style={styles.seekSection}>
                <Text style={styles.timeText}>{fmtTime(progressState.currentTime)}</Text>
                <Pressable
                  style={styles.seekTouch}
                  onLayout={(e: LayoutChangeEvent) => {
                    seekBarWidthRef.current = e.nativeEvent.layout.width;
                  }}
                  onPress={handleScrubPress}
                >
                  <View style={styles.seekTrack}>
                    <View style={[styles.seekFill, { width: `${seekProgressPct}%` }]} />
                  </View>
                </Pressable>
                <Text style={styles.timeText}>{fmtTime(progressState.duration)}</Text>
              </View>
            ) : (
              <View style={styles.liveDeckBar}>
                <View style={styles.liveDot} />
                <Text style={styles.liveDeckLabel}>Canlı</Text>
                <Text style={styles.liveDeckEngine}>{activeEngine}</Text>
              </View>
            )}

            <View style={styles.transportRow}>
              <PrismPressable style={styles.deckBtn} onPress={() => handleSeek(-15)}>
                <Ionicons name="play-back" size={18} color="#FFFFFF" />
                <Text style={styles.deckBtnMini}>15</Text>
              </PrismPressable>

              <PrismPressable
                style={styles.playMasterBtn}
                onPress={() => setIsPlaying(!isPlaying)}
              >
                <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#000000" />
              </PrismPressable>

              <PrismPressable style={styles.deckBtn} onPress={() => handleSeek(15)}>
                <Ionicons name="play-forward" size={18} color="#FFFFFF" />
                <Text style={styles.deckBtnMini}>15</Text>
              </PrismPressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.deckChipsRow}
            >
              <PrismPressable style={styles.deckChip} onPress={handleEngineFallback}>
                <Ionicons name="swap-horizontal" size={14} color={PRISM_COLORS.textSecondary} />
                <Text style={styles.deckChipText}>{activeEngine}</Text>
              </PrismPressable>

              <PrismPressable style={styles.deckChip} onPress={cycleAspectMode}>
                <Ionicons name="scan-outline" size={14} color={PRISM_COLORS.textSecondary} />
                <Text style={styles.deckChipText}>{ASPECT_LABELS[aspectMode]}</Text>
              </PrismPressable>

              <PrismPressable
                style={[styles.deckChip, yadif2xEnabled && styles.deckChipActive]}
                onPress={toggleYadif2x}
              >
                <Text style={[styles.deckChipText, yadif2xEnabled && styles.deckChipTextActive]}>
                  60FPS Yadif
                </Text>
              </PrismPressable>

              <PrismPressable style={styles.deckChip} onPress={handleOpenSubtitles}>
                <Ionicons name="chatbox-ellipses-outline" size={14} color={PRISM_COLORS.textSecondary} />
                <Text style={styles.deckChipText}>Altyazı ve ses</Text>
              </PrismPressable>

              {activePlaylist.length > 1 ? (
                <PrismPressable
                  style={styles.deckChip}
                  onPress={() => {
                    setZappingOpen((v) => !v);
                    setSubPanelOpen(false);
                  }}
                >
                  <Ionicons name="list" size={14} color={PRISM_COLORS.textSecondary} />
                  <Text style={styles.deckChipText}>Kanallar ({activePlaylist.length})</Text>
                </PrismPressable>
              ) : null}

              {nextEpisode ? (
                <PrismPressable style={styles.deckChipActive} onPress={playNextEpisode}>
                  <Ionicons name="play-skip-forward" size={14} color="#000000" />
                  <Text style={styles.deckChipTextActive}>Sonraki bölüm</Text>
                </PrismPressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      ) : null}

      {zappingOpen ? (
        <View style={[styles.sidePanel, { top: insets.top + 60, bottom: insets.bottom + 180 }]}>
          <View style={styles.sidePanelHeader}>
            <Text style={styles.sidePanelTitle}>Kanallar</Text>
            <PrismPressable onPress={() => setZappingOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </PrismPressable>
          </View>
          <ScrollView>
            {activePlaylist.map((ch) => (
              <PrismPressable
                key={ch.id}
                style={[styles.zapRow, ch.id === nowPlaying.id && styles.zapRowActive]}
                onPress={() => {
                  setNowPlaying(ch, { playlist: activePlaylist });
                  setZappingOpen(false);
                }}
              >
                <Text style={styles.zapTitle} numberOfLines={1}>
                  {ch.name}
                </Text>
              </PrismPressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {subPanelOpen ? (
        <View style={[styles.sidePanel, { top: insets.top + 60, bottom: insets.bottom + 180 }]}>
          <View style={styles.sidePanelHeader}>
            <Text style={styles.sidePanelTitle}>Ses ve altyazı</Text>
            <PrismPressable onPress={() => setSubPanelOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </PrismPressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            <Text style={styles.panelSection}>Ses kanalları</Text>
            {audioTracks.map((t) => (
              <PrismPressable
                key={t.id}
                style={[styles.zapRow, audioIdx === t.id && styles.zapRowActive]}
                onPress={() => setAudioIdx(t.id)}
              >
                <Text style={styles.zapTitle}>{t.name}</Text>
              </PrismPressable>
            ))}

            <Text style={styles.panelSection}>Altyazılar</Text>
            {subTracks.map((t) => (
              <PrismPressable
                key={t.id}
                style={[styles.zapRow, subIdx === t.id && styles.zapRowActive]}
                onPress={() => setSubIdx(t.id)}
              >
                <Text style={styles.zapTitle}>{t.name}</Text>
              </PrismPressable>
            ))}

            <View style={styles.delayRow}>
              <Text style={styles.panelSection}>Gecikme: {subtitleDelayMs} ms</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <PrismPressable
                  style={styles.delayBtn}
                  onPress={() => setSubtitleDelayMs(subtitleDelayMs - 250)}
                >
                  <Text style={styles.delayBtnText}>-250ms</Text>
                </PrismPressable>
                <PrismPressable
                  style={styles.delayBtn}
                  onPress={() => setSubtitleDelayMs(subtitleDelayMs + 250)}
                >
                  <Text style={styles.delayBtnText}>+250ms</Text>
                </PrismPressable>
              </View>
            </View>

            {subLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              subResults.map((r) => (
                <PrismPressable key={r.id} style={styles.zapRow} onPress={() => handlePickSubtitle(r)}>
                  <Text style={styles.zapTitle} numberOfLines={1}>
                    {r.language} · {r.release}
                  </Text>
                </PrismPressable>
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
  center: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '500' },
  backPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backPillText: { color: '#000000', fontWeight: '600' },
  bufferOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  bufferRing: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderTopColor: '#FFFFFF',
  },
  bufferText: { color: PRISM_COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 12,
  },
  topOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(28, 28, 30, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topMeta: { flex: 1, gap: 2 },
  topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  topSub: { color: PRISM_COLORS.textSecondary, fontSize: 12 },
  topRightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  airplayBtn: { width: 36, height: 36 },
  unlockPill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 20,
  },
  unlockText: { color: '#000000', fontSize: 14, fontWeight: '600' },
  commandDeckHost: {
    position: 'absolute',
    left: 16,
    right: 16,
  },
  commandDeck: {
    backgroundColor: 'rgba(20, 20, 22, 0.9)',
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  seekSection: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    minWidth: 42,
    fontVariant: ['tabular-nums'],
  },
  seekTouch: { flex: 1, height: 22, justifyContent: 'center' },
  seekTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  seekFill: { height: '100%', backgroundColor: '#FFFFFF' },
  liveDeckBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: PRISM_COLORS.liveRed },
  liveDeckLabel: { color: PRISM_COLORS.textSecondary, fontSize: 12, fontWeight: '500' },
  liveDeckEngine: { color: PRISM_COLORS.textMuted, fontSize: 12, fontWeight: '500', marginLeft: 'auto' },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  deckBtn: {
    width: 48,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  deckBtnMini: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  playMasterBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckChipsRow: { gap: 8 },
  deckChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  deckChipActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  deckChipText: { color: PRISM_COLORS.textPrimary, fontSize: 13, fontWeight: '500' },
  deckChipTextActive: { color: '#000000', fontSize: 13, fontWeight: '600' },
  sidePanel: {
    position: 'absolute',
    right: 16,
    left: 16,
    backgroundColor: 'rgba(20, 20, 22, 0.96)',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  sidePanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sidePanelTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  panelSection: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    marginTop: 4,
  },
  zapRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    padding: 12,
    borderRadius: 10,
    marginBottom: 6,
  },
  zapRowActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  zapTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '500' },
  delayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  delayBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  delayBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
});
