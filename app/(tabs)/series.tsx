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
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismPressable } from '@/components/PrismPressable';
import { PrismSpectrumBar } from '@/components/PrismSpectrumBar';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getContinueWatchingStreams, getStreamsPage } from '@/db/database';
import { PRISM_CARD_STYLE, PRISM_COLORS, PRISM_CRYSTAL_FACET_BORDER } from '@/theme/prismTheme';
import { Category, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 90;

export default function SeriesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { activeProfileId, catalogVersion, nowPlaying, unlockedCategoryIds, unlockCategory } =
    usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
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

  const featuredSeries = series[0] || null;
  const dockPaddingBottom = (nowPlaying ? 168 : 108) + insets.bottom;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <SpatialBackdrop />
      <View style={styles.header}>
        <Text style={styles.title}>Diziler</Text>
        <PrismPressable onPress={() => router.push('/settings')} accessibilityLabel="Ayarlar">
          <LiquidGlassSurface style={styles.iconPill} interactive>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </LiquidGlassSurface>
        </PrismPressable>
      </View>

      <View style={{ height: 46 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
          <PrismPressable
            style={[styles.pill, { flexDirection: 'row', alignItems: 'center', gap: 5 }, selectedCat === 'favs' && styles.pillActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelectedCat('favs');
            }}
          >
            <Ionicons
              name="star"
              size={12}
              color={selectedCat === 'favs' ? '#000000' : PRISM_COLORS.goldStar}
            />
            <Text style={[styles.pillText, selectedCat === 'favs' && styles.pillTextActive]}>Favoriler</Text>
          </PrismPressable>
          <PrismPressable
            style={[styles.pill, selectedCat === 'all' && styles.pillActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelectedCat('all');
            }}
          >
            <Text style={[styles.pillText, selectedCat === 'all' && styles.pillTextActive]}>Tümü</Text>
          </PrismPressable>
          {cats.map((c) => (
            <PrismPressable
              key={c.id}
              style={[styles.pill, selectedCat === c.id && styles.pillActive]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSelectedCat(c.id);
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {c.isLocked && !unlockedCategoryIds[c.id] ? (
                  <Ionicons
                    name="lock-closed"
                    size={11}
                    color={selectedCat === c.id ? '#000000' : PRISM_COLORS.goldStar}
                  />
                ) : null}
                <Text style={[styles.pillText, selectedCat === c.id && styles.pillTextActive]}>{c.name}</Text>
              </View>
            </PrismPressable>
          ))}
        </ScrollView>
      </View>

      {isLocked && selectedCatObj ? (
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed" size={38} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginTop: 12 }}>
            Bu kategori Face ID ile kilitli
          </Text>
          <PrismPressable
            onPress={() => handleUnlock(selectedCatObj.id)}
            style={styles.unlockBtn}
          >
            <Text style={{ color: '#000000', fontWeight: '700', fontSize: 14 }}>Kilidi Aç</Text>
          </PrismPressable>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : series.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="albums-outline" size={34} color={PRISM_COLORS.iconInactive} />
          <Text style={{ color: PRISM_COLORS.textSecondary, marginTop: 8 }}>Dizi bulunamadı.</Text>
        </View>
      ) : (
        <FlashList
          data={series}
          numColumns={3}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: dockPaddingBottom }}
          ListHeaderComponent={
            resumeList.length > 0 ? (
              <View style={{ marginBottom: 16, marginTop: 4 }}>
                <Text style={styles.sectionTitle}>İzlemeye Devam Et</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4, gap: 10 }}>
                  {resumeList.map((r) => {
                    const pct = r.durationSec > 0 ? Math.min(1, r.positionSec / r.durationSec) : 0;
                    return (
                      <PrismPressable
                        key={r.id}
                        style={styles.resumeCard}
                        onPress={() => router.push({ pathname: '/detail', params: { id: r.id } })}
                      >
                        <Image source={{ uri: r.backdropUrl || r.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                        <LinearGradient
                          colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.88)']}
                          style={styles.resumeScrim}
                        >
                          <Text style={styles.resumeTitle} numberOfLines={1}>{r.name}</Text>
                          <PrismSpectrumBar progress={pct} height={3} />
                        </LinearGradient>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : featuredSeries ? (
              <PrismPressable
                style={styles.spotlightHero}
                onPress={() => router.push({ pathname: '/detail', params: { id: featuredSeries.id } })}
              >
                <Image
                  source={{ uri: featuredSeries.backdropUrl || featuredSeries.logoUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
                <LinearGradient
                  colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)']}
                  locations={[0, 0.52, 1]}
                  style={styles.spotlightScrim}
                >
                  <View style={styles.spotlightMetaRow}>
                    <View style={styles.spotlightTag}>
                      <Text style={styles.spotlightTagText}>PRİZM VİTRİN</Text>
                    </View>
                    {featuredSeries.rating ? (
                      <View style={styles.spotlightRating}>
                        <Ionicons name="star" size={10} color={PRISM_COLORS.goldStar} />
                        <Text style={styles.ratingText}>{featuredSeries.rating}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.spotlightName} numberOfLines={1}>
                    {featuredSeries.name}
                  </Text>
                </LinearGradient>
              </PrismPressable>
            ) : null
          }
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.tile}
              onPress={() => router.push({ pathname: '/detail', params: { id: item.id } })}
            >
              <View style={styles.poster}>
                {item.logoUrl ? (
                  <Image source={{ uri: item.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                ) : (
                  <View style={styles.posterFallback}>
                    <Ionicons name="albums-outline" size={24} color={PRISM_COLORS.iconInactive} />
                  </View>
                )}
                {item.rating ? (
                  <View style={styles.rating}>
                    <Ionicons name="star" size={9} color={PRISM_COLORS.goldStar} />
                    <Text style={styles.ratingText}>{item.rating}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.tileTitle} numberOfLines={1}>{item.name}</Text>
            </PrismPressable>
          )}
          onEndReached={() => {
            if (hasMore && !loadingMore && !isFetchingRef.current) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color="#FFFFFF" style={{ padding: 16 }} /> : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  iconPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  filterRail: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  pill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.prismVoid,
    ...PRISM_CRYSTAL_FACET_BORDER,
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  pillText: { color: 'rgba(255,255,255,0.88)', fontSize: 12.5, fontWeight: '600' },
  pillTextActive: { color: '#000000', fontWeight: '700' },
  sectionTitle: { color: PRISM_COLORS.textPrimary, fontSize: 16, fontWeight: '700', marginLeft: 4, marginBottom: 8 },
  resumeCard: {
    width: 212,
    height: 118,
    borderRadius: 16,
    overflow: 'hidden',
    ...PRISM_CARD_STYLE,
  },
  resumeScrim: { flex: 1, justifyContent: 'flex-end', padding: 10, gap: 6 },
  resumeTitle: { color: PRISM_COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  spotlightHero: {
    height: 152,
    marginHorizontal: 4,
    marginTop: 4,
    marginBottom: 14,
    borderRadius: 18,
    overflow: 'hidden',
    ...PRISM_CARD_STYLE,
  },
  spotlightScrim: { flex: 1, justifyContent: 'flex-end', padding: 14, gap: 6 },
  spotlightMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spotlightTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  spotlightTagText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  spotlightRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  spotlightName: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  tile: { flex: 1, margin: 4, gap: 5 },
  poster: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.prismSurface,
    ...PRISM_CRYSTAL_FACET_BORDER,
  },
  posterFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rating: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.crystalBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ratingText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  tileTitle: { color: PRISM_COLORS.textPrimary, fontSize: 11.5, fontWeight: '600' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 120 },
  unlockBtn: {
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
});
