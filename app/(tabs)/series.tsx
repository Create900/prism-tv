import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BentoBottomSheet } from '@/components/BentoBottomSheet';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getContinueWatchingStreams, getStreamsPage } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 90;
type SortMode = 'default' | 'az' | 'rating' | 'year';
const SORT_LABELS: Record<SortMode, string> = {
  default: 'Varsayılan',
  az: 'A-Z',
  rating: 'Puan',
  year: 'Yıl',
};

export default function SeriesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    activeProfileId,
    catalogVersion,
    nowPlaying,
    favorites,
    unlockedCategoryIds,
    unlockCategory,
    setNowPlaying,
  } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [series, setSeries] = useState<StreamItem[]>([]);
  const [resumeList, setResumeList] = useState<Array<StreamItem & { positionSec: number; durationSec: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const isFetchingRef = useRef(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setSelectedCat('all');
    offsetRef.current = 0;
    isFetchingRef.current = false;
    requestSeqRef.current += 1;
  }, [activeProfileId]);

  useEffect(() => {
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'series', false).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

  useFocusEffect(
    useCallback(() => {
      if (!activeProfileId) return;
      getContinueWatchingStreams({
        profileId: activeProfileId,
        kind: 'series',
        unlockedIds: unlockedCategoryIds,
        limit: 12,
      })
        .then(setResumeList)
        .catch(() => {});
    }, [activeProfileId, catalogVersion, unlockedCategoryIds])
  );

  const selectedCatObj = cats.find((c) => c.id === selectedCat);
  const isLocked = Boolean(selectedCatObj?.isLocked && !unlockedCategoryIds[selectedCatObj.id]);

  const handleUnlock = async (catId: string) => {
    try {
      const hw = await LocalAuthentication.hasHardwareAsync();
      if (!hw) {
        unlockCategory(catId);
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Kilitli kategoriyi aç',
        cancelLabel: 'Vazgeç',
      });
      if (res.success) unlockCategory(catId);
    } catch {
      Alert.alert('Face ID', 'Doğrulama tamamlanamadı.');
    }
  };

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) return;
      if (!reset && (isFetchingRef.current || !hasMore)) return;

      const seq = reset ? ++requestSeqRef.current : requestSeqRef.current;
      const offset = reset ? 0 : offsetRef.current;
      if (reset) {
        offsetRef.current = 0;
        setLoading(true);
        setLoadingMore(false);
      } else {
        setLoadingMore(true);
      }
      isFetchingRef.current = true;

      try {
        const page = await getStreamsPage({
          profileId: activeProfileId,
          kind: 'series',
          categoryId: selectedCat === 'favs' ? undefined : selectedCat,
          onlyFavorites: selectedCat === 'favs',
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset,
        });
        if (seq !== requestSeqRef.current) return;
        offsetRef.current = offset + page.length;
        setHasMore(page.length === PAGE_SIZE);
        setSeries((prev) => (reset ? page : [...prev, ...page]));
      } finally {
        if (seq === requestSeqRef.current) {
          isFetchingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [activeProfileId, selectedCat, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    if (isLocked) {
      setSeries([]);
      setLoading(false);
      return;
    }
    loadPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileId, selectedCat, catalogVersion, isLocked]);

  const sortedSeries = useMemo(() => {
    if (sortMode === 'default') return series;
    const copy = [...series];
    if (sortMode === 'az') {
      copy.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    } else if (sortMode === 'rating') {
      copy.sort((a, b) => parseFloat(b.rating || '0') - parseFloat(a.rating || '0'));
    } else if (sortMode === 'year') {
      copy.sort((a, b) => parseInt(b.year || '0', 10) - parseInt(a.year || '0', 10));
    }
    return copy;
  }, [series, sortMode]);

  const resumeProgressMap = useMemo(() => {
    const map: Record<string, number> = {};
    resumeList.forEach((r) => {
      map[r.id] = r.durationSec > 0 ? Math.min(1, Math.max(0.05, r.positionSec / r.durationSec)) : 0.35;
    });
    return map;
  }, [resumeList]);

  const showcaseItems = useMemo(() => {
    if (resumeList.length > 0) return resumeList.slice(0, 8);
    return sortedSeries.slice(0, 8);
  }, [resumeList, sortedSeries]);

  const activeCatName = selectedCat === 'favs' ? 'Favoriler' : selectedCatObj?.name ?? 'Tüm Diziler';

  const cycleSort = () => {
    Haptics.selectionAsync().catch(() => {});
    const order: SortMode[] = ['default', 'az', 'rating', 'year'];
    const next = order[(order.indexOf(sortMode) + 1) % order.length];
    setSortMode(next);
  };

  const headerSection = (
    <View style={[styles.headerRoot, { paddingTop: insets.top + 10 }]}>
      {/* iOS Large Title Bar */}
      <View style={styles.largeTitleRow}>
        <Text style={styles.largeTitle}>Diziler</Text>
        <View style={styles.headerControls}>
          <PrismPressable style={styles.catSelectorPill} onPress={() => setDrawerOpen(true)}>
            <Text style={styles.catSelectorText} numberOfLines={1}>
              {activeCatName}
            </Text>
            <Ionicons name="chevron-down" size={13} color={PRISM_COLORS.textSecondary} />
          </PrismPressable>

          <PrismPressable
            style={styles.iconCircle}
            onPress={cycleSort}
            accessibilityLabel={`Sıralama: ${SORT_LABELS[sortMode]}`}
          >
            <Ionicons name="swap-vertical" size={17} color="#FFFFFF" />
          </PrismPressable>

          <PrismPressable
            style={styles.iconCircle}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Ayarlar"
          >
            <Ionicons name="settings-outline" size={17} color="#FFFFFF" />
          </PrismPressable>
        </View>
      </View>

      {/* Peek-Carousel of Vertical Poster Showcase Cards */}
      {showcaseItems.length > 0 ? (
        <View style={styles.showcaseSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>
              {resumeList.length > 0 ? 'İzlemeye Devam Et' : 'Öne Çıkanlar'}
            </Text>
            {sortMode !== 'default' ? (
              <Text style={styles.sortBadge}>{SORT_LABELS[sortMode]}</Text>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={212}
            contentContainerStyle={styles.showcaseScroll}
          >
            {showcaseItems.map((item) => {
              const posterUri = item.logoUrl || item.backdropUrl;
              const pct = resumeProgressMap[item.id];
              return (
                <PrismPressable
                  key={item.id}
                  style={styles.showcaseCard}
                  onPress={() => router.push({ pathname: '/detail', params: { id: item.id } })}
                >
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <View style={[StyleSheet.absoluteFill, styles.posterFallback]}>
                      <Ionicons name="albums-outline" size={28} color={PRISM_COLORS.textMuted} />
                    </View>
                  )}

                  <LinearGradient
                    colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0.9)']}
                    locations={[0.45, 0.72, 1]}
                    style={StyleSheet.absoluteFill}
                  />

                  <View style={styles.showcaseBottom}>
                    <View style={styles.showcaseTextCol}>
                      <Text style={styles.showcaseTitle} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.showcaseSub} numberOfLines={1}>
                        {[item.year, item.genre].filter(Boolean).join(' · ') || 'Dizi'}
                      </Text>
                    </View>

                    <PrismPressable
                      style={styles.showcasePlayBtn}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setNowPlaying(item);
                        router.push({ pathname: '/detail', params: { id: item.id } });
                      }}
                      accessibilityLabel={`${item.name} aç`}
                    >
                      <Ionicons name="play" size={14} color="#000000" />
                    </PrismPressable>
                  </View>

                  {pct ? (
                    <View style={styles.showcaseProgressTrack}>
                      <View style={[styles.showcaseProgressFill, { width: `${Math.round(pct * 100)}%` }]} />
                    </View>
                  ) : null}
                </PrismPressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.catalogHeaderRow}>
        <Text style={styles.sectionLabel}>Kütüphane</Text>
        <Text style={styles.countText}>{sortedSeries.length} dizi</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <SpatialBackdrop />

      {isLocked && selectedCatObj ? (
        <View style={styles.lockedWrap}>
          {headerSection}
          <View style={styles.lockedCard}>
            <Ionicons name="lock-closed" size={26} color="#FFFFFF" />
            <Text style={styles.lockedTitle}>{selectedCatObj.name}</Text>
            <Text style={styles.lockedSub}>Bu kategori Face ID korumalıdır.</Text>
            <PrismPressable style={styles.unlockBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
              <Text style={styles.unlockBtnText}>Kilidi aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flexOne}>
          {headerSection}
          <View style={styles.center}>
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        </View>
      ) : (
        <FlashList
          data={sortedSeries}
          numColumns={3}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={headerSection}
          contentContainerStyle={{
            paddingBottom: (nowPlaying ? 154 : 92) + insets.bottom,
          }}
          onEndReached={() => {
            if (hasMore && !loadingMore) loadPage(false);
          }}
          onEndReachedThreshold={0.45}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 20 }} /> : null
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Bu kategoride dizi bulunamadı.</Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const posterUri = item.logoUrl || item.backdropUrl;
            const pct = resumeProgressMap[item.id];
            const colIndex = index % 3;
            return (
              <PrismPressable
                style={[
                  styles.posterCell,
                  colIndex === 0 && styles.posterColLeft,
                  colIndex === 1 && styles.posterColMid,
                  colIndex === 2 && styles.posterColRight,
                ]}
                onPress={() => router.push({ pathname: '/detail', params: { id: item.id } })}
              >
                <View style={styles.posterFrame}>
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
                  ) : (
                    <View style={styles.posterFallback}>
                      <Ionicons name="albums-outline" size={22} color={PRISM_COLORS.textMuted} />
                    </View>
                  )}

                  {item.rating ? (
                    <View style={styles.ratingTag}>
                      <Text style={styles.ratingText}>{item.rating}</Text>
                    </View>
                  ) : null}

                  {pct ? (
                    <View style={styles.posterProgressTrack}>
                      <View style={[styles.posterProgressFill, { width: `${Math.round(pct * 100)}%` }]} />
                    </View>
                  ) : null}
                </View>

                <Text style={styles.posterTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.year ? <Text style={styles.posterYear}>{item.year}</Text> : null}
              </PrismPressable>
            );
          }}
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Dizi Kategorileri"
        categories={cats}
        selectedId={selectedCat === 'all' || selectedCat === 'favs' ? null : selectedCat}
        favoritesOnly={selectedCat === 'favs'}
        favoritesCount={favorites.length}
        unlockedIds={unlockedCategoryIds}
        onSelectAll={() => {
          setSelectedCat('all');
          setDrawerOpen(false);
        }}
        onSelectFavorites={() => {
          setSelectedCat('favs');
          setDrawerOpen(false);
        }}
        onSelectCategory={(cat) => {
          setSelectedCat(cat.id);
          setDrawerOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  flexOne: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerRoot: { paddingBottom: 8 },
  largeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  largeTitle: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catSelectorPill: {
    maxWidth: 136,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  catSelectorText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showcaseSection: {
    marginBottom: 18,
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  sectionLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  sortBadge: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  showcaseScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  showcaseCard: {
    width: 200,
    height: 290,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    justifyContent: 'flex-end',
  },
  showcaseBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    padding: 12,
    gap: 8,
  },
  showcaseTextCol: {
    flex: 1,
    gap: 2,
  },
  showcaseTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  showcaseSub: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 11,
    fontWeight: '500',
  },
  showcasePlayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  showcaseProgressTrack: {
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  showcaseProgressFill: {
    height: 2.5,
    backgroundColor: '#FFFFFF',
  },
  catalogHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  countText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  posterCell: {
    flex: 1,
    marginBottom: 14,
  },
  posterColLeft: {
    paddingLeft: 16,
    paddingRight: 4,
  },
  posterColMid: {
    paddingHorizontal: 6,
  },
  posterColRight: {
    paddingLeft: 4,
    paddingRight: 16,
  },
  posterFrame: {
    aspectRatio: 2 / 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  posterFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  ratingTag: {
    position: 'absolute',
    top: 6,
    right: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  posterProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  posterProgressFill: {
    height: 2.5,
    backgroundColor: '#FFFFFF',
  },
  posterTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 5,
    letterSpacing: -0.1,
  },
  posterYear: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  lockedWrap: { flex: 1 },
  lockedCard: {
    margin: 16,
    padding: 24,
    borderRadius: 16,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    gap: 10,
  },
  lockedTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
  lockedSub: { color: PRISM_COLORS.textSecondary, fontSize: 14 },
  unlockBtn: {
    marginTop: 6,
    height: 44,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockBtnText: { color: '#000000', fontSize: 15, fontWeight: '600' },
  emptyBox: { padding: 32, alignItems: 'center' },
  emptyText: { color: PRISM_COLORS.textMuted, fontSize: 14 },
});
