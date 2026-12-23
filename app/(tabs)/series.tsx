import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import {
  getCategoriesByKind,
  getContinueWatchingStreams,
  getStreamsPage,
  searchStreamsFTS,
} from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, StreamItem } from '@/types/iptv';
import { useTabletLayout } from '@/utils/responsive';

const PAGE_SIZE = 90;

export default function SeriesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet, isLandscape } = useTabletLayout();
  const numCols = isTablet ? (isLandscape ? 6 : 5) : 3;
  const { activeProfileId, catalogVersion, unlockedCategoryIds, unlockCategory } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [query, setQuery] = useState('');
  const [series, setSeries] = useState<StreamItem[]>([]);
  const [searchResults, setSearchResults] = useState<StreamItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [continueItems, setContinueItems] = useState<
    Array<StreamItem & { positionSec: number; durationSec: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    setSelectedCat('all');
    offsetRef.current = 0;
  }, [activeProfileId]);

  useEffect(() => {
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'series', false).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) {
        setSeries([]);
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
          kind: 'series',
          categoryId: selectedCat === 'all' ? undefined : selectedCat,
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset: offsetRef.current,
        });
        if (reqId !== requestSeqRef.current) return;
        offsetRef.current += page.length;
        setHasMore(page.length >= PAGE_SIZE);
        setSeries((prev) => (reset ? page : [...prev, ...page]));
      } catch {
        if (reset && reqId === requestSeqRef.current) setSeries([]);
      } finally {
        if (reqId === requestSeqRef.current) {
          fetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [activeProfileId, selectedCat, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    loadPage(true);
  }, [activeProfileId, selectedCat, catalogVersion, unlockedCategoryIds]);

  useFocusEffect(
    useCallback(() => {
      if (!activeProfileId) {
        setContinueItems([]);
        return;
      }
      getContinueWatchingStreams({
        profileId: activeProfileId,
        kind: 'series',
        unlockedIds: unlockedCategoryIds,
        limit: 10,
      })
        .then(setContinueItems)
        .catch(() => setContinueItems([]));
    }, [activeProfileId, catalogVersion, unlockedCategoryIds])
  );

  useEffect(() => {
    const q = query.trim();
    if (!q || !activeProfileId) {
      searchSeqRef.current++;
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await searchStreamsFTS(q, {
          profileId: activeProfileId,
          unlockedIds: unlockedCategoryIds,
          limit: 80,
        });
        if (seq !== searchSeqRef.current) return;
        setSearchResults(rows.filter((r) => r.kind === 'series'));
      } catch {
        if (seq === searchSeqRef.current) setSearchResults([]);
      } finally {
        if (seq === searchSeqRef.current) setSearchLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, activeProfileId, unlockedCategoryIds]);

  const isSearching = query.trim().length > 0;
  const displayedSeries = isSearching ? searchResults : series;

  const openDetail = useCallback(
    (item: StreamItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      router.push({ pathname: '/detail', params: { streamId: item.id, kind: 'series' } });
    },
    [router]
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 16 }}>
          <Text style={styles.largeTitle}>Diziler</Text>
          <PrismPressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              router.push('/settings');
            }}
            accessibilityLabel="Ayarlar"
          >
            <LiquidGlassSurface
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
              }}
              interactive
            >
              <PrismIcon name="gearshape" size={16} color="#FFFFFF" />
            </LiquidGlassSurface>
          </PrismPressable>
        </View>

        {/* Native #1C1C1E Search Bar */}
        <View style={styles.searchWrap}>
          <PrismIcon name="magnifyingglass" size={16} color={PRISM_COLORS.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Dizi veya tür ara..."
            placeholderTextColor={PRISM_COLORS.textSecondary}
            style={styles.searchInput}
            returnKeyType="search"
            clearButtonMode="never"
          />
          {query.length > 0 ? (
            <PrismPressable onPress={() => setQuery('')} accessibilityLabel="Aramayı temizle">
              <PrismIcon name="xmark" size={14} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
          ) : null}
        </View>

        {/* Horizontal Liquid Glass Category Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <PrismPressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelectedCat('all');
            }}
          >
            <LiquidGlassSurface
              style={[styles.chip, selectedCat === 'all' && styles.chipActive]}
              tintColor={
                selectedCat === 'all' ? 'rgba(255, 255, 255, 0.18)' : 'rgba(28, 28, 30, 0.55)'
              }
            >
              <Text style={[styles.chipLabel, selectedCat === 'all' && styles.chipLabelActive]}>
                Tümü
              </Text>
            </LiquidGlassSurface>
          </PrismPressable>

          {cats.map((cat) => {
            const active = selectedCat === cat.id;
            const locked = cat.isLocked && !unlockedCategoryIds[cat.id];
            return (
              <PrismPressable
                key={cat.id}
                onPress={async () => {
                  Haptics.selectionAsync().catch(() => {});
                  if (locked) {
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
                  setSelectedCat(cat.id);
                }}
              >
                <LiquidGlassSurface
                  style={[styles.chip, active && styles.chipActive]}
                  tintColor={active ? 'rgba(255, 255, 255, 0.18)' : 'rgba(28, 28, 30, 0.55)'}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    {locked ? <PrismIcon name="lock.fill" size={11} color="#D4AF7A" /> : null}
                    <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                      {cat.name}
                    </Text>
                  </View>
                </LiquidGlassSurface>
              </PrismPressable>
            );
          })}
        </ScrollView>
      </View>

      {(isSearching ? searchLoading : loading) && displayedSeries.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" size="small" />
        </View>
      ) : displayedSeries.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Dizi bulunamadı</Text>
          <Text style={styles.emptySub}>
            Arama terimini değiştirin veya farklı bir kategori seçin.
          </Text>
        </View>
      ) : (
        <FlashList
          key={`series-cols-${numCols}`}
          data={displayedSeries}
          numColumns={numCols}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.gridContent, isTablet && { paddingBottom: 32 }]}
          ListHeaderComponent={
            !isSearching && continueItems.length > 0 ? (
              <View style={{ marginBottom: 18, gap: 10 }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: '#FFFFFF' }}>
                  İzlemeye Devam Et
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 10 }}
                >
                  {continueItems.map((cw) => {
                    const pct =
                      cw.durationSec > 0
                        ? Math.max(0.06, Math.min(1, cw.positionSec / cw.durationSec))
                        : 0.4;
                    return (
                      <PrismPressable
                        key={cw.id}
                        style={{ width: 148, gap: 5 }}
                        onPress={() => openDetail(cw)}
                      >
                        <View
                          style={{
                            width: 148,
                            height: 88,
                            borderRadius: 10,
                            overflow: 'hidden',
                            backgroundColor: PRISM_COLORS.bentoElevated,
                          }}
                        >
                          {cw.backdropUrl || cw.logoUrl ? (
                            <Image
                              source={{ uri: cw.backdropUrl || cw.logoUrl }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                            />
                          ) : null}
                          <View
                            style={{
                              position: 'absolute',
                              left: 0,
                              right: 0,
                              bottom: 0,
                              height: 3,
                              backgroundColor: 'rgba(255,255,255,0.2)',
                            }}
                          >
                            <View
                              style={{
                                width: `${Math.round(pct * 100)}%`,
                                height: '100%',
                                backgroundColor: '#D4AF7A',
                              }}
                            />
                          </View>
                        </View>
                        <Text style={styles.posterTitle} numberOfLines={1}>
                          {cw.name}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null
          }
          onEndReached={() => {
            if (!isSearching) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
          renderItem={({ item, index }) => {
            const col = index % numCols;
            return (
              <View
                style={[
                  styles.gridCell,
                  isTablet
                    ? { paddingHorizontal: 5 }
                    : [
                        col === 0 && { paddingRight: 5 },
                        col === 1 && { paddingHorizontal: 3 },
                        col === 2 && { paddingLeft: 5 },
                      ],
                ]}
              >
                <PrismPressable style={styles.posterCard} onPress={() => openDetail(item)}>
                  <View style={styles.posterFrame}>
                    {item.logoUrl || item.backdropUrl ? (
                      <Image
                        source={{ uri: item.logoUrl || item.backdropUrl }}
                        style={styles.posterImg}
                        contentFit="cover"
                      />
                    ) : null}
                  </View>
                  <Text style={styles.posterTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                </PrismPressable>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  header: {
    gap: 12,
    paddingBottom: 12,
  },
  largeTitle: {
    paddingHorizontal: 16,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  searchWrap: {
    marginHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    padding: 0,
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  chipActive: {
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  chipLabelActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 150,
  },
  gridCell: {
    flex: 1,
    marginBottom: 16,
  },
  posterCard: {
    gap: 5,
  },
  posterFrame: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  posterTitle: {
    fontSize: 12,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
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
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
});
