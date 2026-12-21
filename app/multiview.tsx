import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PrismVlcView } from '../modules/prism-vlc';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { getStreamsPage } from '@/db/database';
import { StreamItem } from '@/types/iptv';

export default function MultiviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [count, setCount] = useState<2 | 4>(4);
  const [pool, setPool] = useState<StreamItem[]>([]);

  const {
    activeProfileId,
    unlockedCategoryIds,
    multiviewAudioIdx,
    yadif2xEnabled,
    userAgent,
    setMultiviewAudioIdx,
    setNowPlaying,
  } = usePrismStore();

  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    if (activeProfileId) {
      getStreamsPage({
        profileId: activeProfileId,
        kind: 'live',
        unlockedIds: unlockedCategoryIds,
        limit: 4,
        offset: 0,
      })
        .then(setPool)
        .catch(() => setPool([]));
    }
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [activeProfileId, unlockedCategoryIds]);

  const cells = pool.slice(0, count);

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 10),
          paddingBottom: Math.max(insets.bottom, 10),
          paddingLeft: Math.max(insets.left, 14),
          paddingRight: Math.max(insets.right, 14),
        },
      ]}
    >
      <View style={styles.header}>
        <LiquidGlassSurface style={styles.titlePill}>
          <View style={styles.titleInner}>
            <Ionicons name="grid" size={16} color="#FFFFFF" />
            <Text style={styles.title}>Multiview</Text>
          </View>
        </LiquidGlassSurface>

        <View style={styles.actions}>
          <Pressable onPress={() => setCount(count === 4 ? 2 : 4)}>
            <LiquidGlassSurface style={styles.toggleBtn} interactive>
              <Text style={styles.toggleText}>{count === 4 ? "2'li" : "4'lü (2x2)"}</Text>
            </LiquidGlassSurface>
          </Pressable>
          <Pressable onPress={() => router.back()}>
            <LiquidGlassSurface style={styles.closeBtn} interactive>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
        </View>
      </View>

      {cells.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: 'rgba(255,255,255,0.65)' }}>
            Multiview için canlı kanal bulunamadı.
          </Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {cells.map((ch, idx) => {
            const audioActive = idx === multiviewAudioIdx;
            return (
              <Pressable
                key={ch.id}
                style={[
                  styles.cell,
                  count === 2 ? styles.cellHalf : styles.cellQuarter,
                  audioActive && styles.cellActive,
                ]}
                onPress={() => setMultiviewAudioIdx(idx)}
              >
                <PrismVlcView
                  style={StyleSheet.absoluteFill}
                  sourceUrl={ch.streamUrl}
                  userAgent={userAgent}
                  muted={!audioActive}
                  deinterlaceYadif2x={yadif2xEnabled}
                />
                <View style={styles.cellOverlay}>
                  <View style={styles.cellTop}>
                    <Text style={styles.cellBadge} numberOfLines={1}>{ch.name}</Text>
                    <Ionicons
                      name={audioActive ? 'volume-high' : 'volume-mute'}
                      size={16}
                      color={audioActive ? '#30D158' : 'rgba(255,255,255,0.6)'}
                    />
                  </View>
                  <Pressable
                    style={styles.expandBtn}
                    onPress={() => {
                      setNowPlaying(ch, { playlist: pool });
                      router.replace('/player');
                    }}
                  >
                    <Ionicons name="expand" size={14} color="#FFFFFF" />
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titlePill: { height: 38, borderRadius: 19, justifyContent: 'center' },
  titleInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  title: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  toggleBtn: { height: 38, borderRadius: 19, paddingHorizontal: 14, justifyContent: 'center' },
  toggleText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  closeBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#111218', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.14)' },
  cellHalf: { width: '49%', height: '100%' },
  cellQuarter: { width: '49%', height: '48.5%' },
  cellActive: { borderColor: '#FFFFFF' },
  cellOverlay: { ...StyleSheet.absoluteFillObject, padding: 10, justifyContent: 'space-between' },
  cellTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cellBadge: { backgroundColor: 'rgba(0,0,0,0.6)', color: '#FFFFFF', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, maxWidth: '80%' },
  expandBtn: { alignSelf: 'flex-end', width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
