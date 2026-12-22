import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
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

  const doneCount = downloads.filter((d) => d.status === 'done').length;

  const handlePlay = (item: DownloadItem) => {
    if (item.status !== 'done' || !item.localUri) {
      Alert.alert('Henüz hazır değil', 'Bu dosya henüz indirilmedi.');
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
      epgNow: 'Çevrimdışı',
    });
    router.push('/player');
  };

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: (nowPlaying ? 168 : 104) + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title}>İndirilenler</Text>
          <PrismPressable style={styles.settingsOrb} onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </PrismPressable>
        </View>

        <View style={styles.storageGroup}>
          <View style={styles.storageRow}>
            <Text style={styles.storageLabel}>Kullanılan alan</Text>
            <Text style={styles.storageValue}>{formatBytes(diskStats.usedBytes)}</Text>
          </View>

          <View style={styles.gaugeTrack}>
            <View style={[styles.gaugeFill, { width: `${usedPercent}%` }]} />
          </View>

          <Text style={styles.storageSub}>
            {doneCount} hazır · {downloads.length} toplam
            {diskStats.freeBytes > 0 ? ` · ${formatBytes(diskStats.freeBytes)} boş` : ''}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Çevrimdışı içerikler</Text>

        {downloads.length === 0 ? (
          <View style={styles.emptyGroup}>
            <Ionicons name="arrow-down-circle-outline" size={28} color={PRISM_COLORS.textMuted} />
            <Text style={styles.emptyTitle}>İndirilen içerik yok</Text>
            <Text style={styles.emptySub}>
              Film veya dizi detay ekranından içerikleri indirip internetsiz izleyebilirsiniz.
            </Text>
          </View>
        ) : (
          <View style={styles.listGroup}>
            {downloads.map((item, idx) => {
              const pct = Math.round((item.progress || 0) * 100);
              const isDone = item.status === 'done';
              const isDownloading = item.status === 'downloading';
              const isLast = idx === downloads.length - 1;

              return (
                <View key={item.id} style={[styles.mediaRow, !isLast && styles.rowBorder]}>
                  <PrismPressable style={styles.mediaMain} onPress={() => handlePlay(item)}>
                    <View style={styles.posterBox}>
                      {item.backdropUrl ? (
                        <Image
                          source={{ uri: item.backdropUrl }}
                          style={styles.posterImg}
                          contentFit="cover"
                        />
                      ) : (
                        <Ionicons name="film-outline" size={20} color={PRISM_COLORS.textMuted} />
                      )}
                    </View>

                    <View style={styles.mediaBody}>
                      <Text style={styles.mediaTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.mediaSub} numberOfLines={1}>
                        {item.sizeLabel || 'Medya'} ·{' '}
                        {isDone ? 'Hazır' : isDownloading ? `%${pct}` : 'Duraklatıldı'}
                      </Text>
                      {!isDone ? (
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${pct}%` }]} />
                        </View>
                      ) : null}
                    </View>
                  </PrismPressable>

                  <View style={styles.rowActions}>
                    {isDone ? (
                      <PrismPressable style={styles.actionPrimary} onPress={() => handlePlay(item)}>
                        <Ionicons name="play" size={14} color="#000000" />
                      </PrismPressable>
                    ) : isDownloading ? (
                      <PrismPressable
                        style={styles.actionSecondary}
                        onPress={() => pauseOfflineDownload(item, updateDownloadProgress)}
                      >
                        <Ionicons name="pause" size={14} color="#FFFFFF" />
                      </PrismPressable>
                    ) : (
                      <PrismPressable
                        style={styles.actionPrimary}
                        onPress={() =>
                          item.resumableData
                            ? resumeOfflineDownload(item, updateDownloadProgress)
                            : startOfflineDownload(item, updateDownloadProgress)
                        }
                      >
                        <Ionicons name="play" size={14} color="#000000" />
                      </PrismPressable>
                    )}

                    <PrismPressable
                      style={styles.actionDelete}
                      onPress={async () => {
                        await removeOfflineDownload(item);
                        removeDownloadState(item.id);
                      }}
                      accessibilityLabel="İndirmeyi sil"
                    >
                      <Ionicons name="trash-outline" size={15} color={PRISM_COLORS.textMuted} />
                    </PrismPressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  content: { paddingHorizontal: 16, gap: 20 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  settingsOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storageGroup: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  storageLabel: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '400',
  },
  storageValue: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  gaugeTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  storageSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: -8,
  },
  emptyGroup: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
  emptySub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  listGroup: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    overflow: 'hidden',
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  mediaMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  posterBox: {
    width: 48,
    height: 72,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  mediaBody: { flex: 1, gap: 4 },
  mediaTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  mediaSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionPrimary: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSecondary: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDelete: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
