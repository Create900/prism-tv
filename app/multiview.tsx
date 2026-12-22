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
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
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
                {n}'lü Ekran
              </Text>
            </PrismPressable>
          ))}
        </View>

        {maxConn ? <Text style={styles.connText}>Max {maxConn} Bağlantı</Text> : null}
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
                    <Ionicons name="swap-horizontal" size={13} color={PRISM_COLORS.titanium} />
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
              <Text style={styles.modalTitle}>Kanal Seç</Text>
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
  root: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 10, gap: 10 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orbBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeGroup: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: PRISM_COLORS.bentoBase,
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  modePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  modePillActive: { backgroundColor: PRISM_COLORS.titanium },
  modeText: { color: PRISM_COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  modeTextActive: { color: '#000000', fontWeight: '800' },
  connText: { color: PRISM_COLORS.textMuted, fontSize: 11, marginLeft: 'auto' },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    ...BENTO_CARD_STYLE,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  cellHalf: { width: '100%', height: '48.5%' },
  cellQuarter: { width: '48.8%', height: '48.5%' },
  cellActive: { borderColor: PRISM_COLORS.titanium, borderWidth: 1.5 },
  cellFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(13, 14, 18, 0.88)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cellTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', flex: 1 },
  cellBtns: { flexDirection: 'row', gap: 6 },
  cellMiniBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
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
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    padding: 16,
    gap: 12,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  pickRow: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 10,
    marginBottom: 6,
  },
  pickText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
});
