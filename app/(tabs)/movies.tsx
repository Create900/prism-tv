import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getContinueWatchingStreams, getStreamsPage } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';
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
    setNowPlaying,
    toggleFavorite,
  } = usePrismStore();

  const [movies, setMovies] = useState<StreamItem[]>([]);
  const [resumeList, setResumeList] = useState<
    Array<StreamItem & { positionSec: number; durationSec: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const [hasMore, setHasMore] = useState(true);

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
    [activeProfileId, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    loadPage(true);
  }, [activeProfileId, catalogVersion, unlockedCategoryIds]);

  const heroMovie = useMemo(() => {
    return movies.find((m) => m.backdropUrl || m.logoUrl) ?? movies[0] ?? null;
  }, [movies]);

  const isHeroFav = heroMovie ? favorites.includes(heroMovie.id) : false;

  const newReleases = useMemo(() => {
    if (!heroMovie) return movies;
    return movies.filter((m) => m.id !== heroMovie.id).slice(0, 18);
  }, [movies, heroMovie]);

  const moreMovies = useMemo(() => {
    return movies.slice(19);
  }, [movies]);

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
        <Text style={styles.emptyTitle}>Film arşivi boş</Text>
        <Text style={styles.emptySub}>
          Ayarlar sekmesinden IPTV listenizi senkronize edebilirsiniz.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.scrollContent, isTablet && { paddingBottom: 32 }]}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={200}
      onScroll={(e) => {
        const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
        if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 450) {
          loadPage(false);
        }
      }}
    >
      {/* Edge-to-Edge Hero Banner fading into #000000 OLED Black */}
      {heroMovie ? (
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
              <Text style={styles.heroMeta} numberOfLines={1}>
                {[heroMovie.genre || 'Sinema', heroMovie.year || '2026', '4K Dolby Vision']
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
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
      ) : null}

      {/* İzlemeye Devam Et (16:9 Horizontal Shelf) */}
      {resumeList.length > 0 ? (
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
      {newReleases.length > 0 ? (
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

      {/* Tüm Filmler (3-Column 2:3 Grid) */}
      {moreMovies.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Katalog</Text>
          </View>
          <View style={styles.gridWrap}>
            {moreMovies.map((item) => (
              <PrismPressable
                key={item.id}
                style={[
                  styles.gridCard,
                  isTablet && { width: tabletGridCols === 6 ? '15.6%' : '18.8%' },
                ]}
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
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  scrollContent: {
    paddingBottom: 150,
    gap: 28,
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
