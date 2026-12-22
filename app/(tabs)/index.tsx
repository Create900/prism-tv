import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismPressable } from '@/components/PrismPressable';
import { PrismSpectrumBar } from '@/components/PrismSpectrumBar';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getStreamsPage } from '@/db/database';
import { fetchXtreamShortEpg } from '@/providers/xtreamAdapter';
import { PRISM_CARD_STYLE, PRISM_COLORS, PRISM_CRYSTAL_FACET_BORDER } from '@/theme/prismTheme';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 100;

function extractQualityBadge(name: string): string | null {
  if (/\b(4k|uhd|2160p)\b/i.test(name)) return '4K';
  if (/\b(fhd|1080p)\b/i.test(name)) return 'FHD';
  if (/\b(hd|720p)\b/i.test(name)) return 'HD';
  return null;
}

function getFormatBadge(item: StreamItem): string {
  const ext = (item.containerExt || '').toLowerCase();
  if (ext === 'm3u8' || item.streamUrl.includes('.m3u8')) return 'HLS';
  if (ext === 'ts') return 'TS';
  if (ext) return ext.toUpperCase();
  return 'LIVE';
}

interface ChannelRowProps {
  item: StreamItem;
  isFav: boolean;
  epg?: ShortEpgInfo;
  viewMode: 'list' | 'grid';
  onPress: (item: StreamItem) => void;
  onToggleFavorite: (id: string) => void;
}

const ChannelRow = React.memo(function ChannelRow({
  item,
  isFav,
  epg,
  viewMode,
  onPress,
  onToggleFavorite,
}: ChannelRowProps) {
  const abbr = item.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV';
  const quality = extractQualityBadge(item.name);
  const format = getFormatBadge(item);
  const epgTitle = epg?.nowTitle || item.epgNow;

  if (viewMode === 'grid') {
    return (
      <PrismPressable style={styles.gridCard} onPress={() => onPress(item)}>
        <View style={styles.gridTop}>
          <View style={styles.gridLogoBox}>
            {item.logoUrl ? (
              <Image
                source={{ uri: item.logoUrl }}
                style={styles.gridLogoImg}
                contentFit="contain"
                transition={150}
              />
            ) : (
              <Text style={styles.logoAbbr}>{abbr}</Text>
            )}
          </View>
          <PrismPressable
            style={styles.gridFavBtn}
            onPress={() => onToggleFavorite(item.id)}
            accessibilityRole="button"
            accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Ionicons
              name={isFav ? 'star' : 'star-outline'}
              size={16}
              color={isFav ? PRISM_COLORS.goldStar : PRISM_COLORS.iconInactive}
            />
          </PrismPressable>
        </View>

        <View style={styles.badgeStrip}>
          <View style={styles.liveMicroBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveMicroText}>CANLI</Text>
          </View>
          {quality ? (
            <View style={styles.qualityMicroBadge}>
              <Text style={styles.qualityMicroText}>{quality}</Text>
            </View>
          ) : null}
          <View style={styles.formatMicroBadge}>
            <Text style={styles.formatMicroText}>{format}</Text>
          </View>
        </View>

        <Text style={styles.gridChName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.gridEpgText} numberOfLines={1}>
          {epgTitle || 'Canlı Yayın Akışı'}
        </Text>
        {epg && epg.progress > 0 ? (
          <PrismSpectrumBar progress={epg.progress} height={2.5} style={{ marginTop: 4 }} />
        ) : null}
      </PrismPressable>
    );
  }

  return (
    <PrismPressable style={styles.row} onPress={() => onPress(item)}>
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
        <View style={styles.rowTitleLine}>
          <Text style={styles.chName} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.badgeStrip}>
            {quality ? (
              <View style={styles.qualityMicroBadge}>
                <Text style={styles.qualityMicroText}>{quality}</Text>
              </View>
            ) : null}
            <View style={styles.formatMicroBadge}>
              <Text style={styles.formatMicroText}>{format}</Text>
            </View>
          </View>
        </View>
        <View style={styles.epgLine}>
          <View style={styles.liveDot} />
          <Text style={styles.epgText} numberOfLines={1}>
            {epgTitle || 'Canlı Yayın'}
          </Text>
        </View>
        {epg && epg.progress > 0 ? (
          <PrismSpectrumBar progress={epg.progress} height={2.5} style={{ marginTop: 3 }} />
        ) : null}
      </View>

      <PrismPressable
        style={styles.favBtn}
        onPress={() => onToggleFavorite(item.id)}
        accessibilityRole="button"
        accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
      >
        <Ionicons
          name={isFav ? 'star' : 'star-outline'}
          size={18}
          color={isFav ? PRISM_COLORS.goldStar : PRISM_COLORS.iconInactive}
        />
      </PrismPressable>
    </PrismPressable>
  );
});

