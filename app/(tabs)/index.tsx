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

function EpgProgressRing({ progress }: { progress: number }) {
  const pct = Math.max(0.05, Math.min(1, progress));
  const deg = Math.round(pct * 360);
  const rightDeg = Math.min(deg, 180);
  const leftDeg = Math.max(0, deg - 180);

  return (
    <View style={styles.ringWrap}>
      <View style={styles.ringTrack} />
      <View style={styles.ringHalfRight}>
        <View
          style={[
            styles.ringArcRight,
            { transform: [{ rotate: `${rightDeg - 180}deg` }] },
          ]}
        />
      </View>
      {leftDeg > 0 ? (
        <View style={styles.ringHalfLeft}>
          <View
            style={[
              styles.ringArcLeft,
              { transform: [{ rotate: `${leftDeg - 180}deg` }] },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

interface ChannelRowProps {
  item: StreamItem;
  index: number;
  isFav: boolean;
  epg?: ShortEpgInfo;
  viewMode: 'list' | 'grid';
  onPress: (item: StreamItem) => void;
  onToggleFavorite: (id: string) => void;
}

const ChannelRow = React.memo(function ChannelRow({
  item,
  index,
  isFav,
  epg,
  viewMode,
  onPress,
  onToggleFavorite,
}: ChannelRowProps) {
  const abbr = item.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV';
  const quality = extractQualityLabel(item.name) || item.specs?.[0] || null;
  const epgTitle = epg?.nowTitle || item.epgNow || 'Canlı yayın akışı';
  const progress = epg?.progress ?? item.epgProgress ?? 0.45;
  const chNum = String(index + 1).padStart(2, '0');

  if (viewMode === 'grid') {
    const colIndex = index % 3;
    return (
      <View
        style={[
          styles.gridCellWrap,
          colIndex === 0 && styles.gridColLeft,
          colIndex === 1 && styles.gridColMid,
          colIndex === 2 && styles.gridColRight,
        ]}
      >
        <PrismPressable style={styles.gridTile} onPress={() => onPress(item)}>
          <View style={styles.gridTopRow}>
            <Text style={styles.gridNum}>{chNum}</Text>
            <PrismPressable
              style={styles.gridStarBtn}
              onPress={() => onToggleFavorite(item.id)}
              accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            >
              <Ionicons
                name={isFav ? 'star' : 'star-outline'}
                size={13}
                color={isFav ? '#FFFFFF' : PRISM_COLORS.textMuted}
              />
            </PrismPressable>
          </View>

          <View style={styles.gridLogoBox}>
            {item.logoUrl ? (
              <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="contain" />
            ) : (
              <Text style={styles.logoAbbr}>{abbr}</Text>
            )}
          </View>

          <Text style={styles.gridTitle} numberOfLines={1}>
            {item.name}
          </Text>

          <View style={styles.gridProgressTrack}>
            <View style={[styles.gridProgressFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
        </PrismPressable>
      </View>
    );
  }

  return (
    <PrismPressable style={styles.epgRow} onPress={() => onPress(item)}>
      <Text style={styles.epgIndex}>{chNum}</Text>

      <View style={styles.epgLogoBox}>
        {item.logoUrl ? (
          <Image source={{ uri: item.logoUrl }} style={styles.logoImg} contentFit="contain" />
        ) : (
          <Text style={styles.logoAbbr}>{abbr}</Text>
        )}
      </View>

      <View style={styles.epgCenter}>
        <View style={styles.epgTitleRow}>
          <Text style={styles.epgChannelName} numberOfLines={1}>
            {item.name}
          </Text>
          {quality ? (
            <View style={styles.qualityBadge}>
              <Text style={styles.qualityText}>{quality}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.epgProgramNow} numberOfLines={1}>
          {epgTitle}
        </Text>
      </View>

      <View style={styles.epgRight}>
        <View style={styles.epgTimeCol}>
          <EpgProgressRing progress={progress} />
          <Text style={styles.epgRemText}>{getRemainingLabel(progress)}</Text>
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
    const targets = channels.slice(0, 12).filter((c) => c.remoteId && !epgMap[c.id]);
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

  const quickStripChannels = useMemo(() => {
    const favChannels = channels.filter((c) => favorites.includes(c.id));
    if (favChannels.length > 0) return favChannels.slice(0, 14);
    return channels.slice(0, 12);
  }, [channels, favorites]);

  const quickCats = useMemo(() => cats.slice(0, 6), [cats]);

  const listHeader = (
    <View style={[styles.headerBlock, { paddingTop: insets.top + 10 }]}>
      {/* Compact Broadcast Status Header */}
      <View style={styles.topStatusRow}>
        <View style={styles.titleCluster}>
          <Text style={styles.pageTitle}>Canlı TV</Text>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>
              {activeProfile?.name || 'PrismTV'} · {channels.length} kanal
            </Text>
          </View>
        </View>

        <View style={styles.topActions}>
          <PrismPressable
            style={styles.iconPill}
            onPress={handleOpenMultiview}
            accessibilityLabel="4'lü ekran"
          >
            <Ionicons name="apps-outline" size={17} color="#FFFFFF" />
          </PrismPressable>

          <PrismPressable
            style={styles.iconPill}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setViewMode((m) => (m === 'list' ? 'grid' : 'list'));
            }}
            accessibilityLabel={viewMode === 'list' ? '3lü logo ızgarası' : 'EPG liste görünümü'}
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={17}
              color="#FFFFFF"
            />
          </PrismPressable>

          <PrismPressable
            style={styles.iconPill}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Ayarlar"
          >
            <Ionicons name="settings-outline" size={17} color="#FFFFFF" />
          </PrismPressable>
        </View>
      </View>

      {/* Quick Group Filter Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterBar}
      >
        <PrismPressable
          style={[styles.filterChip, selectedCat === 'all' && styles.filterChipActive]}
          onPress={() => setSelectedCat('all')}
        >
          <Text style={[styles.filterChipText, selectedCat === 'all' && styles.filterChipTextActive]}>
            Tümü
          </Text>
        </PrismPressable>

        <PrismPressable
          style={[styles.filterChip, selectedCat === 'favs' && styles.filterChipActive]}
          onPress={() => setSelectedCat('favs')}
        >
          <Text style={[styles.filterChipText, selectedCat === 'favs' && styles.filterChipTextActive]}>
            Favoriler ({favorites.length})
          </Text>
        </PrismPressable>

        {quickCats.map((c) => {
          const active = selectedCat === c.id;
          return (
            <PrismPressable
              key={c.id}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setSelectedCat(c.id)}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]} numberOfLines={1}>
                {c.name}
              </Text>
            </PrismPressable>
          );
        })}

        <PrismPressable style={styles.filterMoreChip} onPress={() => setDrawerOpen(true)}>
          <Ionicons name="options-outline" size={14} color="#FFFFFF" />
          <Text style={styles.filterChipText}>Gruplar</Text>
        </PrismPressable>
      </ScrollView>

      {/* Favorite / Quick-Access Channel Icon Strip */}
      {quickStripChannels.length > 0 ? (
        <View style={styles.stripSection}>
          <Text style={styles.stripLabel}>
            {favorites.some((id) => channels.some((c) => c.id === id))
              ? 'Favori Kanallar'
              : 'Hızlı Erişim'}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stripScroll}
          >
            {quickStripChannels.map((ch) => {
              const abbr = ch.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV';
              const isPlayingNow = nowPlaying?.id === ch.id;
              return (
                <PrismPressable
                  key={`strip_${ch.id}`}
                  style={styles.stripItem}
                  onPress={() => handleOpenChannel(ch)}
                >
                  <View style={[styles.stripLogoRing, isPlayingNow && styles.stripLogoRingActive]}>
                    <View style={styles.stripLogoBox}>
                      {ch.logoUrl ? (
                        <Image source={{ uri: ch.logoUrl }} style={styles.stripLogoImg} contentFit="contain" />
                      ) : (
                        <Text style={styles.stripLogoAbbr}>{abbr}</Text>
                      )}
                    </View>
                  </View>
                  <Text style={styles.stripName} numberOfLines={1}>
                    {ch.name}
                  </Text>
                </PrismPressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.epgSectionHeader}>
        <Text style={styles.stripLabel}>Yayın Rehberi</Text>
        <Text style={styles.epgModeLabel}>{viewMode === 'list' ? 'EPG Liste' : '3x3 Izgara'}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <SpatialBackdrop />

      {isLocked && selectedCatObj ? (
        <View style={styles.flexOne}>
          {listHeader}
          <View style={styles.lockedCard}>
            <Ionicons name="lock-closed" size={26} color="#FFFFFF" />
            <Text style={styles.lockedTitle}>{selectedCatObj.name}</Text>
            <Text style={styles.lockedSub}>Bu kategori Face ID korumalıdır.</Text>
            <PrismPressable style={styles.unlockBtn} onPress={() => handleUnlock(selectedCatObj.id)}>
              <Text style={styles.unlockBtnText}>Kilidi aç</Text>
            </PrismPressable>
          </View>
        </View>
      ) : loading ? (
        <View style={styles.flexOne}>
          {listHeader}
          <View style={styles.center}>
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        </View>
      ) : (
        <FlashList
          key={viewMode}
          data={channels}
          numColumns={viewMode === 'grid' ? 3 : 1}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingBottom: (nowPlaying ? 154 : 92) + insets.bottom,
          }}
          onEndReached={() => {
            if (hasMore && !loadingMore) loadPage(false);
          }}
          onEndReachedThreshold={0.45}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 20 }} /> : null
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Bu grupta kanal bulunamadı.</Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <ChannelRow
              item={item}
              index={index}
              isFav={favorites.includes(item.id)}
              epg={epgMap[item.id]}
              viewMode={viewMode}
              onPress={handleOpenChannel}
              onToggleFavorite={toggleFavorite}
            />
          )}
        />
      )}

      <BentoBottomSheet
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Canlı TV Grupları"
        categories={cats}
        selectedId={selectedCat === 'all' || selectedCat === 'favs' ? null : selectedCat}
        favoritesOnly={selectedCat === 'favs'}
        favoritesCount={favorites.length}
        unlockedIds={unlockedCategoryIds}
        onSelectAll={() => {
          setSelectedCat('all');
          setDrawerOpen(false);
        }}
        onSelectFavorites={() => {
          setSelectedCat('favs');
          setDrawerOpen(false);
        }}
        onSelectCategory={(cat) => {
          setSelectedCat(cat.id);
          setDrawerOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  flexOne: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerBlock: { paddingBottom: 4 },
  topStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  titleCluster: {
    flex: 1,
    gap: 3,
  },
  pageTitle: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  liveBadgeText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 8,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  filterChipText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#000000',
  },
  filterMoreChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stripSection: {
    marginBottom: 14,
    gap: 8,
  },
  stripLabel: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    paddingHorizontal: 16,
  },
  stripScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  stripItem: {
    width: 60,
    alignItems: 'center',
    gap: 5,
  },
  stripLogoRing: {
    width: 56,
    height: 56,
    borderRadius: 16,
    padding: 2,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: PRISM_COLORS.bentoBase,
  },
  stripLogoRingActive: {
    borderColor: '#FFFFFF',
  },
  stripLogoBox: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 4,
  },
  stripLogoImg: {
    width: '100%',
    height: '100%',
  },
  stripLogoAbbr: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  stripName: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  epgSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 16,
    paddingBottom: 6,
  },
  epgModeLabel: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  epgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  epgIndex: {
    width: 24,
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  epgLogoBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 4,
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  logoAbbr: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  epgCenter: {
    flex: 1,
    gap: 3,
  },
  epgTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  epgChannelName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  qualityBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  qualityText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  epgProgramNow: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
  },
  epgRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  epgTimeCol: {
    alignItems: 'center',
    gap: 2,
  },
  ringWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringTrack: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  ringHalfRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 12,
    height: 24,
    overflow: 'hidden',
  },
  ringArcRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderLeftColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  ringHalfLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 12,
    height: 24,
    overflow: 'hidden',
  },
  ringArcLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRightColor: 'transparent',
    borderTopColor: 'transparent',
  },
  epgRemText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  starBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCellWrap: {
    flex: 1,
    marginBottom: 10,
  },
  gridColLeft: { paddingLeft: 16, paddingRight: 4 },
  gridColMid: { paddingHorizontal: 5 },
  gridColRight: { paddingLeft: 4, paddingRight: 16 },
  gridTile: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
    padding: 10,
    gap: 8,
  },
  gridTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gridNum: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  gridStarBtn: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridLogoBox: {
    height: 46,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  gridTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  gridProgressTrack: {
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  gridProgressFill: {
    height: 2,
    backgroundColor: '#FFFFFF',
  },
  lockedCard: {
    margin: 16,
    padding: 24,
    borderRadius: 16,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    gap: 10,
  },
  lockedTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
  lockedSub: { color: PRISM_COLORS.textSecondary, fontSize: 14 },
  unlockBtn: {
    marginTop: 6,
    height: 44,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockBtnText: { color: '#000000', fontSize: 15, fontWeight: '600' },
  emptyBox: { padding: 32, alignItems: 'center' },
  emptyText: { color: PRISM_COLORS.textMuted, fontSize: 14 },
});
