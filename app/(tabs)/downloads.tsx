import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { getWatchProgressForStream } from '@/db/database';
import { PRISM_COLORS } from '@/theme/prismTheme';
import {
  cleanupAllWatchedOfflineDownloads,
  formatBytes,
  getOfflineStorageStats,
  pauseOfflineDownload,
  removeOfflineDownload,
  resolveLocalDownloadUri,
  resumeOfflineDownload,
  startOfflineDownload,
} from '@/services/downloadManager';
import { DownloadItem, SeriesEpisode, WatchProgress } from '@/types/iptv';

function isAvPlayerFile(uri: string): boolean {
  return /\.(mp4|m4v|mov)(\?|$)/i.test(uri);
}

export default function ArchiveTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const downloads = usePrismStore((s) => s.downloads);
  const autoDeleteWatchedDownloads = usePrismStore((s) => s.autoDeleteWatchedDownloads);
  const updateDownloadProgress = usePrismStore((s) => s.updateDownloadProgress);
  const removeDownloadState = usePrismStore((s) => s.removeDownloadState);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const [editMode, setEditMode] = useState(false);
  const [diskStats, setDiskStats] = useState({ usedBytes: 0, freeBytes: 0, totalBytes: 0 });
  const [progressMap, setProgressMap] = useState<Record<string, WatchProgress>>({});

  const doneDownloadsCount = useMemo(
    () => downloads.filter((d) => d.status === 'done').length,
    [downloads]
  );

  const refreshDiskAndProgress = useCallback(() => {
    const currentDownloads = usePrismStore.getState().downloads;
    getOfflineStorageStats(currentDownloads)
      .then(setDiskStats)
      .catch(() => {});
    if (currentDownloads.length === 0) {
      setProgressMap({});
      return;
    }
    if (autoDeleteWatchedDownloads) {
      cleanupAllWatchedOfflineDownloads(
        currentDownloads,
        getWatchProgressForStream,
        removeDownloadState
      ).catch(() => {});
    }
    Promise.all(
      currentDownloads.map(
        async (d) => [d.streamId, await getWatchProgressForStream(d.streamId)] as const
      )
    )
      .then((entries) => {
        const next: Record<string, WatchProgress> = {};
        for (const [sid, wp] of entries) {
          if (wp) next[sid] = wp;
        }
        setProgressMap(next);
      })
      .catch(() => {});
  }, [autoDeleteWatchedDownloads, removeDownloadState]);

  useFocusEffect(
    useCallback(() => {
      refreshDiskAndProgress();
    }, [refreshDiskAndProgress, doneDownloadsCount])
  );

  useEffect(() => {
    if (downloads.length === 0 && editMode) {
      setEditMode(false);
    }
  }, [downloads.length, editMode]);

  const storageSummary = useMemo(() => {
    const used = diskStats.usedBytes > 0 ? formatBytes(diskStats.usedBytes) : '0 MB';
    const total = diskStats.totalBytes > 0 ? formatBytes(diskStats.totalBytes) : '128 GB';
    const ratio =
      diskStats.totalBytes > 0
        ? Math.max(0.03, Math.min(1, diskStats.usedBytes / diskStats.totalBytes))
        : downloads.length > 0
          ? 0.14
          : 0.02;
    return { used, total, ratio };
  }, [diskStats, downloads.length]);

  const handleRowAction = async (item: DownloadItem) => {
    Haptics.selectionAsync().catch(() => {});
    if (editMode) {
      Alert.alert('İndirmeyi Sil', `${item.title} cihazdan silinsin mi?`, [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await removeOfflineDownload(item);
            removeDownloadState(item.id);
          },
        },
      ]);
      return;
    }

    if (item.status === 'done') {
      const wp = progressMap[item.streamId];
      const seekSec = wp && !wp.completed && wp.positionSec > 5 ? wp.positionSec : 0;
      const epMatch = item.streamId.match(/^(.+)_ep_(.+)$/);
      let offlineQueue: SeriesEpisode[] | undefined;
      if (epMatch) {
        const basePrefix = `${epMatch[1]}_ep_`;
        const siblings = downloads.filter(
          (d) => d.status === 'done' && d.streamId.startsWith(basePrefix)
        );
        const parsed = siblings.map((d) => {
          const m = d.title.match(/S(\d+)\s*B(\d+)/i);
          const seasonNum = m ? Number(m[1]) : 1;
          const episodeNum = m ? Number(m[2]) : 0;
          const epId = d.streamId.slice(basePrefix.length);
          const resolvedUri = resolveLocalDownloadUri(d.localUri);
          const extMatch = resolvedUri.match(/\.([a-z0-9]+)(?:\?|$)/i);
          return {
            id: epId,
            seasonNum,
            episodeNum,
            title: d.title,
            durationLabel: '',
            plot: '',
            streamUrl: resolvedUri,
            stillUrl: d.backdropUrl,
            containerExt: extMatch ? extMatch[1].toLowerCase() : undefined,
          } satisfies SeriesEpisode;
        });
        parsed.sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum);
        if (parsed.length > 0) offlineQueue = parsed;
      }
      const resolvedMainUri = resolveLocalDownloadUri(item.localUri);
      setNowPlaying(
        {
          id: item.streamId,
          profileId: 'offline',
          categoryId: 'offline',
          kind: epMatch ? 'series' : 'movie',
          name: item.title,
          streamUrl: resolvedMainUri,
          backdropUrl: item.backdropUrl,
          engineHint: isAvPlayerFile(resolvedMainUri) ? 'AVPlayer' : 'VLCKit',
        },
        { seekSec, episodeQueue: offlineQueue }
      );
      router.push('/player');
      return;
    }

    if (item.status === 'downloading') {
      await pauseOfflineDownload(item, (id, p, st, extra) =>
        updateDownloadProgress(id, p, st, extra)
      );
    } else if (item.status === 'paused') {
      updateDownloadProgress(item.id, item.progress, 'downloading');
      await resumeOfflineDownload(item, (id, p, st, extra) =>
        updateDownloadProgress(id, p, st, extra)
      );
    } else {
      updateDownloadProgress(item.id, 0, 'downloading');
      await startOfflineDownload(item, (id, p, st, extra) =>
        updateDownloadProgress(id, p, st, extra)
      );
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top + 8, 24) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header: Arşiv Large Title + Düzenle */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.largeTitle}>Arşiv</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {downloads.length > 0 ? (
              <PrismPressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setEditMode((v) => !v);
                }}
              >
                <Text style={styles.editText}>{editMode ? 'Bitti' : 'Düzenle'}</Text>
              </PrismPressable>
            ) : null}
            <PrismPressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/settings');
              }}
              accessibilityLabel="Ayarlar"
            >
              <LiquidGlassSurface
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                interactive
              >
                <PrismIcon name="gearshape" size={16} color="#FFFFFF" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>
        </View>

        {/* iPhone Depolama Card */}
        <View style={styles.storageCard}>
          <View style={styles.storageRow}>
            <Text style={styles.storageLabel}>iPhone Depolama</Text>
            <Text style={styles.storageValue}>
              {storageSummary.used} / {storageSummary.total}
            </Text>
          </View>
          <View style={styles.storageTrack}>
            <View
              style={[
                styles.storageFill,
                { width: `${Math.round(storageSummary.ratio * 100)}%` },
              ]}
            />
          </View>
        </View>
      </View>

      {/* İndirilenler List */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>İndirilenler</Text>

        {downloads.length === 0 ? (
          <View style={styles.emptyCard}>
            <PrismIcon name="arrow.down.circle" size={28} color={PRISM_COLORS.textSecondary} />
            <Text style={styles.emptyTitle}>Henüz indirilen içerik yok</Text>
            <Text style={styles.emptySub}>
              Film veya dizi detay ekranından içerikleri çevrimdışı izlemek için indirebilirsiniz.
            </Text>
          </View>
        ) : (
          <View style={styles.listGroup}>
            {downloads.map((item, idx) => {
              const isDone = item.status === 'done';
              const isDownloading = item.status === 'downloading';
              const pctText = `${Math.round(item.progress * 100)}%`;
              const wp = progressMap[item.streamId];
              const hasResume = Boolean(isDone && wp && !wp.completed && wp.positionSec > 5);
              const watchRatio =
                hasResume && wp!.durationSec > 0
                  ? Math.max(0.05, Math.min(0.96, wp!.positionSec / wp!.durationSec))
                  : hasResume
                    ? 0.15
                    : 0;
              const remMin =
                hasResume && wp!.durationSec > 0
                  ? Math.max(1, Math.round(Math.max(0, wp!.durationSec - wp!.positionSec) / 60))
                  : 0;
              const resumeLabel =
                remMin > 0
                  ? `${remMin} dk kaldı`
                  : hasResume
                    ? `${Math.max(1, Math.round(wp!.positionSec / 60))} dk izlendi`
                    : '';

              return (
                <PrismPressable
                  key={item.id}
                  style={[styles.listRow, idx > 0 && styles.listDivider]}
                  onPress={() => handleRowAction(item)}
                >
                  <View style={styles.rowLeft}>
                    <View style={styles.thumbBox}>
                      {item.backdropUrl ? (
                        <Image
                          source={{ uri: item.backdropUrl }}
                          style={styles.thumbImg}
                          contentFit="cover"
                        />
                      ) : (
                        <PrismIcon name="film" size={18} color={PRISM_COLORS.textSecondary} />
                      )}
                    </View>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {isDone
                          ? hasResume
                            ? `${resumeLabel} • ${item.sizeLabel}`
                            : `${item.subtitle || 'Çevrimdışı'} • ${item.sizeLabel}`
                          : isDownloading
                            ? `İndiriliyor • ${pctText} • ${item.sizeLabel}`
                            : item.status === 'paused'
                              ? `Duraklatıldı • ${pctText}`
                              : `Hata • Tekrar dene`}
                      </Text>
                      {hasResume ? (
                        <View style={styles.resumeTrack}>
                          <View
                            style={[styles.resumeFill, { width: `${Math.round(watchRatio * 100)}%` }]}
                          />
                        </View>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.trailingBtn}>
                    {editMode ? (
                      <PrismIcon name="trash" size={18} color={PRISM_COLORS.liveRed} />
                    ) : isDone ? (
                      <View style={styles.playCircle}>
                        <PrismIcon name="play.fill" size={13} color="#FFFFFF" />
                      </View>
                    ) : (
                      <View style={styles.playCircle}>
                        <PrismIcon
                          name={isDownloading ? 'pause.fill' : 'play.fill'}
                          size={12}
                          color="#FFFFFF"
                        />
                      </View>
                    )}
                  </View>
                </PrismPressable>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 150,
    gap: 24,
  },
  header: {
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  editText: {
    fontSize: 15,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  storageCard: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  storageValue: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  storageTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
  },
  storageFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: PRISM_COLORS.textSecondary,
  },
  listGroup: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    overflow: 'hidden',
  },
  listRow: {
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  listDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PRISM_COLORS.bentoPressed,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  thumbBox: {
    width: 48,
    aspectRatio: 2 / 3,
    borderRadius: 6,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  rowText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  rowSub: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  resumeTrack: {
    marginTop: 4,
    width: '100%',
    height: 3,
    borderRadius: 1.5,
    backgroundColor: PRISM_COLORS.bentoPressed,
    overflow: 'hidden',
  },
  resumeFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 1.5,
  },
  trailingBtn: {
    flexShrink: 0,
  },
  playCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
