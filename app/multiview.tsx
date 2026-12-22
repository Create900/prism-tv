import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { getStreamsPage } from '@/db/database';
import { verifyXtreamAccount } from '@/providers/xtreamAdapter';
import { StreamItem } from '@/types/iptv';

type CellState = 'loading' | 'playing' | 'error';

export default function MultiviewScreen() {
  useKeepAwake();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [count, setCount] = useState<2 | 4>(4);
  const [allChannels, setAllChannels] = useState<StreamItem[]>([]);
  const [cellStates, setCellStates] = useState<Record<string, CellState>>({});
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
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
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    if (activeProfileId) {
      getStreamsPage({
        profileId: activeProfileId,
        kind: 'live',
        unlockedIds: unlockedCategoryIds,
        limit: 120,
        offset: 0,
      })
        .then((rows) => {
          setAllChannels(rows);
        })
        .catch(() => setAllChannels([]));
    }
    if (activeProfile?.type === 'xtream') {
      verifyXtreamAccount(activeProfile)
        .then((info) => setMaxConn(info.maxConnections))
        .catch(() => setMaxConn(null));
    } else {
      setMaxConn(null);
    }
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [activeProfileId, unlockedCategoryIds]);

  const pool = useMemo(() => {
    if (allChannels.length === 0) return [];
    const byId = new Map(allChannels.map((c) => [c.id, c]));
    const selected: StreamItem[] = [];
    for (const id of multiviewIds) {
      const ch = byId.get(id);
      if (ch && !selected.some((s) => s.id === ch.id)) {
        selected.push(ch);
      }
    }
    for (const ch of allChannels) {
      if (selected.length >= 4) break;
      if (!selected.some((s) => s.id === ch.id)) {
        selected.push(ch);
      }
    }
    return selected.slice(0, 4);
  }, [allChannels, multiviewIds]);

  const cells = pool.slice(0, count);
  const overConnectionLimit = typeof maxConn === 'number' && maxConn > 0 && cells.length > maxConn;

  const assignSlotChannel = (slotIdx: number, channel: StreamItem) => {
    const nextIds = pool.map((c) => c.id);
    while (nextIds.length <= slotIdx) nextIds.push(channel.id);
    nextIds[slotIdx] = channel.id;
    setMultiviewIds(nextIds);
    setCellStates((prev) => ({ ...prev, [channel.id]: 'loading' }));
    setPickerSlot(null);
  };

  const renderCell = (ch: StreamItem, idx: number) => {
    const audioActive = idx === multiviewAudioIdx;
    const status = cellStates[ch.id] ?? 'loading';
    return (
      <Pressable
        key={ch.id}
        style={[styles.cell, audioActive && styles.cellActive]}
        onPress={() => setMultiviewAudioIdx(idx)}
      >
        <PrismVlcView
          style={StyleSheet.absoluteFill}
          sourceUrl={ch.streamUrl}
          userAgent={ch.httpHeaders?.['User-Agent'] || userAgent}
          httpHeaders={ch.httpHeaders}
          paused={closing}
          muted={!audioActive}
          deinterlaceYadif2x={false}
          onLoad={() => setCellStates((prev) => ({ ...prev, [ch.id]: 'playing' }))}
          onError={() => setCellStates((prev) => ({ ...prev, [ch.id]: 'error' }))}
        />

        {status === 'loading' ? (
          <View style={styles.statusOverlay} pointerEvents="none">
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : status === 'error' ? (
          <View style={styles.statusOverlay} pointerEvents="none">
            <Ionicons name="alert-circle-outline" size={22} color="#FF453A" />
            <Text style={styles.errorText}>Bağlantı Hatası</Text>
          </View>
        ) : null}

        <View style={styles.cellOverlay}>
          <View style={styles.cellTop}>
            <Text style={styles.cellBadge} numberOfLines={1}>{ch.name}</Text>
            <Ionicons
              name={audioActive ? 'volume-high' : 'volume-mute'}
              size={16}
              color={audioActive ? '#30D158' : 'rgba(255,255,255,0.6)'}
            />
          </View>
          <View style={styles.cellBottom}>
            <Pressable
              style={styles.slotBtn}
              onPress={() => setPickerSlot(idx)}
              accessibilityLabel="Kanal değiştir"
            >
              <Ionicons name="swap-horizontal" size={14} color="#FFFFFF" />
            </Pressable>
            <Pressable
              style={styles.slotBtn}
              onPress={() => {
                setClosing(true);
                setNowPlaying(ch, { playlist: allChannels.length > 0 ? allChannels : pool });
                router.replace('/player');
              }}
              accessibilityLabel="Tam ekran oynat"
            >
              <Ionicons name="expand" size={14} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 8),
          paddingBottom: Math.max(insets.bottom, 8),
          paddingLeft: Math.max(insets.left, 14),
          paddingRight: Math.max(insets.right, 14),
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <LiquidGlassSurface style={styles.titlePill}>
            <View style={styles.titleInner}>
              <Ionicons name="grid" size={16} color="#FFFFFF" />
              <Text style={styles.title}>Multiview</Text>
            </View>
          </LiquidGlassSurface>
          {overConnectionLimit ? (
            <View style={styles.limitBadge}>
              <Ionicons name="warning-outline" size={13} color="#FFD60A" />
              <Text style={styles.limitText}>Hesap limiti: {maxConn} bağlantı</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Pressable onPress={() => setPickerSlot(0)}>
            <LiquidGlassSurface style={styles.toggleBtn} interactive>
              <Text style={styles.toggleText}>Kanallar</Text>
            </LiquidGlassSurface>
          </Pressable>
          <Pressable
            onPress={() => {
              const nextCount = count === 4 ? 2 : 4;
              setCount(nextCount);
              if (multiviewAudioIdx >= nextCount) setMultiviewAudioIdx(0);
            }}
          >
            <LiquidGlassSurface style={styles.toggleBtn} interactive>
              <Text style={styles.toggleText}>{count === 4 ? "2'li" : "4'lü (2x2)"}</Text>
            </LiquidGlassSurface>
          </Pressable>
          <Pressable
            onPress={() => {
              setClosing(true);
              router.back();
            }}
            accessibilityLabel="Multiview kapat"
          >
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
      ) : count === 2 ? (
        <View style={styles.gridRow}>
          {cells.map((ch, idx) => renderCell(ch, idx))}
        </View>
      ) : (
        <View style={styles.gridCol}>
          <View style={styles.gridRow}>
            {cells.slice(0, 2).map((ch, idx) => renderCell(ch, idx))}
          </View>
          <View style={styles.gridRow}>
            {cells.slice(2, 4).map((ch, idx) => renderCell(ch, idx + 2))}
          </View>
        </View>
      )}

      <Modal visible={pickerSlot !== null} transparent animationType="fade" onRequestClose={() => setPickerSlot(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>
                {(pickerSlot ?? 0) + 1}. Kare İçin Kanal Seç
              </Text>
              <Pressable onPress={() => setPickerSlot(null)}>
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {allChannels.map((ch) => (
                <Pressable
                  key={ch.id}
                  style={styles.pickRow}
                  onPress={() => assignSlotChannel(pickerSlot ?? 0, ch)}
                >
                  <Text style={styles.pickName} numberOfLines={1}>{ch.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titlePill: { height: 36, borderRadius: 18, justifyContent: 'center' },
  titleInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  title: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  limitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,214,10,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  limitText: { color: '#FFD60A', fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  toggleBtn: { height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center' },
  toggleText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  gridCol: { flex: 1, gap: 8 },
  gridRow: { flex: 1, flexDirection: 'row', gap: 8 },
  cell: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#111218',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  cellActive: { borderColor: '#FFFFFF' },
  statusOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    gap: 4,
  },
  errorText: { color: '#FF453A', fontSize: 11, fontWeight: '700' },
  cellOverlay: { ...StyleSheet.absoluteFillObject, padding: 10, justifyContent: 'space-between' },
  cellTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cellBadge: { backgroundColor: 'rgba(0,0,0,0.6)', color: '#FFFFFF', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, maxWidth: '80%' },
  cellBottom: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  slotBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 440, maxHeight: '82%', backgroundColor: '#161822', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.14)', marginBottom: 8 },
  modalTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  pickRow: { paddingVertical: 11, paddingHorizontal: 10, borderRadius: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  pickName: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '600' },
});
