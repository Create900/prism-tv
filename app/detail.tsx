import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePrismStore } from '@/store/usePrismStore';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { startOfflineDownload } from '@/services/downloadManager';

export default function DetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const streams = usePrismStore((s) => s.streams);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);
  const upsertDownloadState = usePrismStore((s) => s.upsertDownloadState);
  const updateDownloadProgress = usePrismStore((s) => s.updateDownloadProgress);

  const item = streams.find((s) => s.id === id);
  if (!item) {
    return (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ color: '#fff' }}>İçerik bulunamadı.</Text>
      </View>
    );
  }

  const handleDownload = async () => {
    const dl = {
      id: `dl-${item.id}`,
      streamId: item.id,
      title: item.name,
      subtitle: `${(item.specs || ['4K']).join(' · ')}`,
      remoteUrl: item.streamUrl,
      localUri: '',
      backdropUrl: item.backdropUrl || item.logoUrl,
      progress: 0,
      sizeLabel: 'İndiriliyor',
      status: 'downloading' as const,
    };
    upsertDownloadState(dl);
    Alert.alert('İndirme Başladı', `${item.name} çevrimdışı arşive ekleniyor.`);
    startOfflineDownload(dl, updateDownloadProgress).catch(() => {});
  };

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 44 }}>
        <View style={styles.hero}>
          <Image
            source={{ uri: item.backdropUrl || item.logoUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <LinearGradient
            colors={['rgba(0,0,0,0.35)', 'transparent', '#08090F']}
            style={StyleSheet.absoluteFill}
          />
          <Pressable style={styles.closeWrap} onPress={() => router.back()}>
            <LiquidGlassSurface style={styles.closeBtn} interactive>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
        </View>

        <View style={styles.body}>
          <View style={styles.badgeRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{item.engineHint || 'VLCKit'}</Text>
            </View>
            {(item.specs || ['4K HDR']).map((s) => (
              <View key={s} style={styles.chip}>
                <Text style={styles.chipText}>{s}</Text>
              </View>
            ))}
            {item.rating ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>IMDb {item.rating}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.meta}>
            {item.year || '2026'} · {item.genre || 'Genel'}{item.durationLabel ? ` · ${item.durationLabel}` : ''}
          </Text>
          <Text style={styles.plot}>{item.plot || 'Yüksek çözünürlüklü IPTV medya akışı.'}</Text>

          <View style={styles.actions}>
            <Pressable
              style={styles.playBtn}
              onPress={() => {
                setNowPlaying(item);
                router.replace('/player');
              }}
            >
              <Ionicons name="play" size={18} color="#000000" />
              <Text style={styles.playBtnText}>Şimdi İzle (60 FPS)</Text>
            </Pressable>

            <Pressable onPress={handleDownload}>
              <LiquidGlassSurface style={styles.dlBtn} interactive>
                <View style={styles.dlInner}>
                  <Ionicons name="arrow-down-circle-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.dlText}>İndir</Text>
                </View>
              </LiquidGlassSurface>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08090F' },
  hero: { height: 320, width: '100%' },
  closeWrap: { position: 'absolute', top: 18, right: 16 },
  closeBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 18, marginTop: -24 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  chipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  meta: { color: 'rgba(255,255,255,0.58)', fontSize: 13, marginTop: 6, marginBottom: 12 },
  plot: { color: 'rgba(255,255,255,0.82)', fontSize: 14.5, lineHeight: 21, marginBottom: 22 },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  playBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  playBtnText: { color: '#000000', fontSize: 15, fontWeight: '800' },
  dlBtn: { height: 48, borderRadius: 24, paddingHorizontal: 18, justifyContent: 'center' },
  dlInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dlText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
