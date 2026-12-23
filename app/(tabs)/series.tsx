import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getStreamsPage } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, StreamItem } from '@/types/iptv';
import { useTabletLayout } from '@/utils/responsive';

const PAGE_SIZE = 90;

export default function SeriesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet, isLandscape } = useTabletLayout();
  const numCols = isTablet ? (isLandscape ? 6 : 5) : 3;
  const { activeProfileId, catalogVersion, unlockedCategoryIds } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [query, setQuery] = useState('');
  const [series, setSeries] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);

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

  const filteredSeries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return series;
    return series.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.genre && s.genre.toLowerCase().includes(q))
    );
  }, [series, query]);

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
        <Text style={styles.largeTitle}>Diziler</Text>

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
            return (
              <PrismPressable
                key={cat.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedCat(cat.id);
                }}
              >
                <LiquidGlassSurface
                  style={[styles.chip, active && styles.chipActive]}
                  tintColor={active ? 'rgba(255, 255, 255, 0.18)' : 'rgba(28, 28, 30, 0.55)'}
                >
                  <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                    {cat.name}
                  </Text>
                </LiquidGlassSurface>
              </PrismPressable>
            );
          })}
        </ScrollView>
      </View>

      {loading && filteredSeries.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" size="small" />
        </View>
      ) : filteredSeries.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Dizi bulunamadı</Text>
          <Text style={styles.emptySub}>
            Arama terimini değiştirin veya farklı bir kategori seçin.
          </Text>
        </View>
      ) : (
        <FlashList
          key={`series-cols-${numCols}`}
          data={filteredSeries}
          numColumns={numCols}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.gridContent, isTablet && { paddingBottom: 32 }]}
          onEndReached={() => {
            if (!query.trim()) loadPage(false);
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
