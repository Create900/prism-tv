import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrismStore } from '@/store/usePrismStore';
import { searchStreamsFTS } from '@/db/database';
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
      <View style={styles.header}>
        <Text style={styles.title}>Arama</Text>
        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.inputBox}>
        <Ionicons name="search" size={18} color="rgba(255,255,255,0.55)" />
        <TextInput
          style={styles.input}
          placeholder="Kanal, film veya dizi ara..."
          placeholderTextColor="rgba(255,255,255,0.45)"
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
        />
        {loading ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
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
            <Pressable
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
            </Pressable>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#05060B' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  input: { flex: 1, color: '#FFFFFF', fontSize: 15 },
  emptyText: { color: 'rgba(255,255,255,0.55)', fontSize: 14, textAlign: 'center', marginTop: 32 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 6,
    borderRadius: 13,
    backgroundColor: '#111218',
    gap: 12,
  },
  iconWrap: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
  rowSub: { color: 'rgba(255,255,255,0.55)', fontSize: 12, marginTop: 1 },
});
