import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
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

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 14, paddingBottom: (nowPlaying ? 170 : 108) + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>ÇEVRİMDIŞI KASA</Text>
            <Text style={styles.title}>İndirilenler</Text>
          </View>
          <PrismPressable style={styles.settingsOrb} onPress={() => router.push('/settings')}>
            <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
          </PrismPressable>
        </View>

        {/* Bento Depolama Gösterge Kartı (Storage Gauge) */}
        <View style={styles.gaugeCard}>
          <View style={styles.gaugeTop}>
            <View>
              <Text style={styles.gaugeLabel}>KULLANILAN DEPOLAMA</Text>
              <Text style={styles.gaugeValue}>{formatBytes(diskStats.usedBytes)}</Text>
            </View>
            <View style={styles.gaugePctBadge}>
              <Text style={styles.gaugePctText}>%{Math.round(usedPercent)}</Text>
            </View>
          </View>

          <View style={styles.gaugeTrack}>
            <View style={[styles.gaugeFill, { width: `${usedPercent}%` }]} />
          </View>

          <View style={styles.gaugeStatsRow}>
            <View style={styles.gaugeStatPill}>
              <Ionicons name="checkmark-circle" size={14} color={PRISM_COLORS.emeraldOk} />
              <Text style={styles.gaugeStatText}>{doneCount} Hazır</Text>
            </View>
            <View style={styles.gaugeStatPill}>
              <Ionicons name="cloud-download-outline" size={14} color={PRISM_COLORS.titanium} />
              <Text style={styles.gaugeStatText}>{downloads.length} Toplam</Text>
            </View>
            <View style={styles.gaugeStatPill}>
              <Ionicons name="disc-outline" size={14} color={PRISM_COLORS.textMuted} />
              <Text style={styles.gaugeStatText}>
                {diskStats.freeBytes > 0 ? `${formatBytes(diskStats.freeBytes)} Boş` : 'Hazır'}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionKicker}>ÇEVRİMDIŞI MEDYA KARTLARI</Text>

        {downloads.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cloud-download-outline" size={32} color={PRISM_COLORS.titanium} />
            <Text style={styles.emptyTitle}>Çevrimdışı Arşiv Boş</Text>
            <Text style={styles.emptySub}>
              Film veya dizi detay ekranından içerikleri indirip internetsiz izleyebilirsiniz.
            </Text>
          </View>
        ) : (
          <View style={styles.cardsList}>
            {downloads.map((item) => {
              const pct = Math.round((item.progress || 0) * 100);
              const isDone = item.status === 'done';
              const isDownloading = item.status === 'downloading';

              return (
                <View key={item.id} style={styles.mediaCard}>
                  <PrismPressable style={styles.mediaMain} onPress={() => handlePlay(item)}>
                    <View style={styles.posterBox}>
                      {item.backdropUrl ? (
                        <Image
                          source={{ uri: item.backdropUrl }}
                          style={styles.posterImg}
                          contentFit="cover"
                        />
                      ) : (
                        <Ionicons name="film-outline" size={22} color={PRISM_COLORS.titanium} />
                      )}
                    </View>

                    <View style={styles.mediaBody}>
                      <View style={styles.mediaTopRow}>
                        <Text style={styles.mediaTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <View
                          style={[
                            styles.statusBadge,
                            isDone ? styles.statusDone : styles.statusActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              isDone ? styles.statusTextDone : styles.statusTextActive,
                            ]}
                          >
                            {isDone ? 'HAZIR' : isDownloading ? `%${pct}` : 'DURAKLATILDI'}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.mediaSub} numberOfLines={1}>
                        {item.sizeLabel || 'Medya'} · {item.subtitle || 'Çevrimdışı'}
                      </Text>

                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${pct}%` },
                            isDone && styles.progressFillDone,
                          ]}
                        />
                      </View>
                    </View>
                  </PrismPressable>

                  {/* Capsule Control Buttons */}
                  <View style={styles.capsuleControls}>
                    {isDone ? (
                      <PrismPressable style={styles.capsulePrimary} onPress={() => handlePlay(item)}>
                        <Ionicons name="play" size={14} color="#000000" />
                        <Text style={styles.capsulePrimaryText}>Oynat</Text>
                      </PrismPressable>
                    ) : isDownloading ? (
                      <PrismPressable
                        style={styles.capsuleSecondary}
                        onPress={() => pauseOfflineDownload(item, updateDownloadProgress)}
                      >
                        <Ionicons name="pause" size={14} color={PRISM_COLORS.titanium} />
                        <Text style={styles.capsuleSecondaryText}>Duraklat</Text>
                      </PrismPressable>
                    ) : (
                      <PrismPressable
                        style={styles.capsulePrimary}
                        onPress={() =>
                          item.resumableData
                            ? resumeOfflineDownload(item, updateDownloadProgress)
                            : startOfflineDownload(item, updateDownloadProgress)
                        }
                      >
                        <Ionicons name="play" size={14} color="#000000" />
                        <Text style={styles.capsulePrimaryText}>Devam Et</Text>
                      </PrismPressable>
                    )}

                    <PrismPressable
                      style={styles.capsuleDelete}
                      onPress={async () => {
                        await removeOfflineDownload(item);
                        removeDownloadState(item.id);
                      }}
                      accessibilityLabel="İndirmeyi sil"
                    >
                      <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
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
  content: { paddingHorizontal: 14, gap: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  settingsOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeCard: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    padding: 18,
    gap: 14,
  },
  gaugeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gaugeLabel: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  gaugeValue: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  gaugePctBadge: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  gaugePctText: {
    color: PRISM_COLORS.titaniumBright,
    fontSize: 15,
    fontWeight: '800',
  },
  gaugeTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: PRISM_COLORS.titanium,
  },
  gaugeStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  gaugeStatPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    paddingVertical: 8,
  },
  gaugeStatText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  sectionKicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  emptyCard: {
    ...BENTO_CARD_STYLE,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  cardsList: { gap: 12 },
  mediaCard: {
    ...BENTO_CARD_STYLE,
    padding: 12,
    gap: 12,
  },
  mediaMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  posterBox: {
    width: 62,
    height: 84,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  mediaBody: { flex: 1, gap: 6 },
  mediaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mediaTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusDone: {
    backgroundColor: 'rgba(48, 209, 88, 0.14)',
  },
  statusActive: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
  },
  statusText: { fontSize: 10, fontWeight: '800' },
  statusTextDone: { color: PRISM_COLORS.emeraldOk },
  statusTextActive: { color: PRISM_COLORS.titaniumBright },
  mediaSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: PRISM_COLORS.titanium,
    borderRadius: 3,
  },
  progressFillDone: {
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  capsuleControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  capsulePrimary: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  capsulePrimaryText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  capsuleSecondary: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  capsuleSecondaryText: {
    color: PRISM_COLORS.titanium,
    fontSize: 13,
    fontWeight: '700',
  },
  capsuleDelete: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
