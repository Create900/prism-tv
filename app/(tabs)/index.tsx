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
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getStreamsPage } from '@/db/database';
import { fetchXtreamShortEpg } from '@/providers/xtreamAdapter';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 100;

export default function LiveTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    catalogVersion,
    favorites,
    unlockedCategoryIds,
    unlockCategory,
    toggleFavorite,
    setNowPlaying,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [channels, setChannels] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [epgCache, setEpgCache] = useState<Record<string, ShortEpgInfo>>({});
  const epgInFlight = useRef(new Set<string>());

  useEffect(() => {
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'live', false)
      .then((list) => setCats(list))
      .catch(() => setCats([]));
  }, [activeProfileId, catalogVersion]);

  const loadChannels = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) return;
      const offset = reset ? 0 : channels.length;
      if (reset) setLoading(true);
      else setLoadingMore(true);
      try {
        const page = await getStreamsPage({
          profileId: activeProfileId,
          kind: 'live',
          categoryId: selectedCat === 'favs' ? undefined : selectedCat,
          onlyFavorites: selectedCat === 'favs',
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset,
        });
        setHasMore(page.length === PAGE_SIZE);
        setChannels((prev) => (reset ? page : [...prev, ...page]));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeProfileId, selectedCat, unlockedCategoryIds, channels.length]
  );

  useEffect(() => {
    loadChannels(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileId, selectedCat, catalogVersion, unlockedCategoryIds]);

  const loadVisibleEpg = useCallback(
    (item: StreamItem) => {
      if (!activeProfile || activeProfile.type !== 'xtream' || !item.remoteId) return;
      if (epgCache[item.id] || epgInFlight.current.has(item.id)) return;
      epgInFlight.current.add(item.id);
      fetchXtreamShortEpg(activeProfile, item.remoteId).then((res) => {
        if (res) {
          setEpgCache((prev) => ({ ...prev, [item.id]: res }));
        }
      });
    },
    [activeProfile, epgCache]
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

  const renderChannel = ({ item }: { item: StreamItem }) => {
    const isFav = favorites.includes(item.id);
    const epg = epgCache[item.id];
    if (!epg && activeProfile?.type === 'xtream' && channels.indexOf(item) < 18) {
      loadVisibleEpg(item);
    }
    const abbr = item.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV';

    return (
      <Pressable
        style={styles.row}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setNowPlaying(item, { playlist: channels });
          router.push('/player');
        }}
      >
        <View style={styles.logoBox}>
          {item.logoUrl ? (
            <Image
              source={{ uri: item.logoUrl }}
              style={styles.logoImg}
              contentFit="contain"
              transition={150}
            />
          ) : (
            <Text style={styles.logoAbbr}>{abbr}</Text>
          )}
        </View>

        <View style={styles.rowBody}>
          <Text style={styles.chName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.epgText} numberOfLines={1}>
            {epg?.nowTitle || item.epgNow || (item.containerExt || 'LIVE').toUpperCase()}
          </Text>
          {epg && epg.progress > 0 ? (
            <View style={styles.epgTrack}>
              <View style={[styles.epgFill, { width: `${Math.round(epg.progress * 100)}%` }]} />
            </View>
          ) : null}
        </View>

        <Pressable
          style={styles.favBtn}
          onPress={() => toggleFavorite(item.id)}
          accessibilityLabel="Favorilere ekle"
        >
          <Ionicons
            name={isFav ? 'star' : 'star-outline'}
            size={18}
            color={isFav ? '#FFD60A' : 'rgba(255,255,255,0.35)'}
          />
        </Pressable>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Canlı TV</Text>
          <Text style={styles.sub}>{activeProfile?.name || 'IPTV'}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={() => router.push('/multiview')}>
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons name="grid-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
          <Pressable onPress={() => router.push('/settings')}>
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
        </View>
      </View>

      <View style={{ height: 46 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRail}
        >
          <Pressable
            style={[styles.pill, selectedCat === 'favs' && styles.pillActive]}
            onPress={() => setSelectedCat('favs')}
          >
            <Ionicons
              name="star"
              size={12}
              color={selectedCat === 'favs' ? '#000000' : '#FFD60A'}
            />
            <Text style={[styles.pillText, selectedCat === 'favs' && styles.pillTextActive]}>
              Favoriler
            </Text>
          </Pressable>
          <Pressable
            style={[styles.pill, selectedCat === 'all' && styles.pillActive]}
            onPress={() => setSelectedCat('all')}
          >
            <Text style={[styles.pillText, selectedCat === 'all' && styles.pillTextActive]}>
              Tümü
            </Text>
          </Pressable>
          {cats.map((c) => {
            const active = selectedCat === c.id;
            const locked = c.isLocked && !unlockedCategoryIds[c.id];
            return (
              <Pressable
                key={c.id}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setSelectedCat(c.id)}
              >
                {locked ? (
                  <Ionicons name="lock-closed" size={11} color={active ? '#000' : '#FFD60A'} />
                ) : null}
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLocked && selectedCatObj ? (
        <View style={styles.centerBox}>
          <Ionicons name="scan-outline" size={40} color="#FFFFFF" />
          <Text style={styles.emptyTitle}>{selectedCatObj.name} Kilitli</Text>
          <Pressable style={styles.unlockBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
            <Text style={styles.unlockBtnText}>Face ID ile Aç</Text>
          </Pressable>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : channels.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="tv-outline" size={34} color="rgba(255,255,255,0.4)" />
          <Text style={styles.emptyTitle}>Bu kategoride kanal bulunamadı</Text>
        </View>
      ) : (
        <FlashList
          data={channels}
          keyExtractor={(item) => item.id}
          renderItem={renderChannel}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 170 + insets.bottom }}
          onEndReached={() => {
            if (hasMore && !loadingMore) loadChannels(false);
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  sub: { color: 'rgba(235,235,245,0.52)', fontSize: 12, fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  filterRail: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  pill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillActive: { backgroundColor: '#FFFFFF' },
  pillText: { color: 'rgba(255,255,255,0.82)', fontSize: 13, fontWeight: '600' },
  pillTextActive: { color: '#000000' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111218',
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  logoBox: {
    width: 52,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#1B1D26',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: { width: 44, height: 30 },
  logoAbbr: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '800' },
  rowBody: { flex: 1, gap: 3 },
  chName: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  epgText: { color: 'rgba(235,235,245,0.62)', fontSize: 12 },
  epgTrack: { height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: 2 },
  epgFill: { height: '100%', backgroundColor: '#E11D48' },
  favBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 120 },
  emptyTitle: { color: 'rgba(255,255,255,0.75)', fontSize: 15, fontWeight: '600' },
  unlockBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 22 },
  unlockBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },
});
