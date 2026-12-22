import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PrismVlcView } from '../modules/prism-vlc';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getStreamsPage } from '@/db/database';
import { verifyXtreamAccount } from '@/providers/xtreamAdapter';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';

export default function MultiviewScreen() {
  useKeepAwake();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [count, setCount] = useState<2 | 4>(4);
  const [allChannels, setAllChannels] = useState<StreamItem[]>([]);
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [maxConn, setMaxConn] = useState<number | null>(null);

  const {
    profiles,
    activeProfileId,
    unlockedCategoryIds,
    multiviewIds,
    multiviewAudioIdx,
    userAgent,
    setMultiviewIds,
    setMultiviewAudioIdx,
    setNowPlaying,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    }
    if (activeProfileId) {
      getStreamsPage({
        profileId: activeProfileId,
        kind: 'live',
        unlockedIds: unlockedCategoryIds,
        limit: 120,
        offset: 0,
      })
        .then(setAllChannels)
        .catch(() => setAllChannels([]));
    }
    if (activeProfile?.type === 'xtream') {
      verifyXtreamAccount(activeProfile)
        .then((info) => setMaxConn(info.maxConnections))
        .catch(() => setMaxConn(null));
    }
    return () => {
      if (Platform.OS !== 'web') {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, [activeProfileId, unlockedCategoryIds, activeProfile]);

  const pool = useMemo(() => {
    if (allChannels.length === 0) return [];
    const byId = new Map(allChannels.map((c) => [c.id, c]));
    const selected: StreamItem[] = [];
    for (const id of multiviewIds) {
      const ch = byId.get(id);
      if (ch && !selected.some((s) => s.id === ch.id)) selected.push(ch);
    }
    for (const ch of allChannels) {
      if (selected.length >= 4) break;
      if (!selected.some((s) => s.id === ch.id)) selected.push(ch);
    }
    return selected.slice(0, count);
  }, [allChannels, multiviewIds, count]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <View style={styles.topBar}>
        <PrismPressable style={styles.orbBtn} onPress={() => router.back()}>
          <Ionicons name="close" size={18} color="#FFFFFF" />
        </PrismPressable>

        <View style={styles.modeGroup}>
          {([2, 4] as const).map((n) => (
            <PrismPressable
              key={n}
              style={[styles.modePill, count === n && styles.modePillActive]}
              onPress={() => setCount(n)}
            >
              <Text style={[styles.modeText, count === n && styles.modeTextActive]}>
                {n}'lü ekran
              </Text>
            </PrismPressable>
          ))}
        </View>

        {maxConn ? <Text style={styles.connText}>En fazla {maxConn} bağlantı</Text> : null}
      </View>

      <View style={styles.grid}>
        {pool.map((ch, idx) => {
          const isAudio = multiviewAudioIdx === idx;
          return (
            <View
              key={ch.id}
              style={[
                styles.cell,
                count === 2 ? styles.cellHalf : styles.cellQuarter,
                isAudio && styles.cellActive,
              ]}
            >
              <PrismVlcView
                style={StyleSheet.absoluteFill}
                sourceUrl={ch.streamUrl}
                userAgent={userAgent}
                muted={!isAudio}
              />
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setMultiviewAudioIdx(idx)} />
              <View style={styles.cellFooter}>
                <Text style={styles.cellTitle} numberOfLines={1}>
                  {ch.name}
                </Text>
                <View style={styles.cellBtns}>
                  <PrismPressable style={styles.cellMiniBtn} onPress={() => setPickerSlot(idx)}>
                    <Ionicons name="swap-horizontal" size={13} color="#FFFFFF" />
                  </PrismPressable>
                  <PrismPressable
                    style={styles.cellMiniBtn}
                    onPress={() => {
                      setNowPlaying(ch, { playlist: allChannels });
                      router.replace('/player');
                    }}
                  >
                    <Ionicons name="expand" size={13} color="#FFFFFF" />
                  </PrismPressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      <Modal visible={pickerSlot !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Kanal seç</Text>
              <PrismPressable onPress={() => setPickerSlot(null)}>
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </PrismPressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              {allChannels.map((ch) => (
                <PrismPressable
                  key={ch.id}
                  style={styles.pickRow}
                  onPress={() => {
                    if (pickerSlot !== null) {
                      const next = [...pool.map((p) => p.id)];
                      next[pickerSlot] = ch.id;
                      setMultiviewIds(next);
                    }
                    setPickerSlot(null);
                  }}
                >
                  <Text style={styles.pickText}>{ch.name}</Text>
                </PrismPressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 12, gap: 10 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orbBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeGroup: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: PRISM_COLORS.bentoElevated,
    padding: 3,
    borderRadius: 18,
  },
  modePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 15 },
  modePillActive: { backgroundColor: '#FFFFFF' },
  modeText: { color: PRISM_COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  modeTextActive: { color: '#000000', fontWeight: '600' },
  connText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    marginLeft: 'auto',
    fontVariant: ['tabular-nums'],
  },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 12,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  cellHalf: { width: '100%', height: '48.5%' },
  cellQuarter: { width: '48.8%', height: '48.5%' },
  cellActive: { borderColor: '#FFFFFF', borderWidth: 1.5 },
  cellFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(17, 17, 19, 0.88)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cellTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '500', flex: 1 },
  cellBtns: { flexDirection: 'row', gap: 6 },
  cellMiniBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  pickRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  pickText: { color: '#FFFFFF', fontSize: 15 },
});
