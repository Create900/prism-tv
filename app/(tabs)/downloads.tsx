import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismPressable } from '@/components/PrismPressable';
import { PrismSpectrumBar } from '@/components/PrismSpectrumBar';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
import {
  formatBytes,
  getOfflineStorageStats,
  pauseOfflineDownload,
  removeOfflineDownload,
  resumeOfflineDownload,
  startOfflineDownload,
} from '@/services/downloadManager';
import { DownloadItem } from '@/types/iptv';

function isAvPlayerFile(uri: string): boolean {
  return /\.(mp4|m4v|mov)(\?|$)/i.test(uri);
}

export default function DownloadsTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const downloads = usePrismStore((s) => s.downloads);
  const nowPlaying = usePrismStore((s) => s.nowPlaying);
  const updateDownloadProgress = usePrismStore((s) => s.updateDownloadProgress);
  const removeDownloadState = usePrismStore((s) => s.removeDownloadState);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const [diskStats, setDiskStats] = useState({ usedBytes: 0, freeBytes: 0, totalBytes: 0 });

  const refreshDiskStats = useCallback(() => {
    getOfflineStorageStats(downloads)
      .then(setDiskStats)
      .catch(() => {});
  }, [downloads]);

  useFocusEffect(
    useCallback(() => {
      refreshDiskStats();
    }, [refreshDiskStats])
  );

  const totalDenominator =
    diskStats.totalBytes > 0
      ? diskStats.totalBytes
      : Math.max(1, diskStats.usedBytes + diskStats.freeBytes);
  const usedPercent =
    diskStats.usedBytes > 0
      ? Math.max(2, Math.min(100, (diskStats.usedBytes / totalDenominator) * 100))
      : 0;

  const handlePlay = (item: DownloadItem) => {
    if (item.status !== 'done' || !item.localUri) {
      Alert.alert('Henüz Hazır Değil', 'Bu dosya henüz indirilmedi. Lütfen indirmeyi tamamlayın.');
      return;
    }
    const playUri = item.localUri;
    setNowPlaying({
      id: item.streamId,
      profileId: 'offline',
      categoryId: 'offline',
      kind: 'movie',
      name: item.title,
      streamUrl: playUri,
      backdropUrl: item.backdropUrl,
      engineHint: isAvPlayerFile(playUri) ? 'AVPlayer' : 'VLCKit',
      epgNow: 'Çevrimdışı Dosya',
    });
    router.push('/player');
  };

  const renderStatusText = (item: DownloadItem): string => {
    const pct = Math.round((item.progress || 0) * 100);
    if (item.status === 'done') {
      return item.subtitle || item.sizeLabel || 'İndirildi';
    }
    if (item.status === 'paused') {
      return `Duraklatıldı · %${pct}`;
    }
    if (item.status === 'error') {
      return item.sizeLabel && item.sizeLabel !== 'İndiriliyor'
        ? `Hata: ${item.sizeLabel}`
        : 'İndirme Hatası';
    }
    return item.sizeLabel && item.sizeLabel !== 'İndiriliyor'
      ? `İndiriliyor %${pct} · ${item.sizeLabel}`
      : `İndiriliyor %${pct}`;
  };

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: (nowPlaying ? 168 : 108) + insets.bottom },
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Çevrimdışı Arşiv</Text>
          <PrismPressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Ayarlar"
          >
            <LiquidGlassSurface style={styles.iconPill} interactive>
              <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </PrismPressable>
        </View>

        <View style={styles.storageCard}>
          <View style={styles.storageTop}>
            <Text style={styles.storageLabel}>Çevrimdışı Depolama ({downloads.length})</Text>
            <Text style={styles.storageMeta}>
              {formatBytes(diskStats.usedBytes)}
              {diskStats.freeBytes > 0 ? ` · ${formatBytes(diskStats.freeBytes)} boş` : ''}
            </Text>
          </View>
          <PrismSpectrumBar progress={usedPercent / 100} height={7} />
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
                <PrismPressable
                  style={styles.rowMain}
                  onPress={() => handlePlay(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title} oynat`}
                >
                  <Image
                    source={{ uri: item.backdropUrl }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        styles.rowSub,
                        item.status === 'error' && { color: '#FF453A' },
                        item.status === 'paused' && { color: '#FFD60A' },
                      ]}
                      numberOfLines={1}
                    >
                      {renderStatusText(item)}
                    </Text>
                  </View>
                </PrismPressable>

                {item.status === 'downloading' ? (
                  <PrismPressable
                    style={styles.actionBtn}
                    onPress={() => pauseOfflineDownload(item, updateDownloadProgress)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title} indirmesini duraklat`}
                  >
                    <Ionicons name="pause-circle-outline" size={22} color="#FFD60A" />
                  </PrismPressable>
                ) : null}

                {item.status === 'paused' ? (
                  <PrismPressable
                    style={styles.actionBtn}
                    onPress={() =>
                      resumeOfflineDownload(item, updateDownloadProgress).catch(() => {})
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title} indirmesine devam et`}
                  >
                    <Ionicons name="play-circle-outline" size={22} color="#30D158" />
                  </PrismPressable>
                ) : null}

                {item.status === 'error' ? (
                  <PrismPressable
                    style={styles.actionBtn}
                    onPress={() =>
                      startOfflineDownload(
                        { ...item, progress: 0, status: 'downloading', sizeLabel: 'İndiriliyor' },
                        updateDownloadProgress
                      ).catch(() => {})
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title} indirmesini yeniden dene`}
                  >
                    <Ionicons name="refresh-circle-outline" size={22} color="#0A84FF" />
                  </PrismPressable>
                ) : null}

                <PrismPressable
                  style={styles.delBtn}
                  onPress={async () => {
                    await removeOfflineDownload(item);
                    removeDownloadState(item.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title} indirmesini sil`}
                >
                  <Ionicons name="trash-outline" size={18} color="#FF453A" />
                </PrismPressable>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  content: { paddingHorizontal: 16 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  iconPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  storageCard: {
    borderRadius: 16,
    ...PRISM_CARD_STYLE,
    padding: 15,
  },
  storageTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  storageLabel: { color: PRISM_COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  storageMeta: { color: PRISM_COLORS.textSecondary, fontSize: 12 },
  groupLabel: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 22,
    marginBottom: 8,
    marginLeft: 4,
  },
  groupCard: {
    borderRadius: 16,
    ...PRISM_CARD_STYLE,
    overflow: 'hidden',
  },
  emptyBox: { padding: 28, alignItems: 'center', gap: 8 },
  emptyText: { color: PRISM_COLORS.textSecondary, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: {
    width: 72,
    height: 44,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.prismSurface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.crystalBorder,
  },
  rowTitle: { color: PRISM_COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  rowSub: { color: PRISM_COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  actionBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  delBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
