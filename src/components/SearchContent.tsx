import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getPref, searchStreamsFTS, setPref } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';

type SearchFilter = 'all' | 'live' | 'movie' | 'series';

const FILTER_PILLS: Array<{ key: SearchFilter; label: string }> = [
  { key: 'all', label: 'Tümü' },
  { key: 'live', label: 'Canlı TV' },
  { key: 'movie', label: 'Filmler' },
  { key: 'series', label: 'Diziler' },
];

export interface SearchContentProps {
  isTab?: boolean;
}

export function SearchContent({ isTab = false }: SearchContentProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [results, setResults] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(false);
  const searchSeqRef = useRef(0);

  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);
  const activeProfileId = usePrismStore((s) => s.activeProfileId);
  const unlockedCategoryIds = usePrismStore((s) => s.unlockedCategoryIds);

  useEffect(() => {
    getPref('recentSearches', '[]')
      .then((raw) => {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentQueries(parsed.filter((x): x is string => typeof x === 'string'));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q || !activeProfileId) {
      searchSeqRef.current++;
      setResults([]);
      setLoading(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const rows = await searchStreamsFTS(q, {
          profileId: activeProfileId,
          unlockedIds: unlockedCategoryIds,
          limit: 60,
        });
        if (seq !== searchSeqRef.current) return;
        setResults(rows);
      } catch {
        if (seq === searchSeqRef.current) setResults([]);
      } finally {
        if (seq === searchSeqRef.current) setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, activeProfileId, unlockedCategoryIds]);

  const filteredResults = useMemo(() => {
    if (filter === 'all') return results;
    return results.filter((r) => r.kind === filter);
  }, [results, filter]);

  const liveResults = useMemo(
    () => filteredResults.filter((r) => r.kind === 'live'),
    [filteredResults]
  );

  const vodResults = useMemo(
    () => filteredResults.filter((r) => r.kind === 'movie' || r.kind === 'series'),
    [filteredResults]
  );

  const recordSearch = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setRecentQueries((prev) => {
      const next = [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, 6);
      setPref('recentSearches', JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header: Liquid Glass Search Capsule + Vazgeç + Filter Pills */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 20) }]}>
        <View style={styles.searchRow}>
          <LiquidGlassSurface style={styles.searchCapsule} tintColor="rgba(22, 22, 24, 0.72)">
            <View style={styles.searchInner}>
              <PrismIcon name="magnifyingglass" size={16} color={PRISM_COLORS.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => recordSearch(query)}
                placeholder="Kanal, film veya dizi ara"
                placeholderTextColor={PRISM_COLORS.textSecondary}
                style={styles.searchInput}
                autoFocus={!isTab}
                autoCorrect={false}
                returnKeyType="search"
              />
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : query.length > 0 ? (
                <PrismPressable
                  style={styles.clearBtn}
                  onPress={() => setQuery('')}
                  accessibilityLabel="Aramayı temizle"
                >
                  <PrismIcon name="xmark" size={11} color="#FFFFFF" weight="semibold" />
                </PrismPressable>
              ) : null}
            </View>
          </LiquidGlassSurface>

          {!isTab ? (
            <PrismPressable onPress={() => router.back()}>
              <Text style={styles.cancelText}>Vazgeç</Text>
            </PrismPressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_PILLS.map((pill) => {
            const active = filter === pill.key;
            return (
              <PrismPressable
                key={pill.key}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setFilter(pill.key);
                }}
              >
                {active ? (
                  <View style={styles.filterPillActive}>
                    <Text style={styles.filterLabelActive}>{pill.label}</Text>
                  </View>
                ) : (
                  <LiquidGlassSurface
                    style={styles.filterPillGlass}
                    tintColor="rgba(22, 22, 24, 0.65)"
                  >
                    <Text style={styles.filterLabel}>{pill.label}</Text>
                  </LiquidGlassSurface>
                )}
              </PrismPressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={[
          styles.bodyContent,
          {
            paddingBottom: isTab
              ? Math.max(insets.bottom + 110, 124)
              : Math.max(insets.bottom + 32, 48),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Removable Son Aramalar Glass Chips */}
        {recentQueries.length > 0 && query.trim().length === 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionCaption}>SON ARAMALAR</Text>
            <View style={styles.recentWrap}>
              {recentQueries.map((item) => (
                <LiquidGlassSurface
                  key={item}
                  style={styles.recentChip}
                  tintColor="rgba(22, 22, 24, 0.65)"
                >
                  <View style={styles.recentChipInner}>
                    <PrismPressable onPress={() => setQuery(item)}>
                      <Text style={styles.recentChipText}>{item}</Text>
                    </PrismPressable>
                    <PrismPressable
                      onPress={() =>
                        setRecentQueries((prev) => {
                          const next = prev.filter((q) => q !== item);
                          setPref('recentSearches', JSON.stringify(next)).catch(() => {});
                          return next;
                        })
                      }
                      accessibilityLabel={`${item} aramasını kaldır`}
                    >
                      <PrismIcon name="xmark" size={12} color={PRISM_COLORS.textSecondary} />
                    </PrismPressable>
                  </View>
                </LiquidGlassSurface>
              ))}
            </View>
          </View>
        ) : null}

        {query.trim().length === 0 ? (
          <View style={styles.emptyBox}>
            <PrismIcon name="magnifyingglass" size={26} color={PRISM_COLORS.textSecondary} />
            <Text style={styles.emptyTitle}>Katalogda ara</Text>
            <Text style={styles.emptySub}>
              Canlı kanallar, filmler ve diziler arasında Türkçe FTS5 ile anında arama yapın.
            </Text>
          </View>
        ) : !loading && filteredResults.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Sonuç bulunamadı</Text>
            <Text style={styles.emptySub}>
              "{query}" için eşleşen kanal, film veya dizi bulunamadı.
            </Text>
          </View>
        ) : (
          <>
            {/* Canlı Kanallar (2-Column Compact EPG Cards) */}
            {liveResults.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Canlı Kanallar</Text>
                <View style={styles.liveGrid}>
                  {liveResults.map((ch) => (
                    <PrismPressable
                      key={ch.id}
                      style={styles.liveCard}
                      onPress={() => {
                        recordSearch(query);
                        setNowPlaying(ch, { playlist: liveResults });
                        router.push('/player');
                      }}
                    >
                      <View style={styles.liveTop}>
                        <View style={styles.liveBadge}>
                          <Text style={styles.liveBadgeText} numberOfLines={1}>
                            {ch.name.slice(0, 8)}
                          </Text>
                        </View>
                        <View style={styles.liveDot} />
                      </View>
                      <View style={styles.liveMeta}>
                        <Text style={styles.liveName} numberOfLines={1}>
                          {ch.name}
                        </Text>
                        <Text style={styles.liveSub} numberOfLines={1}>
                          {ch.epgNow || 'Canlı Yayın'}
                        </Text>
                      </View>
                      <View style={styles.liveTrack}>
                        <View style={styles.liveFill} />
                      </View>
                    </PrismPressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Filmler & Diziler (3-Column 2:3 Poster Grid) */}
            {vodResults.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Filmler & Diziler</Text>
                <View style={styles.vodGrid}>
                  {vodResults.map((item) => (
                    <PrismPressable
                      key={item.id}
                      style={styles.vodCard}
                      onPress={() => {
                        recordSearch(query);
                        router.push({ pathname: '/detail', params: { streamId: item.id, kind: item.kind } });
                      }}
                    >
                      <View style={styles.vodPoster}>
                        {item.logoUrl || item.backdropUrl ? (
                          <Image
                            source={{ uri: item.logoUrl || item.backdropUrl }}
                            style={styles.vodPosterImg}
                            contentFit="cover"
                          />
                        ) : null}
                      </View>
                      <Text style={styles.vodTitle} numberOfLines={1}>
                        {item.name}
                      </Text>
                    </PrismPressable>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchCapsule: {
    flex: 1,
    borderRadius: 9999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    padding: 0,
  },
  clearBtn: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  filterRow: {
    gap: 8,
  },
  filterPillActive: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
  },
  filterLabelActive: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '600',
  },
  filterPillGlass: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  filterLabel: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  bodyScroll: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 24,
  },
  section: {
    gap: 12,
  },
  sectionCaption: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: PRISM_COLORS.textSecondary,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: '#FFFFFF',
  },
  recentWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  recentChip: {
    borderRadius: 9999,
    paddingLeft: 12,
    paddingRight: 9,
    paddingVertical: 7,
  },
  recentChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  liveGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  liveCard: {
    width: '48%',
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    justifyContent: 'space-between',
  },
  liveTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveBadge: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: '80%',
  },
  liveBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PRISM_COLORS.liveRed,
  },
  liveMeta: {
    gap: 2,
  },
  liveName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  liveSub: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
  },
  liveTrack: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
  },
  liveFill: {
    width: '62%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  vodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  vodCard: {
    width: '31%',
    gap: 5,
  },
  vodPoster: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
  },
  vodPosterImg: {
    width: '100%',
    height: '100%',
  },
  vodTitle: {
    fontSize: 12,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
});
