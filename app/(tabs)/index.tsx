import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  View,
  ViewToken,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import { BentoBottomSheet } from '@/components/BentoBottomSheet';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import {
  getCategoriesByKind,
  getStreamsPage,
  markStreamsDead,
} from '@/db/database';
import { scanStreamsHealth } from '@/services/streamHealthChecker';
import { fetchXtreamShortEpg } from '@/providers/xtreamAdapter';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';
import { useTabletLayout } from '@/utils/responsive';

const PAGE_SIZE = 120;

type EpgFilter = 'all' | 'fav' | 'spor' | 'sinema';

const FILTER_TABS: Array<{ key: EpgFilter; label: string }> = [
  { key: 'all', label: 'Tümü' },
  { key: 'fav', label: 'Favoriler' },
  { key: 'spor', label: 'Spor' },
  { key: 'sinema', label: 'Sinema' },
];

function getMonogram(name: string): string {
  const clean = name.replace(/\b(HD|FHD|UHD|4K|TR)\b/gi, '').replace(/[^A-Za-z0-9]/g, '');
  return (clean.slice(0, 4) || 'TV').toUpperCase();
}

interface EpgCardProps {
  item: StreamItem;
  epg?: ShortEpgInfo;
  isFavorite?: boolean;
  onPress: (item: StreamItem) => void;
  onLongPress: (item: StreamItem) => void;
}

const EpgChannelCard = React.memo(function EpgChannelCard({
  item,
  epg,
  isFavorite,
  onPress,
  onLongPress,
}: EpgCardProps) {
  const [imgErr, setImgErr] = useState(false);
  useEffect(() => {
    setImgErr(false);
  }, [item.id, item.logoUrl]);
  const programTitle = epg?.nowTitle || item.epgNow || 'Canlı Yayın';
  const progress = Math.max(0.08, Math.min(1, epg?.progress ?? item.epgProgress ?? 0.55));
  const timeRange = item.durationLabel || 'Canlı Akış';

  return (
    <PrismPressable
      style={styles.epgCard}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress(item)}
      accessibilityLabel={`${item.name}, ${programTitle}`}
    >
      <View style={styles.cardTopRow}>
        <View style={styles.logoBox}>
          {item.logoUrl && !imgErr ? (
            <Image
              source={{ uri: item.logoUrl }}
              style={styles.logoImg}
              contentFit="contain"
              onError={() => setImgErr(true)}
            />
          ) : (
            <Text style={styles.monogram} numberOfLines={1}>
              {getMonogram(item.name)}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {isFavorite ? (
            <PrismIcon name="heart.fill" size={12} color={PRISM_COLORS.liveRed} />
          ) : null}
          <View style={styles.liveDot} />
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.channelName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.programName} numberOfLines={1}>
          {programTitle}
        </Text>
      </View>

      <View style={styles.cardFooter}>
        <Text style={styles.timeText} numberOfLines={1}>
          {timeRange}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>
    </PrismPressable>
  );
});

