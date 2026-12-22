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
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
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
  const activeCatName = selectedCat === 'favs' ? 'Favoriler' : selectedCatObj?.name ?? 'Tüm Filmler';

  const headerSection = (
    <View style={styles.headerRoot}>
      {/* Full-Bleed Cinema Hero (~42% height melting into OLED black) */}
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
          colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.85)', '#000000']}
          locations={[0, 0.35, 0.78, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Floating Top Controls */}
        <View style={[styles.floatingTopBar, { paddingTop: insets.top + 10 }]}>
          <PrismPressable style={styles.catFloatingPill} onPress={() => setDrawerOpen(true)}>
            <Ionicons name="film-outline" size={15} color={PRISM_COLORS.titanium} />
            <Text style={styles.catFloatingText}>{activeCatName}</Text>
            <Ionicons name="chevron-down" size={14} color={PRISM_COLORS.textSecondary} />
          </PrismPressable>

          <PrismPressable style={styles.settingsOrb} onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </PrismPressable>
        </View>

        {/* Hero Info & Floating Action Bar */}
        {featuredMovie ? (
          <View style={styles.heroContent}>
            <View style={styles.heroBadges}>
              <View style={styles.titaniumTag}>
                <Text style={styles.titaniumTagText}>ÖNE ÇIKAN FİLM</Text>
              </View>
              {featuredMovie.rating ? (
                <View style={styles.metaTag}>
                  <Ionicons name="star" size={11} color={PRISM_COLORS.titanium} />
                  <Text style={styles.metaTagText}>{featuredMovie.rating}</Text>
                </View>
              ) : null}
              {featuredMovie.year ? (
                <View style={styles.metaTag}>
                  <Text style={styles.metaTagText}>{featuredMovie.year}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.heroTitle} numberOfLines={2}>
              {featuredMovie.name}
            </Text>
            {featuredMovie.genre ? (
              <Text style={styles.heroGenre} numberOfLines={1}>
                {featuredMovie.genre} {featuredMovie.durationLabel ? `· ${featuredMovie.durationLabel}` : ''}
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
                <Ionicons name="play" size={17} color="#000000" />
                <Text style={styles.playHeroText}>Şimdi İzle</Text>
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

      {/* 16:9 Sinemaskop "İzlemeye Devam Et" */}
      {resumeList.length > 0 ? (
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionKicker}>İZLEMEYE DEVAM ET</Text>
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
                    colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.88)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.cinemaPlayIcon}>
                    <Ionicons name="play" size={14} color="#000000" />
                  </View>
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
        <Text style={styles.sectionKicker}>SİNEMA ARŞİVİ</Text>
        <Text style={styles.galleryCount}>{movies.length} film</Text>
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
            <Ionicons name="lock-closed" size={30} color={PRISM_COLORS.titanium} />
            <Text style={styles.lockedTitle}>{selectedCatObj.name} Kilitli</Text>
            <PrismPressable style={styles.playHeroBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
              <Text style={styles.playHeroText}>Face ID ile Aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flex}>
          {headerSection}
          <ActivityIndicator color={PRISM_COLORS.titanium} size="large" style={{ marginTop: 32 }} />
        </View>
      ) : (
        <FlashList
          data={movies}
          numColumns={2}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={headerSection}
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.posterCard}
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
                {item.rating ? (
                  <View style={styles.ratingBadge}>
                    <Ionicons name="star" size={10} color={PRISM_COLORS.titanium} />
                    <Text style={styles.ratingText}>{item.rating}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.posterBody}>
                <Text style={styles.posterTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.posterMeta} numberOfLines={1}>
                  {item.year || 'HD'} · {item.genre || 'Sinema'}
                </Text>
              </View>
            </PrismPressable>
          )}
          contentContainerStyle={{
            paddingBottom: (nowPlaying ? 170 : 108) + insets.bottom,
          }}
          onEndReached={() => {
            if (!loadingMore && hasMore) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        title="Film Kategorileri"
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
    height: 360,
    justifyContent: 'space-between',
  },
  floatingTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  catFloatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(13, 14, 18, 0.85)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
  },
  catFloatingText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  settingsOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(13, 14, 18, 0.85)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  heroBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titaniumTag: {
    backgroundColor: PRISM_COLORS.titanium,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  titaniumTagText: {
    color: '#000000',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(13, 14, 18, 0.82)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  metaTagText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  heroGenre: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  floatingActionBar: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  playHeroBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 15,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  playHeroText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '800',
  },
  detailHeroBtn: {
    flex: 1,
    height: 46,
    borderRadius: 15,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  detailHeroText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionBlock: {
    marginTop: 14,
    gap: 10,
  },
  sectionKicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    paddingHorizontal: 14,
  },
  cinemaScroll: {
    paddingHorizontal: 14,
    gap: 12,
  },
  cinemaCard: {
    width: 240,
    height: 135,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    justifyContent: 'flex-end',
  },
  cinemaStill: {
    ...StyleSheet.absoluteFillObject,
  },
  cinemaPlayIcon: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: PRISM_COLORS.titanium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cinemaMeta: {
    padding: 12,
    gap: 6,
  },
  cinemaTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  cinemaTrack: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  cinemaFill: {
    height: '100%',
    backgroundColor: PRISM_COLORS.titanium,
  },
  galleryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingRight: 14,
  },
  galleryCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  posterCard: {
    ...BENTO_CARD_STYLE,
    flex: 1,
    margin: 6,
    overflow: 'hidden',
  },
  posterMedia: {
    height: 210,
    backgroundColor: PRISM_COLORS.bentoElevated,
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
  ratingBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  ratingText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  posterBody: {
    padding: 10,
    gap: 3,
  },
  posterTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  posterMeta: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
  },
  lockedBox: {
    ...BENTO_CARD_STYLE,
    margin: 18,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  lockedTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
});
