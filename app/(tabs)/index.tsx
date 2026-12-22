import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { BentoBottomSheet } from '@/components/BentoBottomSheet';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { getCategoriesByKind, getStreamsPage } from '@/db/database';
import { fetchXtreamShortEpg } from '@/providers/xtreamAdapter';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 100;

function extractQualityLabel(name: string): string | null {
  if (/\b(4k|uhd|2160p)\b/i.test(name)) return '4K';
  if (/\b(fhd|1080p)\b/i.test(name)) return 'FHD';
  if (/\b(hd|720p)\b/i.test(name)) return 'HD';
  return null;
}

function getRemainingLabel(progress?: number): string {
  if (!progress || progress <= 0) return 'Canlı';
  const remMin = Math.max(2, Math.round((1 - Math.min(0.98, progress)) * 60));
  return `${remMin} dk`;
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
  const quality = extractQualityLabel(item.name) || item.specs?.[0] || null;
  const epgTitle = epg?.nowTitle || item.epgNow || 'Canlı yayın';
  const progress = epg?.progress ?? item.epgProgress ?? 0.45;

  if (viewMode === 'grid') {
    return (
      <PrismPressable style={styles.gridTile} onPress={() => onPress(item)}>
        <View style={styles.gridTop}>
          <View style={styles.gridLogoBox}>
            {item.logoUrl ? (
              <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="cover" />
            ) : (
              <Text style={styles.logoAbbr}>{abbr}</Text>
            )}
          </View>
          <PrismPressable
            style={styles.starBtn}
            onPress={() => onToggleFavorite(item.id)}
            accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Ionicons
              name={isFav ? 'star' : 'star-outline'}
              size={16}
              color={isFav ? '#FFFFFF' : PRISM_COLORS.textMuted}
            />
          </PrismPressable>
        </View>

        <View style={styles.gridMeta}>
          <Text style={styles.gridTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.gridSub} numberOfLines={1}>
            {epgTitle}
          </Text>
        </View>

        <View style={styles.epgTrack}>
          <View style={[styles.epgFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </PrismPressable>
    );
  }

  return (
    <PrismPressable style={styles.listRow} onPress={() => onPress(item)}>
      <View style={styles.listLogoBox}>
        {item.logoUrl ? (
          <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="cover" />
        ) : (
          <Text style={styles.logoAbbr}>{abbr}</Text>
        )}
      </View>

      <View style={styles.listCenter}>
        <View style={styles.listTitleRow}>
          <Text style={styles.listTitle} numberOfLines={1}>
            {item.name}
          </Text>
          {quality ? <Text style={styles.qualityText}>{quality}</Text> : null}
        </View>
        <Text style={styles.listEpgNow} numberOfLines={1}>
          {epgTitle}
        </Text>
        <View style={styles.epgMetaRow}>
          <View style={styles.epgTrackFlex}>
            <View style={[styles.epgFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
          <Text style={styles.epgRemText}>{getRemainingLabel(progress)}</Text>
        </View>
      </View>

      <PrismPressable
        style={styles.starBtn}
        onPress={() => onToggleFavorite(item.id)}
        accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
      >
        <Ionicons
          name={isFav ? 'star' : 'star-outline'}
          size={17}
          color={isFav ? '#FFFFFF' : PRISM_COLORS.textMuted}
        />
      </PrismPressable>
    </PrismPressable>
  );
});

export default function LiveTvScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    activeProfileId,
    profiles,
    favorites,
    catalogVersion,
    nowPlaying,
    unlockedCategoryIds,
    unlockCategory,
    toggleFavorite,
    setNowPlaying,
    setMultiviewIds,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId);

  const [cats, setCats] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [channels, setChannels] = useState<StreamItem[]>([]);
  const [epgMap, setEpgMap] = useState<Record<string, ShortEpgInfo>>({});
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [drawerOpen, setDrawerOpen] = useState(false);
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
    getCategoriesByKind(activeProfileId, 'live', false)
      .then(setCats)
      .catch(() => {});
  }, [activeProfileId, catalogVersion]);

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
    if (isLocked) {
      setChannels([]);
      setLoading(false);
      return;
    }
    loadPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileId, selectedCat, catalogVersion, isLocked]);

  useEffect(() => {
    if (!activeProfile || activeProfile.type !== 'xtream' || channels.length === 0) return;
    let cancelled = false;
    const targets = channels.slice(0, 10).filter((c) => c.remoteId && !epgMap[c.id]);
    if (targets.length === 0) return;

    (async () => {
      for (const ch of targets) {
        if (cancelled) break;
        const epg = await fetchXtreamShortEpg(activeProfile, ch.remoteId!).catch(() => null);
        if (!cancelled && epg) {
          setEpgMap((prev) => ({ ...prev, [ch.id]: epg }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeProfile, channels, epgMap]);

  const heroChannel = useMemo(() => {
    if (nowPlaying && nowPlaying.kind === 'live') return nowPlaying;
    return channels[0] ?? null;
  }, [nowPlaying, channels]);

  const handleOpenChannel = useCallback(
    (item: StreamItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setNowPlaying(item, { playlist: channels.slice(0, 120) });
      router.push('/player');
    },
    [channels, router, setNowPlaying]
  );

  const handleOpenMultiview = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const ids = channels.slice(0, 4).map((c) => c.id);
    setMultiviewIds(ids);
    router.push('/multiview');
  }, [channels, router, setMultiviewIds]);

  const activeCategoryLabel =
    selectedCat === 'favs'
      ? 'Favoriler'
      : selectedCatObj?.name ?? 'Tüm kanallar';

  const heroEpg = heroChannel ? epgMap[heroChannel.id] : undefined;
  const heroProgress = heroEpg?.progress ?? heroChannel?.epgProgress ?? 0.58;

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <PrismPressable style={styles.profilePill} onPress={() => router.push('/settings')}>
          <View style={styles.profileDot} />
          <Text style={styles.profileName} numberOfLines={1}>
            {activeProfile?.name || 'PrismTV'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={PRISM_COLORS.textMuted} />
        </PrismPressable>

        <View style={styles.topRight}>
          <PrismPressable
            style={styles.iconPill}
            onPress={() => setViewMode((m) => (m === 'list' ? 'grid' : 'list'))}
            accessibilityLabel="Görünümü değiştir"
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={18}
              color="#FFFFFF"
            />
          </PrismPressable>
          <PrismPressable
            style={styles.iconPill}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Ayarlar"
          >
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </PrismPressable>
        </View>
      </View>

      <Text style={styles.pageTitle}>Canlı TV</Text>

      {heroChannel ? (
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.liveIndicator}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Şimdi yayında</Text>
            </View>
            <Text style={styles.heroSpecs}>
              {(heroChannel.specs && heroChannel.specs.join(' · ')) || '4K · 50 FPS'}
            </Text>
          </View>

          <View style={styles.heroMainRow}>
            <View style={styles.heroLogoBox}>
              {heroChannel.logoUrl ? (
                <Image
                  source={{ uri: heroChannel.logoUrl }}
                  style={styles.logoImg}
                  contentFit="cover"
                />
              ) : (
                <Text style={styles.heroLogoAbbr}>
                  {heroChannel.name.slice(0, 3).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={styles.heroMeta}>
              <Text style={styles.heroChannelName} numberOfLines={1}>
                {heroChannel.name}
              </Text>
              <Text style={styles.heroProgramNow} numberOfLines={1}>
                {heroEpg?.nowTitle || heroChannel.epgNow || 'Canlı yayın'}
              </Text>
              <Text style={styles.heroProgramNext} numberOfLines={1}>
                Sonraki: {heroEpg?.nextTitle || heroChannel.epgNext || 'Sürekli akış'}
              </Text>
            </View>
          </View>

          <View style={styles.heroEpgBarWrap}>
            <View style={styles.heroEpgTrack}>
              <View
                style={[styles.heroEpgFill, { width: `${Math.round(heroProgress * 100)}%` }]}
              />
            </View>
            <Text style={styles.heroEpgPct}>%{Math.round(heroProgress * 100)}</Text>
          </View>

          <View style={styles.heroActions}>
            <PrismPressable
              style={styles.heroPrimaryBtn}
              onPress={() => handleOpenChannel(heroChannel)}
            >
              <Ionicons name="play" size={16} color="#000000" />
              <Text style={styles.heroPrimaryBtnText}>İzle</Text>
            </PrismPressable>

            <PrismPressable style={styles.heroSecondaryBtn} onPress={handleOpenMultiview}>
              <Ionicons name="apps-outline" size={16} color="#FFFFFF" />
              <Text style={styles.heroSecondaryBtnText}>4'lü ekran</Text>
            </PrismPressable>
          </View>
        </View>
      ) : null}

      <View style={styles.drawerBar}>
        <PrismPressable style={styles.categoryTrigger} onPress={() => setDrawerOpen(true)}>
          <Text style={styles.categoryTriggerLabel}>{activeCategoryLabel}</Text>
          <Ionicons name="chevron-down" size={14} color={PRISM_COLORS.textMuted} />
        </PrismPressable>

        <Text style={styles.channelCount}>{channels.length} kanal</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <SpatialBackdrop />

      {isLocked && selectedCatObj ? (
        <View style={styles.flex}>
          {listHeader}
          <View style={styles.lockedCard}>
            <Ionicons name="lock-closed-outline" size={28} color={PRISM_COLORS.textSecondary} />
            <Text style={styles.lockedTitle}>{selectedCatObj.name} kilitli</Text>
            <PrismPressable
              style={styles.heroPrimaryBtn}
              onPress={() => handleUnlock(selectedCatObj.id)}
            >
              <Text style={styles.heroPrimaryBtnText}>Face ID ile aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flex}>
          {listHeader}
          <View style={styles.centerBox}>
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        </View>
      ) : (
        <FlashList
          key={viewMode}
          data={channels}
          numColumns={viewMode === 'grid' ? 2 : 1}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={listHeader}
          renderItem={({ item }) => (
            <ChannelRow
              item={item}
              isFav={favorites.includes(item.id)}
              epg={epgMap[item.id]}
              viewMode={viewMode}
              onPress={handleOpenChannel}
              onToggleFavorite={toggleFavorite}
            />
          )}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: (nowPlaying ? 168 : 104) + insets.bottom,
          }}
          onEndReached={() => {
            if (!loadingMore && hasMore) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 16 }} />
            ) : null
          }
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        title="Canlı TV kategorileri"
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
  headerBlock: { gap: 16, marginBottom: 8 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 20,
    paddingHorizontal: 12,
    height: 36,
    maxWidth: '64%',
  },
  profileDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  profileName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  topRight: { flexDirection: 'row', gap: 8 },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  heroCard: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  liveText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  heroSpecs: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroLogoBox: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLogoAbbr: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  heroMeta: { flex: 1, gap: 2 },
  heroChannelName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  heroProgramNow: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '400',
  },
  heroProgramNext: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  heroEpgBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroEpgTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  heroEpgFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  heroEpgPct: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  heroPrimaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroPrimaryBtnText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '600',
  },
  heroSecondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroSecondaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '500',
  },
  drawerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  categoryTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 36,
  },
  categoryTriggerLabel: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  channelCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  listLogoBox: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: { width: '100%', height: '100%' },
  logoAbbr: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  listCenter: { flex: 1, gap: 3 },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  listTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  qualityText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '400',
  },
  listEpgNow: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '400',
  },
  epgMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  epgTrackFlex: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  epgTrack: {
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  epgFill: {
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
  epgRemText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  starBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTile: {
    flex: 1,
    margin: 6,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  gridTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  gridLogoBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridMeta: {
    gap: 2,
  },
  gridTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  gridSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  lockedCard: {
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
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
