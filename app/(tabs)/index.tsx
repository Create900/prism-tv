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
import { LinearGradient } from 'expo-linear-gradient';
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
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';

const PAGE_SIZE = 100;

function extractQualityBadge(name: string): string | null {
  if (/\b(4k|uhd|2160p)\b/i.test(name)) return '4K';
  if (/\b(fhd|1080p)\b/i.test(name)) return 'FHD';
  if (/\b(hd|720p)\b/i.test(name)) return 'HD';
  return null;
}

function getRemainingLabel(progress?: number): string {
  if (!progress || progress <= 0) return 'Canlı Akış';
  const remMin = Math.max(2, Math.round((1 - Math.min(0.98, progress)) * 60));
  return `${remMin} dk kaldı`;
}

interface BentoChannelCardProps {
  item: StreamItem;
  isFav: boolean;
  epg?: ShortEpgInfo;
  viewMode: 'list' | 'grid';
  onPress: (item: StreamItem) => void;
  onToggleFavorite: (id: string) => void;
}

const BentoChannelCard = React.memo(function BentoChannelCard({
  item,
  isFav,
  epg,
  viewMode,
  onPress,
  onToggleFavorite,
}: BentoChannelCardProps) {
  const abbr = item.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV';
  const quality = extractQualityBadge(item.name) || item.specs?.[0] || 'HD';
  const epgTitle = epg?.nowTitle || item.epgNow || 'Canlı Yayın Akışı';
  const progress = epg?.progress ?? item.epgProgress ?? 0.45;

  if (viewMode === 'grid') {
    return (
      <PrismPressable style={styles.gridBentoCard} onPress={() => onPress(item)}>
        <View style={styles.gridTop}>
          <View style={styles.gridLogoBox}>
            {item.logoUrl ? (
              <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="cover" />
            ) : (
              <Text style={styles.logoAbbr}>{abbr}</Text>
            )}
          </View>
          <PrismPressable
            style={styles.quickStarBtn}
            onPress={() => onToggleFavorite(item.id)}
            accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          >
            <Ionicons
              name={isFav ? 'star' : 'star-outline'}
              size={15}
              color={isFav ? PRISM_COLORS.titanium : PRISM_COLORS.textMuted}
            />
          </PrismPressable>
        </View>

        <View style={styles.badgeRow}>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveChipText}>CANLI</Text>
          </View>
          <View style={styles.specChip}>
            <Text style={styles.specChipText}>{quality}</Text>
          </View>
        </View>

        <Text style={styles.gridTitle} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.gridSub} numberOfLines={1}>
          {epgTitle}
        </Text>
        <View style={styles.epgTrack}>
          <View style={[styles.epgFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </PrismPressable>
    );
  }

  return (
    <PrismPressable style={styles.listBentoCard} onPress={() => onPress(item)}>
      {/* Left Logo Showcase */}
      <View style={styles.listLogoBox}>
        {item.logoUrl ? (
          <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="cover" />
        ) : (
          <Text style={styles.logoAbbr}>{abbr}</Text>
        )}
      </View>

      {/* Center Live Program + Remaining Minute Bar */}
      <View style={styles.listCenter}>
        <View style={styles.listTitleRow}>
          <Text style={styles.listTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.specChip}>
            <Text style={styles.specChipText}>{quality}</Text>
          </View>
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

      {/* Right Quick Actions */}
      <View style={styles.listActions}>
        <PrismPressable
          style={styles.quickStarBtn}
          onPress={() => onToggleFavorite(item.id)}
          accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
        >
          <Ionicons
            name={isFav ? 'star' : 'star-outline'}
            size={16}
            color={isFav ? PRISM_COLORS.titanium : PRISM_COLORS.textMuted}
          />
        </PrismPressable>
        <View style={styles.quickPlayBtn}>
          <Ionicons name="play" size={14} color="#000000" />
        </View>
      </View>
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
      : selectedCatObj?.name ?? 'Tüm Kanallar';

  const heroEpg = heroChannel ? epgMap[heroChannel.id] : undefined;
  const heroProgress = heroEpg?.progress ?? heroChannel?.epgProgress ?? 0.58;

  const listHeader = (
    <View style={styles.headerBlock}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <PrismPressable style={styles.profilePill} onPress={() => router.push('/settings')}>
          <View style={styles.profileDot} />
          <Text style={styles.profileName} numberOfLines={1}>
            {activeProfile?.name || 'PrismTV'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={PRISM_COLORS.titanium} />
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
              color={PRISM_COLORS.textPrimary}
            />
          </PrismPressable>
          <PrismPressable
            style={styles.iconPill}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Ayarlar"
          >
            <Ionicons name="settings-outline" size={18} color={PRISM_COLORS.textPrimary} />
          </PrismPressable>
        </View>
      </View>

      {/* Live Stage Hero Sahnesi */}
      {heroChannel ? (
        <View style={styles.heroStage}>
          <LinearGradient
            colors={['rgba(212, 175, 122, 0.14)', 'rgba(13, 14, 18, 0.96)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroTopRow}>
            <View style={styles.liveStageBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveStageBadgeText}>CANLI SAHNE</Text>
            </View>
            <Text style={styles.heroSpecs}>
              {(heroChannel.specs && heroChannel.specs.join(' · ')) || '4K · 50FPS'}
            </Text>
          </View>

          <View style={styles.heroMainRow}>
            <View style={styles.heroLogoShowcase}>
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
                {heroEpg?.nowTitle || heroChannel.epgNow || 'Canlı Yayın Akışı'}
              </Text>
              <Text style={styles.heroProgramNext} numberOfLines={1}>
                Sonraki: {heroEpg?.nextTitle || heroChannel.epgNext || 'Sürekli Yayın'}
              </Text>
            </View>
          </View>

          {/* Live EPG Timeline Bar */}
          <View style={styles.heroEpgBarWrap}>
            <View style={styles.heroEpgTrack}>
              <View
                style={[styles.heroEpgFill, { width: `${Math.round(heroProgress * 100)}%` }]}
              />
            </View>
            <Text style={styles.heroEpgPct}>%{Math.round(heroProgress * 100)}</Text>
          </View>

          {/* Hero CTAs */}
          <View style={styles.heroActions}>
            <PrismPressable
              style={styles.heroPrimaryBtn}
              onPress={() => handleOpenChannel(heroChannel)}
            >
              <Ionicons name="play" size={16} color="#000000" />
              <Text style={styles.heroPrimaryBtnText}>Yayını Aç</Text>
            </PrismPressable>

            <PrismPressable style={styles.heroSecondaryBtn} onPress={handleOpenMultiview}>
              <Ionicons name="apps-outline" size={16} color={PRISM_COLORS.titanium} />
              <Text style={styles.heroSecondaryBtnText}>4'lü Ekran</Text>
            </PrismPressable>
          </View>
        </View>
      ) : null}

      {/* Category Drawer Trigger Bar */}
      <View style={styles.drawerBar}>
        <PrismPressable style={styles.categoryTrigger} onPress={() => setDrawerOpen(true)}>
          <Ionicons name="layers-outline" size={16} color={PRISM_COLORS.titanium} />
          <Text style={styles.categoryTriggerLabel}>{activeCategoryLabel}</Text>
          <Ionicons name="chevron-up-outline" size={14} color={PRISM_COLORS.textMuted} />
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
            <Ionicons name="lock-closed" size={32} color={PRISM_COLORS.titanium} />
            <Text style={styles.lockedTitle}>{selectedCatObj.name} Kilitli</Text>
            <PrismPressable
              style={styles.heroPrimaryBtn}
              onPress={() => handleUnlock(selectedCatObj.id)}
            >
              <Text style={styles.heroPrimaryBtnText}>Face ID ile Aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flex}>
          {listHeader}
          <View style={styles.centerBox}>
            <ActivityIndicator color={PRISM_COLORS.titanium} size="large" />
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
            <BentoChannelCard
              item={item}
              isFav={favorites.includes(item.id)}
              epg={epgMap[item.id]}
              viewMode={viewMode}
              onPress={handleOpenChannel}
              onToggleFavorite={toggleFavorite}
            />
          )}
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingBottom: (nowPlaying ? 170 : 108) + insets.bottom,
          }}
          onEndReached={() => {
            if (!loadingMore && hasMore) loadPage(false);
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={PRISM_COLORS.titanium} style={{ marginVertical: 16 }} />
            ) : null
          }
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        title="Canlı TV Kategorileri"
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
  headerBlock: { gap: 14, marginBottom: 10 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
    maxWidth: '64%',
  },
  profileDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  profileName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  topRight: { flexDirection: 'row', gap: 8 },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStage: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    padding: 16,
    overflow: 'hidden',
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveStageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  liveStageBadgeText: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  heroSpecs: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroLogoShowcase: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLogoAbbr: {
    color: PRISM_COLORS.titanium,
    fontSize: 20,
    fontWeight: '800',
  },
  heroMeta: { flex: 1, gap: 3 },
  heroChannelName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  heroProgramNow: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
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
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  heroEpgFill: {
    height: '100%',
    backgroundColor: PRISM_COLORS.titanium,
    borderRadius: 3,
  },
  heroEpgPct: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '700',
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
  },
  heroPrimaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  heroPrimaryBtnText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '800',
  },
  heroSecondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  heroSecondaryBtnText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  drawerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 40,
  },
  categoryTriggerLabel: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  channelCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  listBentoCard: {
    ...BENTO_CARD_STYLE,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 10,
    gap: 12,
  },
  listLogoBox: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: { width: '100%', height: '100%' },
  logoAbbr: {
    color: PRISM_COLORS.titanium,
    fontSize: 14,
    fontWeight: '800',
  },
  listCenter: { flex: 1, gap: 4 },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  listEpgNow: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
  },
  epgMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  epgTrackFlex: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  epgTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    marginTop: 4,
  },
  epgFill: {
    height: '100%',
    backgroundColor: PRISM_COLORS.titanium,
  },
  epgRemText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  listActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickStarBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.titanium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBentoCard: {
    ...BENTO_CARD_STYLE,
    flex: 1,
    margin: 5,
    padding: 12,
    gap: 8,
  },
  gridTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  gridLogoBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', gap: 6 },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  liveChipText: {
    color: '#FCA5A5',
    fontSize: 9,
    fontWeight: '800',
  },
  specChip: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  specChipText: {
    color: PRISM_COLORS.titaniumBright,
    fontSize: 10,
    fontWeight: '800',
  },
  gridTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  gridSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
  },
  lockedCard: {
    ...BENTO_CARD_STYLE,
    margin: 20,
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  lockedTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
