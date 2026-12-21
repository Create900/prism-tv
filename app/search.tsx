import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { usePrismStore } from '@/store/usePrismStore';

export default function SearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const streams = usePrismStore((s) => s.streams);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return streams.slice(0, 10);
    return streams.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.genre || '').toLowerCase().includes(q) ||
        (s.epgNow || '').toLowerCase().includes(q)
    );
  }, [query, streams]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Hızlı Arama (FTS5)</Text>
        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.inputBox}>
        <Ionicons name="search" size={18} color="rgba(255,255,255,0.55)" />
        <TextInput
          style={styles.input}
          placeholder="Kanal, maç, film veya dizi ara..."
          placeholderTextColor="rgba(255,255,255,0.45)"
          value={query}
          onChangeText={setQuery}
          autoFocus
        />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
        <View style={styles.card}>
          {results.map((item) => (
            <Pressable
              key={item.id}
              style={styles.row}
              onPress={() => {
                if (item.kind === 'live') {
                  setNowPlaying(item);
                  router.replace('/player');
                } else {
                  router.replace({ pathname: '/detail', params: { id: item.id } });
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
                  {item.kind === 'live' ? 'Canlı TV' : item.kind === 'movie' ? 'Film' : 'Dizi'} ·{' '}
                  {item.epgNow || item.genre || '4K'}
                </Text>
              </View>
              <Ionicons name="play" size={14} color="rgba(255,255,255,0.65)" />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08090F', paddingTop: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  input: { flex: 1, color: '#FFFFFF', fontSize: 15 },
  card: {
    borderRadius: 16,
    backgroundColor: 'rgba(20,22,30,0.88)',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  iconWrap: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
  rowSub: { color: 'rgba(255,255,255,0.55)', fontSize: 12, marginTop: 1 },
});