export default function LiveTvScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    catalogVersion,
    favorites,
    unlockedCategoryIds,
    unlockCategory,
    userAgent,
    setNowPlaying,
    toggleFavorite,
    bumpCatalogVersion,
  } = usePrismStore();

  const { isTablet } = useTabletLayout();
  const numCols = isTablet ? 3 : 2;
  const [scanningDead, setScanningDead] = useState(false);

  const [filter, setFilter] = useState<EpgFilter>('all');
  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [channels, setChannels] = useState<StreamItem[]>([]);
  const [epgMap, setEpgMap] = useState<Record<string, ShortEpgInfo>>({});
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const epgAttemptedRef = useRef<Set<string>>(new Set());

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? null,
    [profiles, activeProfileId]
  );

  useEffect(() => {
    setSelectedCat('all');
  }, [activeProfileId]);

  useEffect(() => {
    setEpgMap({});
    epgAttemptedRef.current.clear();
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'live', false).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

  const loadChannels = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) {
        setChannels([]);
        setLoading(false);
        return;
      }
      if (!reset && (fetchingRef.current || !hasMore)) return;
      const reqId = reset ? ++requestSeqRef.current : requestSeqRef.current;
      fetchingRef.current = true;
      if (reset) {
        offsetRef.current = 0;
        setLoading(true);
      }
      try {
        const page = await getStreamsPage({
          profileId: activeProfileId,
          kind: 'live',
          categoryId: selectedCat === 'all' ? undefined : selectedCat,
          onlyFavorites: filter === 'fav',
          keywordFilter: filter === 'spor' || filter === 'sinema' ? filter : undefined,
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset: offsetRef.current,
        });
        if (reqId !== requestSeqRef.current) return;
        offsetRef.current += page.length;
        setHasMore(page.length >= PAGE_SIZE);
        setChannels((prev) => (reset ? page : [...prev, ...page]));
      } catch {
        if (reset && reqId === requestSeqRef.current) setChannels([]);
      } finally {
        if (reqId === requestSeqRef.current) {
          fetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [activeProfileId, selectedCat, filter, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    loadChannels(true);
  }, [activeProfileId, selectedCat, filter, catalogVersion, unlockedCategoryIds]);

  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 20 }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken> }) => {
      const prof = activeProfileRef.current;
      if (!prof || prof.type !== 'xtream') return;
      const targets: StreamItem[] = [];
      for (const vt of viewableItems) {
        const item = vt.item as StreamItem | undefined;
        if (!item || !item.remoteId || epgAttemptedRef.current.has(item.id)) continue;
        epgAttemptedRef.current.add(item.id);
        targets.push(item);
        if (targets.length >= 8) break;
      }
      if (targets.length === 0) return;
      Promise.allSettled(
        targets.map(async (ch) => ({
          id: ch.id,
          info: await fetchXtreamShortEpg(prof, ch.remoteId!),
        }))
      ).then((settled) => {
        const patch: Record<string, ShortEpgInfo> = {};
        let hasPatch = false;
        for (const r of settled) {
          if (r.status === 'fulfilled' && r.value.info) {
            patch[r.value.id] = r.value.info;
            hasPatch = true;
          }
        }
        if (hasPatch) {
          setEpgMap((prev) => ({ ...prev, ...patch }));
        }
      });
    }
  ).current;

  const selectedCatName = useMemo(() => {
    if (selectedCat === 'all') return 'Kategoriler';
    return cats.find((c) => c.id === selectedCat)?.name ?? 'Kategoriler';
  }, [selectedCat, cats]);

  const handlePlay = useCallback(
    (item: StreamItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setNowPlaying(item, { playlist: channels });
      router.push('/player');
    },
    [channels, setNowPlaying, router]
  );

  const handleToggleFav = useCallback(
    (item: StreamItem) => {
      Haptics.selectionAsync().catch(() => {});
      toggleFavorite(item.id);
    },
    [toggleFavorite]
  );

  const handleQuickScanDead = useCallback(async () => {
    if (scanningDead || channels.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    setScanningDead(true);
    try {
      const targets = channels.slice(0, 50);
      const res = await scanStreamsHealth({
        streams: targets,
        userAgent,
      });
      if (res.deadIds.length === 0) {
        Alert.alert('Tarama Tamamlandı', `${res.total} kanalın tamamı erişilebilir.`);
        return;
      }
      Alert.alert(
        'Ölü Kanallar Tespit Edildi',
        `${res.total} kanal tarandı, ${res.deadIds.length} ölü yayın bulundu. Gizlensin mi?`,
        [
          { text: 'Vazgeç', style: 'cancel' },
          {
            text: `Gizle (${res.deadIds.length})`,
            style: 'destructive',
            onPress: async () => {
              await markStreamsDead(res.deadIds, true);
              bumpCatalogVersion();
            },
          },
        ]
      );
    } finally {
      setScanningDead(false);
    }
  }, [scanningDead, channels, userAgent, bumpCatalogVersion]);

  const handleSelectLiveCategory = useCallback(
    async (cat: Category) => {
      if (cat.isLocked && !unlockedCategoryIds[cat.id]) {
        if (Platform.OS !== 'web') {
          const hasHw = await LocalAuthentication.hasHardwareAsync().catch(() => false);
          if (hasHw) {
            const auth = await LocalAuthentication.authenticateAsync({
              promptMessage: `${cat.name} kilidini açın`,
              cancelLabel: 'İptal',
            }).catch(() => ({ success: false }));
            if (!auth.success) return;
          }
        }
        unlockCategory(cat.id);
      }
      setFilter('all');
      setSelectedCat(cat.id);
    },
    [unlockedCategoryIds, unlockCategory]
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.largeTitle}>Canlı TV</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {cats.length > 0 ? (
              <PrismPressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCatSheetOpen(true);
                }}
                accessibilityLabel="Kategoriler"
              >
                <LiquidGlassSurface style={styles.catBtn} interactive>
                  <Text style={styles.catBtnText} numberOfLines={1}>
                    {selectedCatName}
                  </Text>
                  <PrismIcon name="chevron.down" size={12} color="#FFFFFF" />
                </LiquidGlassSurface>
              </PrismPressable>
            ) : null}
            {channels.length > 0 ? (
              <PrismPressable
                onPress={handleQuickScanDead}
                accessibilityLabel="Ölü kanalları tara"
                disabled={scanningDead}
              >
                <LiquidGlassSurface style={styles.scanBtn} interactive>
                  {scanningDead ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <PrismIcon name="speedometer" size={16} color="#FFFFFF" />
                  )}
                </LiquidGlassSurface>
              </PrismPressable>
            ) : null}
            <PrismPressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/settings');
              }}
              accessibilityLabel="Ayarlar"
            >
              <LiquidGlassSurface style={styles.scanBtn} interactive>
                <PrismIcon name="gearshape" size={16} color="#FFFFFF" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>
        </View>

        <LiquidGlassSurface style={styles.segmentedWrap} tintColor="rgba(28, 28, 30, 0.65)">
          <View style={styles.segmentedRow}>
            {FILTER_TABS.map((tab) => {
              const selected = filter === tab.key;
              return (
                <PrismPressable
                  key={tab.key}
                  style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedCat('all');
                    setFilter(tab.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[styles.segmentLabel, selected && styles.segmentLabelActive]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </PrismPressable>
              );
            })}
          </View>
        </LiquidGlassSurface>
      </View>

      {loading && channels.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" size="small" />
        </View>
      ) : channels.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>
            {filter === 'fav' ? 'Henüz favori kanal yok' : 'Kanal bulunamadı'}
          </Text>
          <Text style={styles.emptySub}>
            {filter === 'fav'
              ? 'Kanallara uzun basarak favorilere ekleyebilirsiniz.'
              : 'Farklı bir kategori seçin veya Ayarlar’dan listenizi yenileyin.'}
          </Text>
        </View>
      ) : (
        <FlashList
          key={`live-cols-${numCols}`}
          data={channels}
          numColumns={numCols}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, isTablet && { paddingBottom: 32 }]}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          onEndReached={() => loadChannels(false)}
          onEndReachedThreshold={0.4}
          renderItem={({ item, index }) => (
            <View
              style={[
                styles.gridCell,
                isTablet
                  ? { paddingHorizontal: 5 }
                  : index % 2 === 0
                    ? styles.gridCellLeft
                    : styles.gridCellRight,
              ]}
            >
              <EpgChannelCard
                item={item}
                epg={epgMap[item.id]}
                isFavorite={favoriteSet.has(item.id)}
                onPress={handlePlay}
                onLongPress={handleToggleFav}
              />
            </View>
          )}
        />
      )}

      <BentoBottomSheet
        visible={catSheetOpen}
        title="Canlı TV Kategorileri"
        categories={cats}
        selectedId={selectedCat === 'all' ? null : selectedCat}
        favoritesOnly={filter === 'fav'}
        favoritesCount={favorites.length}
        unlockedIds={unlockedCategoryIds}
        onSelectAll={() => {
          setSelectedCat('all');
          setFilter('all');
        }}
        onSelectFavorites={() => {
          setSelectedCat('all');
          setFilter('fav');
        }}
        onSelectCategory={handleSelectLiveCategory}
        onClose={() => setCatSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 12,
  },
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: PRISM_COLORS.textPrimary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scanBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    maxWidth: 150,
  },
  catBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedWrap: {
    borderRadius: 9999,
    padding: 4,
  },
  segmentedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  segmentLabelActive: {
    color: PRISM_COLORS.textPrimary,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 150,
  },
  gridCell: {
    flex: 1,
    marginBottom: 12,
  },
  gridCellLeft: {
    paddingRight: 6,
  },
  gridCellRight: {
    paddingLeft: 6,
  },
  epgCard: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 12,
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 134,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: {
    width: 26,
    height: 26,
  },
  monogram: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  cardBody: {
    gap: 2,
  },
  channelName: {
    fontSize: 13,
    fontWeight: '600',
    color: PRISM_COLORS.textPrimary,
  },
  programName: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
  },
  cardFooter: {
    gap: 5,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: '100%',
    height: 2,
    borderRadius: 1,
    backgroundColor: PRISM_COLORS.bentoPressed,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 90,
    gap: 6,
  },
  emptyTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
