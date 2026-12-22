import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { searchStreamsFTS } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';

const KIND_LABELS: Record<StreamItem['kind'], string> = {
  live: 'Canlı',
  movie: 'Film',
  series: 'Dizi',
};

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(false);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);
  const activeProfileId = usePrismStore((s) => s.activeProfileId);
  const unlockedCategoryIds = usePrismStore((s) => s.unlockedCategoryIds);

  useEffect(() => {
    const q = query.trim();
    if (!q || !activeProfileId) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const rows = await searchStreamsFTS(q, {
          profileId: activeProfileId,
          unlockedIds: unlockedCategoryIds,
          limit: 60,
        });
        setResults(rows);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, activeProfileId, unlockedCategoryIds]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: Math.max(insets.top + 12, 18) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <SpatialBackdrop />

      <View style={styles.header}>
        <Text style={styles.title}>Arama</Text>
        <PrismPressable style={styles.closeOrb} onPress={() => router.back()}>
          <Ionicons name="close" size={18} color="#FFFFFF" />
        </PrismPressable>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={PRISM_COLORS.textMuted} />
        <TextInput
          style={styles.input}
          placeholder="Ara"
          placeholderTextColor={PRISM_COLORS.textMuted}
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
        />
        {loading ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : query.length > 0 ? (
          <PrismPressable onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={PRISM_COLORS.textMuted} />
          </PrismPressable>
        ) : null}
      </View>

      {query.trim().length === 0 ? (
        <View style={styles.hintCard}>
          <Ionicons name="search" size={24} color={PRISM_COLORS.textMuted} />
          <Text style={styles.hintTitle}>Katalogda ara</Text>
          <Text style={styles.hintSub}>
            Canlı kanallar, filmler ve diziler arasında arama yapın.
          </Text>
        </View>
      ) : (
        <FlashList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.resultRow}
              onPress={() => {
                if (item.kind === 'live') {
                  setNowPlaying(item);
                  router.replace('/player');
                } else {
                  router.replace({ pathname: '/detail', params: { id: item.id } });
                }
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.resultSub} numberOfLines={1}>
                  {KIND_LABELS[item.kind]} · {item.epgNow || item.genre || item.year || 'Medya'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={PRISM_COLORS.textMuted} />
            </PrismPressable>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  closeOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    marginHorizontal: 16,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  input: {
    flex: 1,
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '400',
  },
  hintCard: {
    marginHorizontal: 16,
    paddingVertical: 40,
    alignItems: 'center',
    gap: 8,
  },
  hintTitle: { color: PRISM_COLORS.textPrimary, fontSize: 16, fontWeight: '500' },
  hintSub: { color: PRISM_COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
    gap: 12,
  },
  resultTitle: { color: PRISM_COLORS.textPrimary, fontSize: 15, fontWeight: '500' },
  resultSub: { color: PRISM_COLORS.textMuted, fontSize: 13 },
});
