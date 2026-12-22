import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getContinueWatchingStreams, getStreamsPage } from '@/db/database';
import { Category, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 90;

export default function MoviesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { activeProfileId, catalogVersion, unlockedCategoryIds, unlockCategory } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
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

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <SpatialBackdrop />
      <View style={styles.header}>
        <Text style={styles.title}>Filmler</Text>
        <Pressable onPress={() => router.push('/settings')}>
          <LiquidGlassSurface style={styles.iconPill} interactive>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </LiquidGlassSurface>
        </Pressable>
      </View>

      <View style={{ height: 44 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
          <Pressable
            style={[styles.pill, { flexDirection: 'row', alignItems: 'center', gap: 5 }, selectedCat === 'favs' && styles.pillActive]}
            onPress={() => setSelectedCat('favs')}
          >
            <Ionicons
              name="star"
              size={12}
              color={selectedCat === 'favs' ? '#000000' : '#FFD60A'}
            />
            <Text style={[styles.pillText, selectedCat === 'favs' && styles.pillTextActive]}>Favoriler</Text>
          </Pressable>
          <Pressable
            style={[styles.pill, selectedCat === 'all' && styles.pillActive]}
            onPress={() => setSelectedCat('all')}
          >
            <Text style={[styles.pillText, selectedCat === 'all' && styles.pillTextActive]}>Tümü</Text>
          </Pressable>
          {cats.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.pill, selectedCat === c.id && styles.pillActive]}
              onPress={() => setSelectedCat(c.id)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {c.isLocked && !unlockedCategoryIds[c.id] ? (
                  <Ionicons
                    name="lock-closed"
                    size={11}
                    color={selectedCat === c.id ? '#000000' : 'rgba(255,255,255,0.72)'}
                  />
                ) : null}
                <Text style={[styles.pillText, selectedCat === c.id && styles.pillTextActive]}>{c.name}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {isLocked && selectedCatObj ? (
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed" size={38} color="rgba(255,255,255,0.7)" />
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginTop: 12 }}>
            Bu kategori Face ID ile kilitli
          </Text>
          <Pressable
            onPress={() => handleUnlock(selectedCatObj.id)}
            style={{
              marginTop: 14,
              backgroundColor: '#FFFFFF',
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderRadius: 20,
            }}
          >
            <Text style={{ color: '#000000', fontWeight: '700', fontSize: 14 }}>Kilidi Aç</Text>
          </Pressable>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : movies.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="film-outline" size={34} color="rgba(255,255,255,0.4)" />
          <Text style={{ color: 'rgba(255,255,255,0.6)', marginTop: 8 }}>Film bulunamadı.</Text>
        </View>
      ) : (
        <FlashList
          data={movies}
          numColumns={3}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 170 + insets.bottom }}
          ListHeaderComponent={
            resumeList.length > 0 ? (
              <View style={{ marginBottom: 16 }}>
                <Text style={styles.sectionTitle}>İzlemeye Devam Et</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4, gap: 10 }}>
                  {resumeList.map((r) => {
                    const pct = r.durationSec > 0 ? Math.min(1, r.positionSec / r.durationSec) : 0;
                    return (
                      <Pressable
                        key={r.id}
                        style={styles.resumeCard}
                        onPress={() => router.push({ pathname: '/detail', params: { id: r.id } })}
                      >
                        <Image source={{ uri: r.backdropUrl || r.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                        <View style={styles.resumeScrim}>
                          <Text style={styles.resumeTitle} numberOfLines={1}>{r.name}</Text>
                          <View style={styles.resumeTrack}>
                            <View style={[styles.resumeFill, { width: `${Math.round(pct * 100)}%` }]} />
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.tile}
              onPress={() => router.push({ pathname: '/detail', params: { id: item.id } })}
            >
              <View style={styles.poster}>
                {item.logoUrl ? (
                  <Image source={{ uri: item.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                ) : (
                  <View style={styles.posterFallback}>
                    <Ionicons name="film-outline" size={24} color="rgba(255,255,255,0.3)" />
                  </View>
                )}
                {item.rating ? (
                  <View style={styles.rating}>
                    <Ionicons name="star" size={9} color="#FFD60A" />
                    <Text style={styles.ratingText}>{item.rating}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.tileTitle} numberOfLines={1}>{item.name}</Text>
            </Pressable>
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
  root: { flex: 1, backgroundColor: '#05060B' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  iconPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  filterRail: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  pill: { height: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', justifyContent: 'center' },
  pillActive: { backgroundColor: '#FFFFFF' },
  pillText: { color: 'rgba(255,255,255,0.82)', fontSize: 12.5, fontWeight: '600' },
  pillTextActive: { color: '#000000' },
  sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginLeft: 4, marginBottom: 8 },
  resumeCard: { width: 200, height: 112, borderRadius: 14, overflow: 'hidden', backgroundColor: '#13151E' },
  resumeScrim: { flex: 1, justifyContent: 'flex-end', padding: 9, backgroundColor: 'rgba(0,0,0,0.42)', gap: 5 },
  resumeTitle: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  resumeTrack: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)' },
  resumeFill: { height: '100%', backgroundColor: '#FFFFFF', borderRadius: 2 },
  tile: { flex: 1, margin: 4, gap: 5 },
  poster: { width: '100%', aspectRatio: 2 / 3, borderRadius: 12, overflow: 'hidden', backgroundColor: '#14161F' },
  posterFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rating: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ratingText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  tileTitle: { color: 'rgba(255,255,255,0.9)', fontSize: 11.5, fontWeight: '600' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 120 },
});
