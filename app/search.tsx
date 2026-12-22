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
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { searchStreamsFTS } from '@/db/database';
import { PRISM_CARD_STYLE, PRISM_COLORS, PRISM_CRYSTAL_FACET_BORDER } from '@/theme/prismTheme';
import { StreamItem } from '@/types/iptv';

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
      style={[styles.root, { paddingTop: Math.max(insets.top + 8, 18) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <SpatialBackdrop />
      <View style={styles.header}>
        <Text style={styles.title}>Arama</Text>
        <PrismPressable onPress={() => router.back()} accessibilityLabel="Aramayı kapat">
          <LiquidGlassSurface style={styles.closeBtn} interactive>
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </LiquidGlassSurface>
        </PrismPressable>
      </View>

      <View style={styles.inputBox}>
        <Ionicons name="search" size={18} color="#FFFFFF" />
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
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : query.length > 0 ? (
          <PrismPressable onPress={() => setQuery('')} accessibilityLabel="Temizle">
            <Ionicons name="close-circle" size={18} color={PRISM_COLORS.textSecondary} />
          </PrismPressable>
        ) : null}
      </View>

      {query.trim().length > 0 && !loading && results.length === 0 ? (
        <Text style={styles.emptyText}>“{query}” için sonuç bulunamadı.</Text>
      ) : (
        <FlashList
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 + insets.bottom }}
          renderItem={({ item }) => (
            <PrismPressable
              style={styles.row}
              onPress={() => {
                if (item.kind === 'live') {
                  setNowPlaying(item);
                  router.push('/player');
                } else {
                  router.push({ pathname: '/detail', params: { id: item.id } });
                }
              }}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={item.kind === 'live' ? 'tv' : item.kind === 'movie' ? 'film' : 'albums'}
                  size={16}
                  color="#FFFFFF"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {item.kind === 'live' ? 'Canlı TV' : item.kind === 'movie' ? 'Film' : 'Dizi'}
                  {item.rating ? ` · IMDb ${item.rating}` : ''}
                </Text>
              </View>
              <Ionicons name="play" size={14} color="rgba(255,255,255,0.6)" />
            </PrismPressable>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, marginBottom: 12 },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  closeBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 16,
    ...PRISM_CARD_STYLE,
  },
  input: { flex: 1, color: PRISM_COLORS.textPrimary, fontSize: 15 },
  emptyText: { color: PRISM_COLORS.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 32 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 8,
    borderRadius: 15,
    ...PRISM_CARD_STYLE,
    gap: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { color: PRISM_COLORS.textPrimary, fontSize: 14.5, fontWeight: '700' },
  rowSub: { color: PRISM_COLORS.textSecondary, fontSize: 12, marginTop: 1 },
});
