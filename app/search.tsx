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
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';

const KIND_LABELS: Record<StreamItem['kind'], string> = {
  live: 'CANLI',
  movie: 'FİLM',
  series: 'DİZİ',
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
      style={[styles.root, { paddingTop: Math.max(insets.top + 10, 18) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <SpatialBackdrop />

      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>HIZLI KEŞİF</Text>
          <Text style={styles.title}>Arama</Text>
        </View>
        <PrismPressable style={styles.closeOrb} onPress={() => router.back()}>
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </PrismPressable>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={PRISM_COLORS.titanium} />
        <TextInput
          style={styles.input}
          placeholder="Kanal, film veya dizi ara..."
          placeholderTextColor={PRISM_COLORS.textMuted}
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
        />
        {loading ? (
          <ActivityIndicator size="small" color={PRISM_COLORS.titanium} />
        ) : query.length > 0 ? (
          <PrismPressable onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={PRISM_COLORS.textMuted} />
          </PrismPressable>
        ) : null}
      </View>

      {query.trim().length === 0 ? (
        <View style={styles.hintCard}>
          <Ionicons name="sparkles-outline" size={26} color={PRISM_COLORS.titanium} />
          <Text style={styles.hintTitle}>Tüm Katalogda Anlık Arama</Text>
          <Text style={styles.hintSub}>
            Canlı kanallar, 4K filmler ve diziler arasında saniyeler içinde arama yapın.
          </Text>
        </View>
      ) : (
        <FlashList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.resultCard}
              onPress={() => {
                if (item.kind === 'live') {
                  setNowPlaying(item);
                  router.replace('/player');
                } else {
                  router.replace({ pathname: '/detail', params: { id: item.id } });
                }
              }}
            >
              <View style={styles.kindBadge}>
                <Text style={styles.kindText}>{KIND_LABELS[item.kind]}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.resultSub} numberOfLines={1}>
                  {item.epgNow || item.genre || item.year || 'Medya'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={PRISM_COLORS.titanium} />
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
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  kicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 26, fontWeight: '800' },
  closeOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    marginHorizontal: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: 50,
    gap: 10,
  },
  input: {
    flex: 1,
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  hintCard: {
    ...BENTO_CARD_STYLE,
    marginHorizontal: 14,
    padding: 26,
    alignItems: 'center',
    gap: 8,
  },
  hintTitle: { color: PRISM_COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  hintSub: { color: PRISM_COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  resultCard: {
    ...BENTO_CARD_STYLE,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  kindBadge: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  kindText: { color: PRISM_COLORS.titaniumBright, fontSize: 10, fontWeight: '800' },
  resultTitle: { color: PRISM_COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  resultSub: { color: PRISM_COLORS.textMuted, fontSize: 12 },
});