export default function LiveTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    catalogVersion,
    favorites,
    nowPlaying,
    unlockedCategoryIds,
    unlockCategory,
    toggleFavorite,
    setNowPlaying,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [channels, setChannels] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [epgCache, setEpgCache] = useState<Record<string, ShortEpgInfo>>({});
  const epgInFlight = useRef(new Set<string>());
  const epgCacheRef = useRef(epgCache);
  epgCacheRef.current = epgCache;
  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;
  const channelsRef = useRef<StreamItem[]>(channels);
  channelsRef.current = channels;

  const offsetRef = useRef(0);
  const isFetchingRef = useRef(false);
  const requestSeqRef = useRef(0);

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  useEffect(() => {
    setSelectedCat('all');
    setEpgCache({});
    epgInFlight.current.clear();
    offsetRef.current = 0;
    isFetchingRef.current = false;
    requestSeqRef.current += 1;
  }, [activeProfileId]);

  useEffect(() => {
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'live', false)
      .then((list) => setCats(list))
      .catch(() => setCats([]));
  }, [activeProfileId, catalogVersion]);

  const loadChannels = useCallback(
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
          kind: 'live',
          categoryId: selectedCat === 'favs' ? undefined : selectedCat,
          onlyFavorites: selectedCat === 'favs',
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset,
        });
        if (seq !== requestSeqRef.current) return;
        offsetRef.current = offset + page.length;
        setHasMore(page.length === PAGE_SIZE);
        setChannels((prev) => (reset ? page : [...prev, ...page]));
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
    loadChannels(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileId, selectedCat, catalogVersion, unlockedCategoryIds]);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 20,
    minimumViewTime: 80,
  }).current;

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ item: StreamItem }> }) => {
      const profile = activeProfileRef.current;
      if (!profile || profile.type !== 'xtream') return;

      const targets = viewableItems
        .map((v) => v.item)
        .filter(
          (item) =>
            item &&
            item.remoteId &&
            !epgCacheRef.current[item.id] &&
            !epgInFlight.current.has(item.id)
        );
      if (targets.length === 0) return;

      targets.forEach((item) => epgInFlight.current.add(item.id));

      Promise.allSettled(
        targets.map(async (item) => {
          try {
            const res = await fetchXtreamShortEpg(profile, item.remoteId!);
            return { id: item.id, res };
          } finally {
            epgInFlight.current.delete(item.id);
          }
        })
      ).then((settled) => {
        if (activeProfileRef.current?.id !== profile.id) return;
        const updates: Record<string, ShortEpgInfo> = {};
        let hasUpdates = false;
        for (const r of settled) {
          if (r.status === 'fulfilled' && r.value.res) {
            updates[r.value.id] = r.value.res;
            hasUpdates = true;
          }
        }
        if (hasUpdates) {
          setEpgCache((prev) => ({ ...prev, ...updates }));
        }
      });
    },
    []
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

  const handlePressChannel = useCallback(
    (item: StreamItem) => {
      Haptics.selectionAsync().catch(() => {});
      setNowPlaying(item, { playlist: channelsRef.current });
      router.push('/player');
    },
    [setNowPlaying, router]
  );

  const spotlightChannel = useMemo(() => {
    if (nowPlaying && nowPlaying.kind === 'live') return nowPlaying;
    const favMatch = channels.find((c) => favSet.has(c.id));
    return favMatch || channels[0] || null;
  }, [nowPlaying, channels, favSet]);

  const renderChannel = useCallback(
    ({ item }: { item: StreamItem }) => (
      <ChannelRow
        item={item}
        isFav={favSet.has(item.id)}
        epg={epgCache[item.id]}
        viewMode={viewMode}
        onPress={handlePressChannel}
        onToggleFavorite={toggleFavorite}
      />
    ),
    [favSet, epgCache, viewMode, handlePressChannel, toggleFavorite]
  );

  const dockPaddingBottom = (nowPlaying ? 168 : 108) + insets.bottom;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <SpatialBackdrop />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Canlı TV</Text>
          <Text style={styles.sub}>{activeProfile?.name || 'IPTV'}</Text>
        </View>
        <View style={styles.headerActions}>
          <PrismPressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setViewMode((m) => (m === 'list' ? 'grid' : 'list'));
            }}
            accessibilityRole="button"
            accessibilityLabel={viewMode === 'list' ? 'Grid görünümüne geç' : 'Liste görünümüne geç'}
          >
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons
                name={viewMode === 'list' ? 'apps-outline' : 'list-outline'}
                size={18}
                color="#FFFFFF"
              />
            </LiquidGlassSurface>
          </PrismPressable>
          <PrismPressable onPress={() => router.push('/multiview')} accessibilityLabel="2x2 Çoklu İzleme">
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons name="grid-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </PrismPressable>
          <PrismPressable onPress={() => router.push('/settings')} accessibilityLabel="Ayarlar">
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </PrismPressable>
        </View>
      </View>

      <View style={{ height: 46 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRail}
        >
          <PrismPressable
            style={[styles.pill, selectedCat === 'favs' && styles.pillActive]}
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
            <Text style={[styles.pillText, selectedCat === 'favs' && styles.pillTextActive]}>
              Favoriler
            </Text>
          </PrismPressable>
          <PrismPressable
            style={[styles.pill, selectedCat === 'all' && styles.pillActive]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelectedCat('all');
            }}
          >
            <Text style={[styles.pillText, selectedCat === 'all' && styles.pillTextActive]}>
              Tümü
            </Text>
          </PrismPressable>
          {cats.map((c) => {
            const active = selectedCat === c.id;
            const locked = c.isLocked && !unlockedCategoryIds[c.id];
            return (
              <PrismPressable
                key={c.id}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedCat(c.id);
                }}
              >
                {locked ? (
                  <Ionicons name="lock-closed" size={11} color={active ? '#000' : PRISM_COLORS.goldStar} />
                ) : null}
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{c.name}</Text>
              </PrismPressable>
            );
          })}
        </ScrollView>
      </View>

      {isLocked && selectedCatObj ? (
        <View style={styles.centerBox}>
          <Ionicons name="scan-outline" size={40} color="#FFFFFF" />
          <Text style={styles.emptyTitle}>{selectedCatObj.name} Kilitli</Text>
          <PrismPressable style={styles.unlockBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
            <Text style={styles.unlockBtnText}>Face ID ile Aç</Text>
          </PrismPressable>
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : channels.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="tv-outline" size={34} color={PRISM_COLORS.iconInactive} />
          <Text style={styles.emptyTitle}>Bu kategoride kanal bulunamadı</Text>
        </View>
      ) : (
        <FlashList
          key={viewMode}
          data={channels}
          numColumns={viewMode === 'grid' ? 2 : 1}
          keyExtractor={(item) => item.id}
          renderItem={renderChannel}
          extraData={{ favSet, epgCache, viewMode }}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: dockPaddingBottom }}
          ListHeaderComponent={
            spotlightChannel ? (
              <PrismPressable
                style={styles.spotlightCard}
                onPress={() => handlePressChannel(spotlightChannel)}
              >
                <LinearGradient
                  colors={['rgba(255,255,255,0.06)', 'rgba(245,158,11,0.04)', 'rgba(56,189,248,0.06)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.spotlightLeft}>
                  <View style={styles.spotlightLogoBox}>
                    {spotlightChannel.logoUrl ? (
                      <Image
                        source={{ uri: spotlightChannel.logoUrl }}
                        style={styles.spotlightLogo}
                        contentFit="contain"
                      />
                    ) : (
                      <Ionicons name="tv" size={22} color="#FFFFFF" />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.badgeStrip}>
                      <View style={styles.liveMicroBadge}>
                        <View style={styles.liveDot} />
                        <Text style={styles.liveMicroText}>
                          {nowPlaying?.id === spotlightChannel.id ? 'ŞU AN İZLENİYOR' : 'ÖNE ÇIKAN CANLI'}
                        </Text>
                      </View>
                      <View style={styles.formatMicroBadge}>
                        <Text style={styles.formatMicroText}>{getFormatBadge(spotlightChannel)}</Text>
                      </View>
                    </View>
                    <Text style={styles.spotlightTitle} numberOfLines={1}>
                      {spotlightChannel.name}
                    </Text>
                    <Text style={styles.spotlightSub} numberOfLines={1}>
                      {epgCache[spotlightChannel.id]?.nowTitle ||
                        spotlightChannel.epgNow ||
                        'Kesintisiz canlı yayın'}
                    </Text>
                  </View>
                </View>
                <View style={styles.spotlightPlayOrb}>
                  <Ionicons name="play" size={16} color="#000000" />
                </View>
              </PrismPressable>
            ) : null
          }
          onEndReached={() => {
            if (hasMore && !loadingMore && !isFetchingRef.current) loadChannels(false);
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  sub: { color: PRISM_COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  filterRail: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  pill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.prismVoid,
    ...PRISM_CRYSTAL_FACET_BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  pillText: { color: 'rgba(255,255,255,0.88)', fontSize: 13, fontWeight: '600' },
  pillTextActive: { color: '#000000', fontWeight: '700' },
  spotlightCard: {
    ...PRISM_CARD_STYLE,
    borderRadius: 18,
    padding: 12,
    marginTop: 4,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    overflow: 'hidden',
  },
  spotlightLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  spotlightLogoBox: {
    width: 56,
    height: 44,
    borderRadius: 11,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  spotlightLogo: { width: 46, height: 34 },
  spotlightTitle: { color: PRISM_COLORS.textPrimary, fontSize: 15.5, fontWeight: '800' },
  spotlightSub: { color: PRISM_COLORS.textSecondary, fontSize: 12 },
  spotlightPlayOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    ...PRISM_CARD_STYLE,
    borderRadius: 16,
    padding: 10,
    marginBottom: 8,
    gap: 12,
  },
  logoBox: {
    width: 52,
    height: 38,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: { width: 44, height: 30 },
  logoAbbr: { color: PRISM_COLORS.textPrimary, fontSize: 11, fontWeight: '800' },
  rowBody: { flex: 1, gap: 3 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  chName: { flex: 1, color: PRISM_COLORS.textPrimary, fontSize: 14.5, fontWeight: '700' },
  epgLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  epgText: { flex: 1, color: PRISM_COLORS.textSecondary, fontSize: 12 },
  badgeStrip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  liveMicroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(225, 29, 72, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.45)',
  },
  liveDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: PRISM_COLORS.rubyCrimson },
  liveMicroText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  qualityMicroBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 158, 11, 0.42)',
  },
  qualityMicroText: { color: PRISM_COLORS.warmAmber, fontSize: 9.5, fontWeight: '800' },
  formatMicroBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(56, 189, 248, 0.30)',
  },
  formatMicroText: { color: PRISM_COLORS.iceBlue, fontSize: 9.5, fontWeight: '700' },
  favBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  gridCard: {
    flex: 1,
    margin: 4,
    ...PRISM_CARD_STYLE,
    borderRadius: 16,
    padding: 10,
    gap: 5,
  },
  gridTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  gridLogoBox: {
    width: 56,
    height: 40,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridLogoImg: { width: 46, height: 32 },
  gridFavBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  gridChName: { color: PRISM_COLORS.textPrimary, fontSize: 13.5, fontWeight: '700', marginTop: 2 },
  gridEpgText: { color: PRISM_COLORS.textSecondary, fontSize: 11 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 120 },
  emptyTitle: { color: PRISM_COLORS.textSecondary, fontSize: 15, fontWeight: '600' },
  unlockBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 22 },
  unlockBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },
});
