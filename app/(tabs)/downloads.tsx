import React, { useCallback, useMemo, useState } from 'react';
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

function CircularProgressAction({
  progress,
  isDone,
  isDownloading,
}: {
  progress: number;
  isDone: boolean;
  isDownloading: boolean;
}) {
  const pct = Math.max(0.05, Math.min(1, progress));
  const deg = Math.round(pct * 360);
  const rightDeg = Math.min(deg, 180);
  const leftDeg = Math.max(0, deg - 180);

  if (isDone) {
    return (
      <View style={styles.playCircleDone}>
        <Ionicons name="play" size={14} color="#000000" />
      </View>
    );
  }

  return (
    <View style={styles.progressCircleWrap}>
      <View style={styles.ringTrack} />
      <View style={styles.ringHalfRight}>
        <View style={[styles.ringArcRight, { transform: [{ rotate: `${rightDeg - 180}deg` }] }]} />
      </View>
      {leftDeg > 0 ? (
        <View style={styles.ringHalfLeft}>
          <View style={[styles.ringArcLeft, { transform: [{ rotate: `${leftDeg - 180}deg` }] }]} />
        </View>
      ) : null}
      <Ionicons name={isDownloading ? 'pause' : 'play'} size={13} color="#FFFFFF" />
    </View>
  );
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

  const { movieRatio, seriesRatio, freeRatio, movieCount, seriesCount } = useMemo(() => {
    const seriesItems = downloads.filter((d) => /S\d+|B\d+|Bölüm|Sezon/i.test(`${d.title} ${d.subtitle}`));
    const movieItems = downloads.filter((d) => !seriesItems.includes(d));
    const totalCount = Math.max(1, downloads.length);
    const totalDenom =
      diskStats.totalBytes > 0
        ? diskStats.totalBytes
        : Math.max(1, diskStats.usedBytes + diskStats.freeBytes);
    const usedRatio =
      diskStats.usedBytes > 0 ? Math.max(0.06, Math.min(0.92, diskStats.usedBytes / totalDenom)) : 0;

    const mRatio = downloads.length > 0 ? usedRatio * (movieItems.length / totalCount) : 0;
    const sRatio = downloads.length > 0 ? usedRatio * (seriesItems.length / totalCount) : 0;
    const fRatio = Math.max(0.08, 1 - mRatio - sRatio);

    return {
      movieRatio: mRatio,
      seriesRatio: sRatio,
      freeRatio: fRatio,
      movieCount: movieItems.length,
      seriesCount: seriesItems.length,
    };
  }, [downloads, diskStats]);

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
          { paddingTop: insets.top + 10, paddingBottom: (nowPlaying ? 154 : 92) + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* iOS Large Title Header */}
        <View style={styles.header}>
          <Text style={styles.largeTitle}>İndirilenler</Text>
          <PrismPressable style={styles.settingsOrb} onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={17} color="#FFFFFF" />
          </PrismPressable>
        </View>

        {/* Segmented Horizontal Storage Bar (Filmler • Diziler • Boş Alan) */}
        <View style={styles.storageCard}>
          <View style={styles.storageTopRow}>
            <Text style={styles.storageTitle}>Cihaz Depolaması</Text>
            <Text style={styles.storageUsed}>{formatBytes(diskStats.usedBytes)} kullanılıyor</Text>
          </View>

          <View style={styles.segmentedBar}>
            {movieRatio > 0 ? (
              <View style={[styles.segMovies, { flex: movieRatio }]} />
            ) : null}
            {seriesRatio > 0 ? (
              <View style={[styles.segSeries, { flex: seriesRatio }]} />
            ) : null}
            <View style={[styles.segFree, { flex: freeRatio }]} />
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#FFFFFF' }]} />
              <Text style={styles.legendText}>Filmler ({movieCount})</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#64D2FF' }]} />
              <Text style={styles.legendText}>Diziler ({seriesCount})</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#3A3A3C' }]} />
              <Text style={styles.legendText}>
                Boş Alan{diskStats.freeBytes > 0 ? ` (${formatBytes(diskStats.freeBytes)})` : ''}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionHeader}>Çevrimdışı Kütüphane</Text>

        {downloads.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="arrow-down-circle-outline" size={28} color={PRISM_COLORS.textMuted} />
            <Text style={styles.emptyTitle}>Henüz indirilen medya yok</Text>
            <Text style={styles.emptySub}>
              Film veya dizi detay ekranından içerikleri indirip internet olmadan izleyebilirsiniz.
            </Text>
          </View>
        ) : (
          <View style={styles.insetGroup}>
            {downloads.map((item, idx) => {
              const pct = Math.round((item.progress || 0) * 100);
              const isDone = item.status === 'done';
              const isDownloading = item.status === 'downloading';
              const isLast = idx === downloads.length - 1;

              return (
                <View key={item.id} style={[styles.mediaRow, !isLast && styles.rowDivider]}>
                  <PrismPressable style={styles.mediaMain} onPress={() => handlePlay(item)}>
                    <View style={styles.verticalPoster}>
                      {item.backdropUrl ? (
                        <Image
                          source={{ uri: item.backdropUrl }}
                          style={styles.posterImg}
                          contentFit="cover"
                        />
                      ) : (
                        <Ionicons name="film-outline" size={18} color={PRISM_COLORS.textMuted} />
                      )}
                    </View>

                    <View style={styles.mediaMeta}>
                      <Text style={styles.mediaTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.mediaSub} numberOfLines={1}>
                        {item.subtitle || 'Medya'} · {item.sizeLabel || '—'}
                      </Text>
                      <Text style={styles.mediaStatus}>
                        {isDone ? 'İzlemeye hazır' : isDownloading ? `İndiriliyor · %${pct}` : 'Duraklatıldı'}
                      </Text>
                    </View>
                  </PrismPressable>

                  <View style={styles.rowActions}>
                    <PrismPressable
                      onPress={() => {
                        if (isDone) {
                          handlePlay(item);
                        } else if (isDownloading) {
                          pauseOfflineDownload(item, updateDownloadProgress);
                        } else if (item.resumableData) {
                          resumeOfflineDownload(item, updateDownloadProgress);
                        } else {
                          startOfflineDownload(item, updateDownloadProgress);
                        }
                      }}
                      accessibilityLabel={isDone ? 'Oynat' : isDownloading ? 'Duraklat' : 'Devam ettir'}
                    >
                      <CircularProgressAction
                        progress={item.progress || 0}
                        isDone={isDone}
                        isDownloading={isDownloading}
                      />
                    </PrismPressable>

                    <PrismPressable
                      style={styles.deleteBtn}
                      onPress={async () => {
                        await removeOfflineDownload(item);
                        removeDownloadState(item.id);
                      }}
                      accessibilityLabel="İndirmeyi sil"
                    >
                      <Ionicons name="trash-outline" size={16} color={PRISM_COLORS.textMuted} />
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
  content: { paddingHorizontal: 16, gap: 18 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  largeTitle: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  settingsOrb: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storageCard: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  storageTopRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  storageTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  storageUsed: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  segmentedBar: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: '#2C2C2E',
    gap: 2,
  },
  segMovies: {
    backgroundColor: '#FFFFFF',
  },
  segSeries: {
    backgroundColor: '#64D2FF',
  },
  segFree: {
    backgroundColor: '#2C2C2E',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  sectionHeader: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: -8,
    paddingHorizontal: 4,
  },
  emptyCard: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emptySub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  insetGroup: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 14,
    overflow: 'hidden',
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: 12,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  mediaMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  verticalPoster: {
    width: 42,
    height: 62,
    borderRadius: 7,
    backgroundColor: PRISM_COLORS.bentoBase,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  mediaMeta: {
    flex: 1,
    gap: 3,
  },
  mediaTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  mediaSub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
  },
  mediaStatus: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playCircleDone: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCircleWrap: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringTrack: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 17,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  ringHalfRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 17,
    height: 34,
    overflow: 'hidden',
  },
  ringArcRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    borderLeftColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  ringHalfLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 17,
    height: 34,
    overflow: 'hidden',
  },
  ringArcLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    borderRightColor: 'transparent',
    borderTopColor: 'transparent',
  },
  deleteBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
