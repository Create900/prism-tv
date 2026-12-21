import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { removeOfflineDownload } from '@/services/downloadManager';

export default function DownloadsTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const downloads = usePrismStore((s) => s.downloads);
  const removeDownloadState = usePrismStore((s) => s.removeDownloadState);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: 170 + insets.bottom },
        ]}
      >
        <Text style={styles.title}>Çevrimdışı Arşiv</Text>

        <View style={styles.storageCard}>
          <View style={styles.storageTop}>
            <Text style={styles.storageLabel}>Çevrimdışı Depolama</Text>
            <Text style={styles.storageMeta}>{downloads.length} dosya</Text>
          </View>
          <View style={styles.storageTrack}>
            <View
              style={[
                styles.storageSeg,
                {
                  width: `${Math.min(100, downloads.length * 10)}%`,
                  backgroundColor: '#FFFFFF',
                },
              ]}
            />
          </View>
        </View>

        <Text style={styles.groupLabel}>İNDİRİLENLER ({downloads.length})</Text>
        <View style={styles.groupCard}>
          {downloads.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cloud-download-outline" size={28} color="rgba(255,255,255,0.4)" />
              <Text style={styles.emptyText}>Henüz çevrimdışı indirilen içerik yok.</Text>
            </View>
          ) : (
            downloads.map((item) => (
              <View key={item.id} style={styles.row}>
                <Pressable
                  style={styles.rowMain}
                  onPress={() => {
                    setNowPlaying({
                      id: item.streamId,
                      profileId: 'offline',
                      categoryId: 'offline',
                      kind: 'movie',
                      name: item.title,
                      streamUrl: item.localUri || item.remoteUrl,
                      backdropUrl: item.backdropUrl,
                      engineHint: 'VLCKit',
                      epgNow: 'Çevrimdışı Dosya',
                    });
                    router.push('/player');
                  }}
                >
                  <Image
                    source={{ uri: item.backdropUrl }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.rowSub}>
                      {item.status === 'done'
                        ? item.subtitle
                        : `İndiriliyor %${Math.round(item.progress * 100)}`}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  style={styles.delBtn}
                  onPress={async () => {
                    await removeOfflineDownload(item);
                    removeDownloadState(item.id);
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color="#FF453A" />
                </Pressable>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08090F' },
  content: { paddingHorizontal: 16 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', marginBottom: 14 },
  storageCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(20,22,30,0.84)',
    padding: 15,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  storageTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  storageLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  storageMeta: { color: 'rgba(255,255,255,0.55)', fontSize: 12 },
  storageTrack: { height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.1)', flexDirection: 'row', overflow: 'hidden' },
  storageSeg: { height: '100%' },
  groupLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '700', marginTop: 22, marginBottom: 8, marginLeft: 4 },
  groupCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(20,22,30,0.84)',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  emptyBox: { padding: 28, alignItems: 'center', gap: 8 },
  emptyText: { color: 'rgba(255,255,255,0.52)', fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 72, height: 44, borderRadius: 8, backgroundColor: '#111' },
  rowTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  rowSub: { color: 'rgba(255,255,255,0.58)', fontSize: 12, marginTop: 2 },
  delBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
