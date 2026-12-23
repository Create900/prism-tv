import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { PrismVlcView } from '../modules/prism-vlc';
import { syncDefaultOrientation } from '@/utils/responsive';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getStreamsPage } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { resolveStalkerPlayback } from '@/providers/stalkerAdapter';
import { StreamItem } from '@/types/iptv';

export default function MultiviewScreen() {
  useKeepAwake();

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isLandscape = screenWidth > screenHeight;
  const [allChannels, setAllChannels] = useState<StreamItem[]>([]);
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [resolvedMap, setResolvedMap] = useState<
    Record<string, { url: string; headers?: Record<string, string> }>
  >({});
  const [tileStatus, setTileStatus] = useState<Record<string, 'loading' | 'playing' | 'error'>>({});
  const navigatingToPlayerRef = useRef(false);

  const {
    profiles,
    activeProfileId,
    unlockedCategoryIds,
    multiviewIds,
    multiviewAudioIdx,
    smoothMotionMode,
    networkCachingMs,
    userAgent,
    setMultiviewIds,
    setMultiviewAudioIdx,
    setNowPlaying,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ScreenOrientation.unlockAsync().catch(() => {});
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
    return () => {
      if (!navigatingToPlayerRef.current) {
        syncDefaultOrientation();
      }
    };
  }, [activeProfileId, unlockedCategoryIds]);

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
    return selected.slice(0, 4);
  }, [allChannels, multiviewIds]);

  const safeAudioIdx = pool.length > 0 && multiviewAudioIdx < pool.length ? multiviewAudioIdx : 0;
  const activeChannel = pool[safeAudioIdx] ?? pool[0] ?? null;
  const landscapeTileHeight = Math.max(116, Math.floor((screenHeight - insets.top - insets.bottom - 128) / 2));

  useEffect(() => {
    if (!activeProfile || pool.length === 0) return;
    let cancelled = false;
    pool.forEach((ch) => {
      const isStalker = activeProfile.type === 'stalker' || ch.id.includes('_stk_');
      if (!isStalker || resolvedMap[ch.id]) return;
      resolveStalkerPlayback(activeProfile, ch.streamUrl, 'live')
        .then((res) => {
          if (!cancelled) {
            setResolvedMap((prev) => ({
              ...prev,
              [ch.id]: { url: res.url, headers: res.headers },
            }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setTileStatus((prev) => ({ ...prev, [ch.id]: 'error' }));
          }
        });
    });
    return () => {
      cancelled = true;
    };
  }, [pool, activeProfile]);

  const filteredPickerChannels = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return allChannels;
    return allChannels.filter((c) => c.name.toLowerCase().includes(q));
  }, [allChannels, pickerQuery]);

  const fpsLabel =
    smoothMotionMode === 'cinema120'
      ? '120Hz'
      : smoothMotionMode === 'smooth60'
        ? '60 FPS'
        : 'Doğal';

  const handleAssignSlot = (ch: StreamItem) => {
    if (pickerSlot === null || pickerSlot < 0 || pickerSlot >= pool.length) return;
    const nextIds = pool.map((p) => p.id);
    nextIds[pickerSlot] = ch.id;
    setMultiviewIds(nextIds);
    setPickerSlot(null);
    setPickerQuery('');
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top + 8, 20),
          paddingBottom: Math.max(insets.bottom + 12, 24),
          paddingLeft: Math.max(insets.left + 8, 14),
          paddingRight: Math.max(insets.right + 8, 14),
        },
      ]}
    >
      {/* Top Floating Liquid Glass Bar */}
      <View style={styles.topBar}>
        <PrismPressable onPress={() => router.back()} accessibilityLabel="Geri">
          <LiquidGlassSurface style={styles.backBtn} interactive>
            <PrismIcon name="chevron.left" size={18} color="#FFFFFF" weight="semibold" />
          </LiquidGlassSurface>
        </PrismPressable>

        <LiquidGlassSurface style={styles.titlePill}>
          <View style={styles.titlePillInner}>
            <View style={styles.liveDot} />
            <Text style={styles.titlePillText}>Çoklu İzleme • 2x2</Text>
          </View>
        </LiquidGlassSurface>

        <LiquidGlassSurface style={styles.fpsPill}>
          <Text style={styles.fpsText}>{fpsLabel}</Text>
        </LiquidGlassSurface>
      </View>

      {/* 2x2 Live Broadcast Grid */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.grid}
        showsVerticalScrollIndicator={false}
      >
        {pool.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Canlı kanal bulunamadı.</Text>
          </View>
        ) : (
          pool.map((ch, idx) => {
            const isActive = safeAudioIdx === idx;
            const resolved = resolvedMap[ch.id];
            const isStalker = activeProfile?.type === 'stalker' || ch.id.includes('_stk_');
            const effectiveUrl = isStalker ? (resolved?.url ?? '') : ch.streamUrl;
            const effectiveHeaders = resolved?.headers ?? ch.httpHeaders;
            const status = tileStatus[ch.id] ?? 'loading';
            return (
              <PrismPressable
                key={ch.id}
                style={[
                  styles.tile,
                  isLandscape && { aspectRatio: undefined, height: landscapeTileHeight },
                  isActive && styles.tileActive,
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setMultiviewAudioIdx(idx);
                }}
                onLongPress={() => setPickerSlot(idx)}
              >
                {effectiveUrl ? (
                  <PrismVlcView
                    style={StyleSheet.absoluteFill}
                    sourceUrl={effectiveUrl}
                    userAgent={userAgent}
                    httpHeaders={effectiveHeaders}
                    deinterlaceYadif2x={false}
                    aspectRatio="fill"
                    networkCachingMs={networkCachingMs}
                    muted={!isActive}
                    onLoad={() => setTileStatus((prev) => ({ ...prev, [ch.id]: 'playing' }))}
                    onBuffering={(e) =>
                      setTileStatus((prev) => ({
                        ...prev,
                        [ch.id]: e.nativeEvent.isBuffering ? 'loading' : 'playing',
                      }))
                    }
                    onError={() => setTileStatus((prev) => ({ ...prev, [ch.id]: 'error' }))}
                  />
                ) : null}
                <LinearGradient
                  colors={['rgba(0,0,0,0.42)', 'transparent', 'rgba(0,0,0,0.68)']}
                  locations={[0, 0.4, 1]}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />

                {status === 'loading' ? (
                  <View style={styles.tileCenterOverlay} pointerEvents="none">
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  </View>
                ) : status === 'error' ? (
                  <View style={styles.tileCenterOverlay} pointerEvents="none">
                    <View style={styles.tileErrorPill}>
                      <Text style={styles.tileErrorText}>Bağlantı Hatası / Limit</Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.tileTop}>
                  <LiquidGlassSurface style={styles.channelBadge}>
                    <Text style={styles.channelBadgeText} numberOfLines={1}>
                      {ch.name}
                    </Text>
                  </LiquidGlassSurface>

                  <View style={[styles.audioBadge, isActive && styles.audioBadgeActive]}>
                    <PrismIcon
                      name={isActive ? 'speaker.wave.2.fill' : 'speaker.slash'}
                      size={13}
                      color={isActive ? '#000000' : PRISM_COLORS.textSecondary}
                    />
                  </View>
                </View>

                <View style={styles.tileBottom}>
                  <Text style={styles.tileProgram} numberOfLines={1}>
                    {ch.epgNow || ch.name}
                  </Text>
                  <Text style={styles.tileMeta} numberOfLines={1}>
                    {isActive ? 'Ses Açık' : 'Sessiz'}
                  </Text>
                </View>
              </PrismPressable>
            );
          })
        )}
      </ScrollView>

      {/* Bottom Floating Liquid Glass Control Pill */}
      <LiquidGlassSurface style={styles.bottomDock} tintColor="rgba(22, 22, 24, 0.72)">
        <View style={styles.bottomRow}>
          <PrismPressable
            style={styles.bottomBtn}
            onPress={() => {
              setPickerQuery('');
              setPickerSlot(safeAudioIdx);
            }}
          >
            <PrismIcon name="arrow.left.arrow.right" size={15} color="#FFFFFF" />
            <Text style={styles.bottomLabel}>Kanal Değiştir</Text>
          </PrismPressable>

          <PrismPressable
            style={[styles.bottomBtn, styles.bottomBtnActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              if (pool.length > 0) {
                setMultiviewAudioIdx((safeAudioIdx + 1) % pool.length);
              }
            }}
          >
            <PrismIcon name="speaker.wave.2.fill" size={15} color="#FFFFFF" />
            <Text style={styles.bottomLabel}>Ses Odağı</Text>
          </PrismPressable>

          <PrismPressable
            style={styles.bottomBtn}
            onPress={() => {
              if (!activeChannel) return;
              navigatingToPlayerRef.current = true;
              setNowPlaying(activeChannel, { playlist: allChannels });
              router.replace('/player');
            }}
          >
            <PrismIcon name="arrow.up.left.and.arrow.down.right" size={15} color="#FFFFFF" />
            <Text style={styles.bottomLabel}>Tam Ekran</Text>
          </PrismPressable>
        </View>
      </LiquidGlassSurface>

      {/* Channel Picker Modal */}
      <Modal
        visible={pickerSlot !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerSlot(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <LiquidGlassSurface style={StyleSheet.absoluteFill} tintColor="rgba(22, 22, 24, 0.92)">
              <View />
            </LiquidGlassSurface>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Kare {(pickerSlot ?? 0) + 1} İçin Kanal Seç
              </Text>
              <PrismPressable onPress={() => setPickerSlot(null)}>
                <PrismIcon name="xmark" size={18} color="#FFFFFF" />
              </PrismPressable>
            </View>
            <TextInput
              value={pickerQuery}
              onChangeText={setPickerQuery}
              placeholder="Kanal ara..."
              placeholderTextColor={PRISM_COLORS.textSecondary}
              style={styles.modalSearchInput}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <ScrollView style={styles.modalList} keyboardShouldPersistTaps="handled">
              {filteredPickerChannels.map((ch) => (
                <PrismPressable
                  key={ch.id}
                  style={styles.modalRow}
                  onPress={() => handleAssignSlot(ch)}
                >
                  <Text style={styles.modalRowText} numberOfLines={1}>
                    {ch.name}
                  </Text>
                  <View style={styles.liveDot} />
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
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
    paddingHorizontal: 14,
    justifyContent: 'space-between',
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titlePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  titlePillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  titlePillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  fpsPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  fpsText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  tile: {
    width: '48.6%',
    aspectRatio: 4 / 5,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 10,
    justifyContent: 'space-between',
  },
  tileActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  channelBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    maxWidth: '72%',
  },
  channelBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  audioBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(22, 22, 24, 0.72)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioBadgeActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  tileBottom: {
    gap: 2,
  },
  tileProgram: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  tileMeta: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  bottomDock: {
    borderRadius: 9999,
    padding: 5,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bottomBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 9999,
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  bottomBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  bottomLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  emptyBox: {
    width: '100%',
    paddingVertical: 80,
    alignItems: 'center',
  },
  emptyText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    borderRadius: 20,
    maxHeight: '70%',
    padding: 16,
    gap: 12,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  modalSearchInput: {
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    color: '#FFFFFF',
    fontSize: 14,
  },
  tileCenterOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileErrorPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 69, 58, 0.82)',
  },
  tileErrorText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  modalList: {
    maxHeight: 360,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalRowText: {
    color: '#FFFFFF',
    fontSize: 14,
    flex: 1,
    paddingRight: 10,
  },
});
