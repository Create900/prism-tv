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
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import {
  getCategoriesByKind,
  getStreamsPage,
  markStreamsDead,
} from '@/db/database';
import { scanStreamsHealth } from '@/services/streamHealthChecker';
import { fetchXtreamShortEpg } from '@/providers/xtreamAdapter';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, ShortEpgInfo, StreamItem } from '@/types/iptv';
import { useTabletLayout } from '@/utils/responsive';

const PAGE_SIZE = 120;

type EpgFilter = 'all' | 'fav' | 'spor' | 'sinema';

const FILTER_TABS: Array<{ key: EpgFilter; label: string }> = [
  { key: 'all', label: 'Tümü' },
  { key: 'fav', label: 'Favoriler' },
  { key: 'spor', label: 'Spor' },
  { key: 'sinema', label: 'Sinema' },
];

function getMonogram(name: string): string {
  const clean = name.replace(/\b(HD|FHD|UHD|4K|TR)\b/gi, '').replace(/[^A-Za-z0-9]/g, '');
  return (clean.slice(0, 4) || 'TV').toUpperCase();
}

interface EpgCardProps {
  item: StreamItem;
  epg?: ShortEpgInfo;
  onPress: (item: StreamItem) => void;
  onLongPress: (item: StreamItem) => void;
}

const EpgChannelCard = React.memo(function EpgChannelCard({
  item,
  epg,
  onPress,
  onLongPress,
}: EpgCardProps) {
  const [imgErr, setImgErr] = useState(false);
  useEffect(() => {
    setImgErr(false);
  }, [item.id, item.logoUrl]);
  const programTitle = epg?.nowTitle || item.epgNow || 'Canlı Yayın';
  const progress = Math.max(0.08, Math.min(1, epg?.progress ?? item.epgProgress ?? 0.55));
  const timeRange = item.durationLabel || 'Canlı Akış';

  return (
    <PrismPressable
      style={styles.epgCard}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress(item)}
      accessibilityLabel={`${item.name}, ${programTitle}`}
    >
      <View style={styles.cardTopRow}>
        <View style={styles.logoBox}>
          {item.logoUrl && !imgErr ? (
            <Image
              source={{ uri: item.logoUrl }}
              style={styles.logoImg}
              contentFit="contain"
              onError={() => setImgErr(true)}
            />
          ) : (
            <Text style={styles.monogram} numberOfLines={1}>
              {getMonogram(item.name)}
            </Text>
          )}
        </View>
        <View style={styles.liveDot} />
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.channelName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.programName} numberOfLines={1}>
          {programTitle}
        </Text>
      </View>

      <View style={styles.cardFooter}>
        <Text style={styles.timeText} numberOfLines={1}>
          {timeRange}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>
    </PrismPressable>
  );
});

