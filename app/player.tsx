import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PrismVlcView, PrismVlcViewRef } from '../modules/prism-vlc';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { getFallbackEngine } from '@/services/streamRouter';
import { downloadSubtitleToCache, searchOpenSubtitles } from '@/services/openSubtitles';
import { OpenSubtitleResult } from '@/types/iptv';

export default function PlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const vlcRef = useRef<PrismVlcViewRef>(null);

  const {
    nowPlaying,
    activeEngine,
    isPlaying,
    yadif2xEnabled,
    smoothMotionMode,
    userAgent,
    openSubtitlesApiKey,
    externalSubtitleUri,
    subtitleDelayMs,
    streams,
    setNowPlaying,
    setActiveEngine,
    setIsPlaying,
    toggleYadif2x,
    setExternalSubtitle,
    setSubtitleDelayMs,
  } = usePrismStore();

  const [hudVisible, setHudVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [zappingOpen, setZappingOpen] = useState(false);
  const [subPanelOpen, setSubPanelOpen] = useState(false);
  const [subResults, setSubResults] = useState<OpenSubtitleResult[]>([]);
  const [subLoading, setSubLoading] = useState(false);

  const sourceUrl = nowPlaying?.streamUrl || '';
  const liveChannels = streams.filter((s) => s.kind === 'live');

  // Native iOS AVPlayer (expo-video) for HLS/MP4 + PiP + AirPlay
  const avPlayer = useVideoPlayer(
    activeEngine === 'AVPlayer' && sourceUrl ? sourceUrl : null,
    (p) => {
      p.loop = false;
      p.play();
    }
  );

  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (activeEngine === 'AVPlayer') {
      if (isPlaying) avPlayer.play();
      else avPlayer.pause();
    }
  }, [isPlaying, activeEngine, avPlayer]);

  if (!nowPlaying) {
    return (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ color: '#fff' }}>Oynatılacak yayın seçilmedi.</Text>
      </View>
    );
  }

  const handleEngineFallback = () => {
    const next = getFallbackEngine(activeEngine);
    setActiveEngine(next);
  };

  const handleOpenSubtitles = async () => {
    setSubPanelOpen(true);
    setZappingOpen(false);
    setSubLoading(true);
    try {
      const list = await searchOpenSubtitles(nowPlaying.name, openSubtitlesApiKey);
      setSubResults(list);
    } catch (e: any) {
      Alert.alert('OpenSubtitles', e?.message || 'Altyazı araması başarısız.');
    } finally {
      setSubLoading(false);
    }
  };

  const handlePickSubtitle = async (res: OpenSubtitleResult) => {
    try {
      const localSrt = await downloadSubtitleToCache(res.fileId, openSubtitlesApiKey);
      if (localSrt) {
        setExternalSubtitle(localSrt);
        setActiveEngine('VLCKit');
      }
      Alert.alert('Altyazı Eklendi', `${res.language} · ${res.release}`);
    } catch (e: any) {
      Alert.alert('Altyazı Hatası', e?.message || 'İndirilemedi.');
    }
  };

  const handleSeek = (deltaSec: number) => {
    if (activeEngine === 'AVPlayer') {
      avPlayer.seekBy(deltaSec);
    } else {
      vlcRef.current?.seekTo(Math.max(0, 30 + deltaSec)).catch(() => {});
    }
  };

  return (
    <View style={styles.root}>
      {/* Dual Engine Hybrid Renderer */}
      {activeEngine === 'AVPlayer' ? (
        <VideoView
          style={StyleSheet.absoluteFill}
          player={avPlayer}
          allowsPictureInPicture
          startsPictureInPictureAutomatically
          contentFit="contain"
          nativeControls={false}
        />
      ) : (
        <PrismVlcView
          ref={vlcRef}
          style={StyleSheet.absoluteFill}
          sourceUrl={sourceUrl}
          userAgent={userAgent}
          paused={!isPlaying}
          deinterlaceYadif2x={yadif2xEnabled}
          smoothMotion={smoothMotionMode !== 'off'}
          externalSubtitleUri={externalSubtitleUri}
          subtitleDelayMs={subtitleDelayMs}
          onError={() => handleEngineFallback()}
        />
      )}

      {/* Center Tap Target to Toggle Liquid Glass HUD */}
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

      {locked ? (
        <View style={[styles.lockedPillWrap, { top: insets.top + 12 }]}>
          <Pressable onPress={() => setLocked(false)}>
            <LiquidGlassSurface style={styles.lockedPill} interactive>
              <View style={styles.rowCenter}>
                <Ionicons name="lock-closed" size={15} color="#FFFFFF" />
                <Text style={styles.pillText}>Ekran Kilitli · Açmak İçin Dokun</Text>
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </View>
      ) : hudVisible ? (
        <View
          style={[
            styles.hudOverlay,
            { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 18) },
          ]}
          pointerEvents="box-none"
        >
          {/* Top Liquid Glass Bar */}
          <View style={styles.topRow}>
            <View style={styles.topLeft}>
              <Pressable onPress={() => router.back()}>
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
            </View>

            <View style={styles.topRight}>
              <Pressable onPress={toggleYadif2x}>
                <LiquidGlassSurface style={[styles.fpsPill, yadif2xEnabled && styles.fpsPillOn]} interactive>
                  <Text style={styles.fpsText}>{yadif2xEnabled ? '60 FPS' : 'Doğal'}</Text>
                </LiquidGlassSurface>
              </Pressable>
              <Pressable
                onPress={() => {
                  setZappingOpen((v) => !v);
                  setSubPanelOpen(false);
                }}
              >
                <LiquidGlassSurface style={styles.orbBtn} interactive>
                  <Ionicons name="list" size={18} color="#FFFFFF" />
                </LiquidGlassSurface>
              </Pressable>
            </View>
          </View>

          {/* Bottom Liquid Glass Controls Capsule */}
          <LiquidGlassSurface style={styles.bottomCapsule}>
            <View style={styles.controlsRow}>
              <View style={styles.ctrlGroup}>
                <Pressable style={styles.smallBtn} onPress={() => setLocked(true)}>
                  <Ionicons name="lock-open-outline" size={18} color="#FFFFFF" />
                </Pressable>
                <Pressable style={styles.subBtn} onPress={handleOpenSubtitles}>
                  <Ionicons name="chatbox-ellipses-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.pillText}>Altyazı</Text>
                </Pressable>
              </View>

              <View style={styles.ctrlGroup}>
                <Pressable style={styles.smallBtn} onPress={() => handleSeek(-10)}>
                  <Ionicons name="play-back" size={20} color="#FFFFFF" />
                </Pressable>
                <Pressable
                  style={styles.playCenter}
                  onPress={() => setIsPlaying(!isPlaying)}
                >
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#FFFFFF" />
                </Pressable>
                <Pressable style={styles.smallBtn} onPress={() => handleSeek(10)}>
                  <Ionicons name="play-forward" size={20} color="#FFFFFF" />
                </Pressable>
              </View>

              <Pressable
                style={styles.subBtn}
                onPress={() => router.push('/multiview')}
              >
                <Ionicons name="grid-outline" size={16} color="#FFFFFF" />
                <Text style={styles.pillText}>2x2</Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>
        </View>
      ) : null}

      {/* Right-Edge Liquid Glass Fast Zapping Drawer */}
      {zappingOpen ? (
        <LiquidGlassSurface
          style={[
            styles.drawer,
            { top: insets.top + 58, bottom: Math.max(insets.bottom, 18) },
          ]}
        >
          <View style={styles.drawerHead}>
            <Text style={styles.drawerTitle}>Hızlı Zapping</Text>
            <Pressable onPress={() => setZappingOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {liveChannels.map((ch) => (
              <Pressable
                key={ch.id}
                style={[styles.zapRow, nowPlaying.id === ch.id && styles.zapRowActive]}
                onPress={() => setNowPlaying(ch)}
              >
                <Text style={styles.zapName} numberOfLines={1}>{ch.name}</Text>
                <Text style={styles.zapEpg} numberOfLines={1}>{ch.epgNow || 'Canlı'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </LiquidGlassSurface>
      ) : null}

      {/* OpenSubtitles Turkish Search & ±0.5s Sync Panel */}
      {subPanelOpen ? (
        <LiquidGlassSurface
          style={[
            styles.drawer,
            { width: 280, top: insets.top + 58, bottom: Math.max(insets.bottom, 18) },
          ]}
        >
          <View style={styles.drawerHead}>
            <Text style={styles.drawerTitle}>OpenSubtitles · Altyazı</Text>
            <Pressable onPress={() => setSubPanelOpen(false)}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          <View style={styles.syncRow}>
            <Text style={styles.syncLabel}>
              Senkron: {(subtitleDelayMs / 1000).toFixed(1)} sn
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                style={styles.syncBtn}
                onPress={() => setSubtitleDelayMs(subtitleDelayMs - 500)}
              >
                <Text style={styles.pillText}>-0.5s</Text>
              </Pressable>
              <Pressable
                style={styles.syncBtn}
                onPress={() => setSubtitleDelayMs(subtitleDelayMs + 500)}
              >
                <Text style={styles.pillText}>+0.5s</Text>
              </Pressable>
            </View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {subLoading ? (
              <Text style={styles.zapEpg}>Türkçe altyazılar aranıyor...</Text>
            ) : (
              subResults.map((r) => (
                <Pressable key={r.id} style={styles.zapRow} onPress={() => handlePickSubtitle(r)}>
                  <Text style={styles.zapName}>{r.language} · {r.matchScore}</Text>
                  <Text style={styles.zapEpg} numberOfLines={1}>{r.release}</Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </LiquidGlassSurface>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  hudOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  topLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  orbBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  titlePill: { flex: 1, height: 42, borderRadius: 21, justifyContent: 'center' },
  titlePillInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  titleText: { flex: 1, color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  engineChip: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  engineChipText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  fpsPill: { height: 42, paddingHorizontal: 12, borderRadius: 21, justifyContent: 'center' },
  fpsPillOn: { backgroundColor: 'rgba(48,209,88,0.28)' },
  fpsText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  bottomCapsule: { borderRadius: 28, paddingHorizontal: 12, paddingVertical: 10 },
  controlsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ctrlGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  playCenter: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  subBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  pillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  lockedPillWrap: { position: 'absolute', left: 16 },
  lockedPill: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drawer: { position: 'absolute', right: 12, width: 246, borderRadius: 24, padding: 12 },
  drawerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.14)', marginBottom: 8 },
  drawerTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  zapRow: { padding: 10, borderRadius: 12, marginBottom: 4 },
  zapRowActive: { backgroundColor: 'rgba(255,255,255,0.18)' },
  zapName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  zapEpg: { color: 'rgba(255,255,255,0.65)', fontSize: 11, marginTop: 2 },
  syncRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  syncLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  syncBtn: { backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
});
