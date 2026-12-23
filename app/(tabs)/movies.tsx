import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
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
  getContinueWatchingStreams,
  getStreamsPage,
} from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, StreamItem } from '@/types/iptv';
import { useTabletLayout } from '@/utils/responsive';

const PAGE_SIZE = 90;

export default function MoviesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet, isLandscape } = useTabletLayout();
  const tabletGridCols = isLandscape ? 6 : 5;
  const {
    activeProfileId,
    catalogVersion,
    favorites,
    unlockedCategoryIds,
    unlockCategory,
    setNowPlaying,
    toggleFavorite,
  } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [movies, setMovies] = useState<StreamItem[]>([]);
  const [resumeList, setResumeList] = useState<
    Array<StreamItem & { positionSec: number; durationSec: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const [hasMore, setHasMore] = useState(true);

  useEffect(() => {
    setSelectedCat('all');
    setOnlyFavorites(false);
  }, [activeProfileId]);

  useEffect(() => {
    if (!activeProfileId) {
      setCats([]);
      return;
    }
    getCategoriesByKind(activeProfileId, 'movie', false).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

  useFocusEffect(
    useCallback(() => {
      if (!activeProfileId) return;
      getContinueWatchingStreams({
        profileId: activeProfileId,
        kind: 'movie',
        unlockedIds: unlockedCategoryIds,
        limit: 12,
      })
        .then(setResumeList)
        .catch(() => {});
    }, [activeProfileId, catalogVersion, unlockedCategoryIds])
  );

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) {
        setMovies([]);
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
          kind: 'movie',
          categoryId: selectedCat === 'all' ? undefined : selectedCat,
          onlyFavorites,
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset: offsetRef.current,
        });
        if (reqId !== requestSeqRef.current) return;
        offsetRef.current += page.length;
        setHasMore(page.length >= PAGE_SIZE);
        setMovies((prev) => (reset ? page : [...prev, ...page]));
      } catch {
        if (reset && reqId === requestSeqRef.current) setMovies([]);
      } finally {
        if (reqId === requestSeqRef.current) {
          fetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [activeProfileId, selectedCat, onlyFavorites, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    loadPage(true);
  }, [activeProfileId, selectedCat, onlyFavorites, catalogVersion, unlockedCategoryIds]);

  const handleSelectMovieCategory = useCallback(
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
      setOnlyFavorites(false);
      setSelectedCat(cat.id);
    },
    [unlockedCategoryIds, unlockCategory]
  );

  const heroMovie = useMemo(() => {
    return movies.find((m) => m.backdropUrl || m.logoUrl) ?? movies[0] ?? null;
  }, [movies]);

  const isHeroFav = heroMovie ? favorites.includes(heroMovie.id) : false;

  const isFiltered = selectedCat !== 'all' || onlyFavorites;
  const newReleases = useMemo(() => {
    if (isFiltered) return [];
    if (!heroMovie) return movies;
    return movies.filter((m) => m.id !== heroMovie.id).slice(0, 18);
  }, [movies, heroMovie, isFiltered]);

  const catalogMovies = useMemo(() => {
    if (isFiltered) return movies;
    return movies.slice(19);
  }, [movies, isFiltered]);

  const filterBadgeLabel = useMemo(() => {
    if (onlyFavorites) return 'Favoriler';
    if (selectedCat === 'all') return 'Kategoriler';
    return cats.find((c) => c.id === selectedCat)?.name ?? 'Kategoriler';
  }, [onlyFavorites, selectedCat, cats]);

  const numCols = isTablet ? tabletGridCols : 3;

  const openDetail = useCallback(
    (item: StreamItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      router.push({ pathname: '/detail', params: { streamId: item.id, kind: 'movie' } });
    },
    [router]
  );

  const playMovie = useCallback(
    (item: StreamItem, seekSec = 0) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setNowPlaying(item, { seekSec, playlist: movies });
      router.push('/player');
    },
    [movies, setNowPlaying, router]
  );

  if (loading && movies.length === 0) {
    return (
      <View style={[styles.screen, styles.centerBox]}>
        <ActivityIndicator color="#FFFFFF" size="small" />
      </View>
    );
  }

  if (movies.length === 0) {
    return (
      <View style={[styles.screen, styles.centerBox, { paddingTop: insets.top }]}>
        <PrismPressable
          style={{
            position: 'absolute',
            top: Math.max(insets.top + 8, 24),
            right: 16,
            zIndex: 20,
          }}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            router.push('/settings');
          }}
          accessibilityLabel="Ayarlar"
        >
          <LiquidGlassSurface style={styles.settingsFloatingBtn} interactive>
            <PrismIcon name="gearshape" size={16} color="#FFFFFF" />
          </LiquidGlassSurface>
        </PrismPressable>
        <Text style={styles.emptyTitle}>
          {isFiltered ? 'Bu filtrede film bulunamadı' : 'Film arşivi boş'}
        </Text>
        <Text style={styles.emptySub}>
          {isFiltered
            ? 'Tüm filmlere dönebilir veya başka bir kategori seçebilirsiniz.'
            : 'Ayarlar sekmesinden IPTV listenizi senkronize edebilirsiniz.'}
        </Text>
        {isFiltered ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <PrismPressable
              style={styles.playPill}
              onPress={() => {
                setSelectedCat('all');
                setOnlyFavorites(false);
              }}
            >
              <Text style={styles.playPillText}>Tüm Filmleri Göster</Text>
            </PrismPressable>
            <PrismPressable
              style={styles.filterBtn}
              onPress={() => setCatSheetOpen(true)}
            >
              <Text style={styles.filterBtnText}>Kategori Seç</Text>
            </PrismPressable>
          </View>
        ) : null}

        <BentoBottomSheet
          visible={catSheetOpen}
          title="Film Kategorileri"
          categories={cats}
          selectedId={selectedCat === 'all' ? null : selectedCat}
          favoritesOnly={onlyFavorites}
          favoritesCount={favorites.length}
          unlockedIds={unlockedCategoryIds}
          onSelectAll={() => {
            setOnlyFavorites(false);
            setSelectedCat('all');
          }}
          onSelectFavorites={() => {
            setSelectedCat('all');
            setOnlyFavorites(true);
          }}
          onSelectCategory={handleSelectMovieCategory}
          onClose={() => setCatSheetOpen(false)}
        />
      </View>
    );
  }

  const renderHeader = () => (
    <View style={{ gap: 28, paddingBottom: 14 }}>
      {/* Edge-to-Edge Hero Banner fading into #000000 OLED Black */}
      {!isFiltered && heroMovie ? (
        <View style={[styles.heroWrap, isTablet && { height: isLandscape ? 480 : 460 }]}>
          {heroMovie.backdropUrl || heroMovie.logoUrl ? (
            <Image
              source={{ uri: heroMovie.backdropUrl || heroMovie.logoUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: '#161618' }]} />
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.55)', '#000000']}
            locations={[0, 0.58, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.heroOverlay, { paddingTop: insets.top + 16 }]}>
            <View style={styles.heroTextBlock}>
              <Text style={styles.heroTitle} numberOfLines={2}>
                {heroMovie.name}
              </Text>
              {heroMovie.genre || heroMovie.year || heroMovie.rating ? (
                <Text style={styles.heroMeta} numberOfLines={1}>
                  {[
                    heroMovie.genre,
                    heroMovie.year,
                    heroMovie.rating ? `${heroMovie.rating} IMDb` : null,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              ) : null}
            </View>

            <View style={styles.heroActions}>
              <PrismPressable
                style={styles.playPill}
                onPress={() => playMovie(heroMovie)}
                accessibilityLabel={`${heroMovie.name} oynat`}
              >
                <PrismIcon name="play.fill" size={16} color="#000000" />
                <Text style={styles.playPillText}>Oynat</Text>
              </PrismPressable>

              <PrismPressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  toggleFavorite(heroMovie.id);
                }}
                accessibilityLabel={isHeroFav ? 'Listeden çıkar' : 'Listeye ekle'}
              >
                <LiquidGlassSurface style={styles.plusGlassBtn} interactive>
                  <PrismIcon
                    name={isHeroFav ? 'checkmark' : 'plus'}
                    size={20}
                    color="#FFFFFF"
                    weight="semibold"
                  />
                </LiquidGlassSurface>
              </PrismPressable>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ paddingTop: Math.max(insets.top + 52, 68) }} />
      )}

      {/* İzlemeye Devam Et (16:9 Horizontal Shelf) */}
      {!isFiltered && resumeList.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>İzlemeye Devam Et</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelfRow}
          >
            {resumeList.map((item) => {
              const pct =
                item.durationSec > 0
                  ? Math.max(0.08, Math.min(0.95, item.positionSec / item.durationSec))
                  : 0.4;
              const remMin = Math.max(
                1,
                Math.round(Math.max(0, item.durationSec - item.positionSec) / 60)
              );
              return (
                <PrismPressable
                  key={item.id}
                  style={styles.continueCard}
                  onPress={() => playMovie(item, item.positionSec)}
                >
                  <View style={styles.continueThumbWrap}>
                    {item.backdropUrl || item.logoUrl ? (
                      <Image
                        source={{ uri: item.backdropUrl || item.logoUrl }}
                        style={styles.continueThumb}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={styles.continueThumb} />
                    )}
                    <View style={styles.continueTrack}>
                      <View style={[styles.continueFill, { width: `${Math.round(pct * 100)}%` }]} />
                    </View>
                  </View>
                  <Text style={styles.continueTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.continueSub}>{remMin} dk kaldı</Text>
                </PrismPressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Yeni Eklenenler (2:3 Vertical Poster Shelf) */}
      {!isFiltered && newReleases.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Yeni Eklenenler</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelfRow}
          >
            {newReleases.map((item) => (
              <PrismPressable
                key={item.id}
                style={[styles.posterCard, isTablet && { width: 140 }]}
                onPress={() => openDetail(item)}
              >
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
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Katalog</Text>
        <PrismPressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setCatSheetOpen(true);
          }}
          accessibilityLabel="Film Kategorileri"
        >
          <LiquidGlassSurface style={styles.filterBtn} interactive>
            <Text style={styles.filterBtnText} numberOfLines={1}>
              {filterBadgeLabel}
            </Text>
            <PrismIcon name="chevron.down" size={12} color="#FFFFFF" />
          </LiquidGlassSurface>
        </PrismPressable>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <PrismPressable
        style={{
          position: 'absolute',
          top: Math.max(insets.top + 8, 24),
          right: 16,
          zIndex: 20,
        }}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          router.push('/settings');
        }}
        accessibilityLabel="Ayarlar"
      >
        <LiquidGlassSurface style={styles.settingsFloatingBtn} interactive>
          <PrismIcon name="gearshape" size={16} color="#FFFFFF" />
        </LiquidGlassSurface>
      </PrismPressable>
      <FlashList
        key={`movies-cols-${numCols}`}
        data={catalogMovies}
        numColumns={numCols}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader()}
        contentContainerStyle={[
          styles.flashContent,
          isTablet && { paddingBottom: 32 },
        ]}
        onEndReached={() => loadPage(false)}
        onEndReachedThreshold={0.4}
        renderItem={({ item, index }) => {
          const col = index % numCols;
          return (
            <View
              style={[
                styles.flashCell,
                isTablet
                  ? { paddingHorizontal: 5 }
                  : [
                      { paddingHorizontal: 3 },
                      col === 0 && { paddingLeft: 16, paddingRight: 4 },
                      col === numCols - 1 && { paddingLeft: 4, paddingRight: 16 },
                    ],
              ]}
            >
              <PrismPressable style={styles.flashCard} onPress={() => openDetail(item)}>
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

      <BentoBottomSheet
        visible={catSheetOpen}
        title="Film Kategorileri"
        categories={cats}
        selectedId={selectedCat === 'all' ? null : selectedCat}
        favoritesOnly={onlyFavorites}
        favoritesCount={favorites.length}
        unlockedIds={unlockedCategoryIds}
        onSelectAll={() => {
          setOnlyFavorites(false);
          setSelectedCat('all');
        }}
        onSelectFavorites={() => {
          setSelectedCat('all');
          setOnlyFavorites(true);
        }}
        onSelectCategory={handleSelectMovieCategory}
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
  settingsFloatingBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 150,
    gap: 28,
  },
  flashContent: {
    paddingBottom: 150,
  },
  flashCell: {
    flex: 1,
    marginBottom: 14,
  },
  flashCard: {
    gap: 5,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    maxWidth: 155,
  },
  filterBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  heroWrap: {
    height: 440,
    width: '100%',
    justifyContent: 'flex-end',
  },
  heroOverlay: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 14,
  },
  heroTextBlock: {
    gap: 4,
  },
  heroTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  heroMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 9999,
  },
  playPillText: {
    color: '#000000',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  plusGlassBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: '#FFFFFF',
  },
  shelfRow: {
    paddingHorizontal: 16,
    gap: 12,
  },
  continueCard: {
    width: 240,
    gap: 6,
  },
  continueThumbWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
  },
  continueThumb: {
    width: '100%',
    height: '100%',
  },
  continueTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(44, 44, 46, 0.7)',
  },
  continueFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  continueTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  continueSub: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  posterCard: {
    width: 112,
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
  gridWrap: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gridCard: {
    width: '31%',
    gap: 5,
    marginBottom: 8,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 6,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
});