export default function LiveTvScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    catalogVersion,
    favorites,
    unlockedCategoryIds,
    userAgent,
    setNowPlaying,
    toggleFavorite,
    bumpCatalogVersion,
  } = usePrismStore();

  const { isTablet } = useTabletLayout();
  const numCols = isTablet ? 3 : 2;
  const [scanningDead, setScanningDead] = useState(false);

  const [filter, setFilter] = useState<EpgFilter>('all');
  const [cats, setCats] = useState<Category[]>([]);
  const [channels, setChannels] = useState<StreamItem[]>([]);
  const [epgMap, setEpgMap] = useState<Record<string, ShortEpgInfo>>({});
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);
  const requestSeqRef = useRef(0);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? null,
    [profiles, activeProfileId]
  );

  useEffect(() => {
    setEpgMap({});
    if (!activeProfileId) return;
    getCategoriesByKind(activeProfileId, 'live', false).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

  const loadChannels = useCallback(
    async (reset: boolean) => {
      if (!activeProfileId) {
        setChannels([]);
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
          kind: 'live',
          onlyFavorites: filter === 'fav',
          unlockedIds: unlockedCategoryIds,
          limit: PAGE_SIZE,
          offset: offsetRef.current,
        });
        if (reqId !== requestSeqRef.current) return;
        offsetRef.current += page.length;
        setHasMore(page.length >= PAGE_SIZE);
        setChannels((prev) => (reset ? page : [...prev, ...page]));
      } catch {
        if (reset && reqId === requestSeqRef.current) setChannels([]);
      } finally {
        if (reqId === requestSeqRef.current) {
          fetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [activeProfileId, filter, unlockedCategoryIds, hasMore]
  );

  useEffect(() => {
    loadChannels(true);
  }, [activeProfileId, filter, catalogVersion, unlockedCategoryIds]);

  // Enrich visible Xtream channels with short EPG
  useEffect(() => {
    if (!activeProfile || activeProfile.type !== 'xtream' || channels.length === 0) return;
    let cancelled = false;
    const targets = channels.slice(0, 12).filter((c) => c.remoteId && !epgMap[c.id]);
    targets.forEach((ch) => {
      fetchXtreamShortEpg(activeProfile, ch.remoteId!)
        .then((info) => {
          if (!cancelled && info) {
            setEpgMap((prev) => ({ ...prev, [ch.id]: info }));
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [channels, activeProfile]);

  const catNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of cats) map[c.id] = c.name;
    return map;
  }, [cats]);

  const filteredChannels = useMemo(() => {
    if (filter === 'all' || filter === 'fav') return channels;
    const rx =
      filter === 'spor'
        ? /\b(spor|sport|bein|s sport|tivibu|nba|f1|euro|trt spor|a spor)\b/i
        : /\b(sinema|film|movie|cinema|dizi|fx|hbo|belgesel|tv1000)\b/i;
    return channels.filter((ch) => {
      const catName = catNameById[ch.categoryId] || '';
      return rx.test(ch.name) || rx.test(catName) || rx.test(ch.genre || '');
    });
  }, [channels, filter, catNameById]);

  const handlePlay = useCallback(
    (item: StreamItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setNowPlaying(item, { playlist: filteredChannels });
      router.push('/player');
    },
    [filteredChannels, setNowPlaying, router]
  );

  const handleToggleFav = useCallback(
    (item: StreamItem) => {
      Haptics.selectionAsync().catch(() => {});
      toggleFavorite(item.id);
    },
    [toggleFavorite]
  );

  const handleQuickScanDead = useCallback(async () => {
    if (scanningDead || filteredChannels.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    setScanningDead(true);
    try {
      const targets = filteredChannels.slice(0, 50);
      const res = await scanStreamsHealth({
        streams: targets,
        userAgent,
        concurrency: 6,
      });
      if (res.deadIds.length === 0) {
        Alert.alert('Tarama Tamamlandı', `${res.total} kanalın tamamı erişilebilir.`);
        return;
      }
      Alert.alert(
        'Ölü Kanallar Tespit Edildi',
        `${res.total} kanal tarandı, ${res.deadIds.length} ölü yayın bulundu. Gizlensin mi?`,
        [
          { text: 'Vazgeç', style: 'cancel' },
          {
            text: `Gizle (${res.deadIds.length})`,
            style: 'destructive',
            onPress: async () => {
              await markStreamsDead(res.deadIds, true);
              bumpCatalogVersion();
            },
          },
        ]
      );
    } finally {
      setScanningDead(false);
    }
  }, [scanningDead, filteredChannels, userAgent, bumpCatalogVersion]);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.largeTitle}>Canlı TV</Text>
          {filteredChannels.length > 0 ? (
            <PrismPressable
              onPress={handleQuickScanDead}
              accessibilityLabel="Ölü kanalları tara"
              disabled={scanningDead}
            >
              <LiquidGlassSurface style={styles.scanBtn} interactive>
                {scanningDead ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <PrismIcon name="speedometer" size={16} color="#FFFFFF" />
                )}
              </LiquidGlassSurface>
            </PrismPressable>
          ) : null}
        </View>

        <LiquidGlassSurface style={styles.segmentedWrap} tintColor="rgba(28, 28, 30, 0.65)">
          <View style={styles.segmentedRow}>
            {FILTER_TABS.map((tab) => {
              const selected = filter === tab.key;
              return (
                <PrismPressable
                  key={tab.key}
                  style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setFilter(tab.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[styles.segmentLabel, selected && styles.segmentLabelActive]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </PrismPressable>
              );
            })}
          </View>
        </LiquidGlassSurface>
      </View>

      {loading && filteredChannels.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" size="small" />
        </View>
      ) : filteredChannels.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>
            {filter === 'fav' ? 'Henüz favori kanal yok' : 'Kanal bulunamadı'}
          </Text>
          <Text style={styles.emptySub}>
            {filter === 'fav'
              ? 'Kanallara uzun basarak favorilere ekleyebilirsiniz.'
              : 'Farklı bir kategori seçin veya Ayarlar’dan listenizi yenileyin.'}
          </Text>
        </View>
      ) : (
        <FlashList
          key={`live-cols-${numCols}`}
          data={filteredChannels}
          numColumns={numCols}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, isTablet && { paddingBottom: 32 }]}
          onEndReached={() => {
            if (filter === 'all' || filter === 'fav') loadChannels(false);
          }}
          onEndReachedThreshold={0.4}
          renderItem={({ item, index }) => (
            <View
              style={[
                styles.gridCell,
                isTablet
                  ? { paddingHorizontal: 5 }
                  : index % 2 === 0
                    ? styles.gridCellLeft
                    : styles.gridCellRight,
              ]}
            >
              <EpgChannelCard
                item={item}
                epg={epgMap[item.id]}
                onPress={handlePlay}
                onLongPress={handleToggleFav}
              />
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 12,
  },
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: PRISM_COLORS.textPrimary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scanBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedWrap: {
    borderRadius: 9999,
    padding: 4,
  },
  segmentedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  segmentLabelActive: {
    color: PRISM_COLORS.textPrimary,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 150,
  },
  gridCell: {
    flex: 1,
    marginBottom: 12,
  },
  gridCellLeft: {
    paddingRight: 6,
  },
  gridCellRight: {
    paddingLeft: 6,
  },
  epgCard: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 12,
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 134,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: {
    width: 26,
    height: 26,
  },
  monogram: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  cardBody: {
    gap: 2,
  },
  channelName: {
    fontSize: 13,
    fontWeight: '600',
    color: PRISM_COLORS.textPrimary,
  },
  programName: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
  },
  cardFooter: {
    gap: 5,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: '100%',
    height: 2,
    borderRadius: 1,
    backgroundColor: PRISM_COLORS.bentoPressed,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 90,
    gap: 6,
  },
  emptyTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
