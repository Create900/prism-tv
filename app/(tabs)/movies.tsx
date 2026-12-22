import React, { useCallback, useEffect, useRef, useState } from 'react';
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

export default function MoviesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { activeProfileId, catalogVersion, nowPlaying, favorites, unlockedCategoryIds, unlockCategory, setNowPlaying } =
    usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [movies, setMovies] = useState<StreamItem[]>([]);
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
          kind: 'movie',
          categoryId: selectedCat === 'favs' ? undefined : selectedCat,
          onlyFavorites: selectedCat === 'favs',
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset,
        });
        if (seq !== requestSeqRef.current) return;
        offsetRef.current = offset + page.length;
        setHasMore(page.length === PAGE_SIZE);
        setMovies((prev) => (reset ? page : [...prev, ...page]));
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
      setMovies([]);
      setLoading(false);
      return;
    }
    loadPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileId, selectedCat, catalogVersion, isLocked]);

  const featuredMovie = movies[0] ?? null;
  const activeCatName = selectedCat === 'favs' ? 'Favoriler' : selectedCatObj?.name ?? 'Tüm filmler';

  const heroMetaParts = [
    featuredMovie?.year,
    featuredMovie?.genre,
    featuredMovie?.durationLabel,
    featuredMovie?.rating ? `★ ${featuredMovie.rating}` : null,
  ].filter(Boolean);

  const headerSection = (
    <View style={styles.headerRoot}>
      <View style={styles.heroBanner}>
        {featuredMovie?.backdropUrl || featuredMovie?.logoUrl ? (
          <Image
            source={{ uri: featuredMovie.backdropUrl || featuredMovie.logoUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: PRISM_COLORS.bentoBase }]} />
        )}
        <LinearGradient
          colors={['rgba(0,0,0,0.48)', 'rgba(0,0,0,0.12)', 'rgba(0,0,0,0.82)', '#000000']}
          locations={[0, 0.35, 0.76, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.floatingTopBar, { paddingTop: insets.top + 12 }]}>
          <PrismPressable style={styles.catFloatingPill} onPress={() => setDrawerOpen(true)}>
            <Text style={styles.catFloatingText}>{activeCatName}</Text>
            <Ionicons name="chevron-down" size={14} color={PRISM_COLORS.textSecondary} />
          </PrismPressable>

          <PrismPressable style={styles.settingsOrb} onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </PrismPressable>
        </View>

        {featuredMovie ? (
          <View style={styles.heroContent}>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {featuredMovie.name}
            </Text>
            {heroMetaParts.length > 0 ? (
              <Text style={styles.heroMetaLine} numberOfLines={1}>
                {heroMetaParts.join(' · ')}
              </Text>
            ) : null}

            <View style={styles.floatingActionBar}>
              <PrismPressable
                style={styles.playHeroBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setNowPlaying(featuredMovie);
                  router.push('/player');
                }}
              >
                <Ionicons name="play" size={16} color="#000000" />
                <Text style={styles.playHeroText}>İzle</Text>
              </PrismPressable>

              <PrismPressable
                style={styles.detailHeroBtn}
                onPress={() => router.push({ pathname: '/detail', params: { id: featuredMovie.id } })}
              >
                <Ionicons name="information-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.detailHeroText}>Detay</Text>
              </PrismPressable>
            </View>
          </View>
        ) : null}
      </View>

      {resumeList.length > 0 ? (
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>İzlemeye devam et</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cinemaScroll}
          >
            {resumeList.map((item) => {
              const pct = item.durationSec > 0 ? Math.min(1, item.positionSec / item.durationSec) : 0.35;
              return (
                <PrismPressable
                  key={item.id}
                  style={styles.cinemaCard}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setNowPlaying(item, { seekSec: item.positionSec });
                    router.push('/player');
                  }}
                >
                  <Image
                    source={{ uri: item.backdropUrl || item.logoUrl }}
                    style={styles.cinemaStill}
                    contentFit="cover"
                  />
                  <LinearGradient
                    colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.cinemaMeta}>
                    <Text style={styles.cinemaTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View style={styles.cinemaTrack}>
                      <View style={[styles.cinemaFill, { width: `${Math.round(pct * 100)}%` }]} />
                    </View>
                  </View>
                </PrismPressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.galleryHeader}>
        <Text style={styles.sectionTitle}>Filmler</Text>
        <Text style={styles.galleryCount}>{movies.length}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <SpatialBackdrop />

      {isLocked && selectedCatObj ? (
        <View style={styles.flex}>
          {headerSection}
          <View style={styles.lockedBox}>
            <Ionicons name="lock-closed-outline" size={28} color={PRISM_COLORS.textSecondary} />
            <Text style={styles.lockedTitle}>{selectedCatObj.name} kilitli</Text>
            <PrismPressable style={styles.playHeroBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
              <Text style={styles.playHeroText}>Face ID ile aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flex}>
          {headerSection}
          <ActivityIndicator color="#FFFFFF" size="large" style={{ marginTop: 32 }} />
        </View>
      ) : (
        <FlashList
          data={movies}
          numColumns={2}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={headerSection}
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.posterItem}
              onPress={() => router.push({ pathname: '/detail', params: { id: item.id } })}
            >
              <View style={styles.posterMedia}>
                {item.backdropUrl || item.logoUrl ? (
                  <Image
                    source={{ uri: item.backdropUrl || item.logoUrl }}
                    style={styles.posterImg}
                    contentFit="cover"
                  />
                ) : (
                  <View style={styles.posterEmpty}>
                    <Ionicons name="film-outline" size={28} color={PRISM_COLORS.textMuted} />
                  </View>
                )}
              </View>
              <View style={styles.posterBody}>
                <Text style={styles.posterTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.posterMeta} numberOfLines={1}>
                  {[item.year, item.genre].filter(Boolean).join(' · ') || 'Film'}
                </Text>
              </View>
            </PrismPressable>
          )}
          contentContainerStyle={{
            paddingBottom: (nowPlaying ? 168 : 104) + insets.bottom,
          }}
          onEndReached={() => {
            if (!loadingMore && hasMore) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        title="Film kategorileri"
        categories={cats}
        selectedId={selectedCat === 'all' ? null : selectedCat}
        favoritesOnly={selectedCat === 'favs'}
        favoritesCount={favorites.length}
        unlockedIds={unlockedCategoryIds}
        onSelectAll={() => setSelectedCat('all')}
        onSelectFavorites={() => setSelectedCat('favs')}
        onSelectCategory={(cat) => setSelectedCat(cat.id)}
        onClose={() => setDrawerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  flex: { flex: 1 },
  headerRoot: { marginBottom: 8 },
  heroBanner: {
    height: 376,
    justifyContent: 'space-between',
  },
  floatingTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  catFloatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(28, 28, 30, 0.72)',
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 36,
  },
  catFloatingText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  settingsOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(28, 28, 30, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 8,
  },
  heroTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  heroMetaLine: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  floatingActionBar: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  playHeroBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  playHeroText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '600',
  },
  detailHeroBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  detailHeroText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '500',
  },
  sectionBlock: {
    marginTop: 20,
    gap: 12,
  },
  sectionTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    paddingHorizontal: 16,
  },
  cinemaScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  cinemaCard: {
    width: 240,
    height: 135,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
    justifyContent: 'flex-end',
  },
  cinemaStill: {
    ...StyleSheet.absoluteFillObject,
  },
  cinemaMeta: {
    padding: 12,
    gap: 6,
  },
  cinemaTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  cinemaTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  cinemaFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  galleryHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 4,
    paddingRight: 16,
  },
  galleryCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  posterItem: {
    flex: 1,
    marginHorizontal: 8,
    marginBottom: 16,
  },
  posterMedia: {
    aspectRatio: 2 / 3,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  posterEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterBody: {
    paddingTop: 8,
    gap: 2,
  },
  posterTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  posterMeta: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  lockedBox: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 16,
    margin: 16,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  lockedTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
});
