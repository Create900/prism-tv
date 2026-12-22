import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { usePrismStore } from '@/store/usePrismStore';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { getStreamById, getWatchProgressForSeries, getWatchProgressForStream } from '@/db/database';
import { fetchXtreamSeriesEpisodes, fetchXtreamVodInfo } from '@/providers/xtreamAdapter';
import {
  isDownloadActive,
  isHlsDownloadUrl,
  startOfflineDownload,
} from '@/services/downloadManager';
import { SeriesEpisode, StreamItem, VodDetailInfo, WatchProgress } from '@/types/iptv';

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function DetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    favorites,
    downloads,
    toggleFavorite,
    setNowPlaying,
    upsertDownloadState,
    updateDownloadProgress,
  } = usePrismStore();

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const [item, setItem] = useState<StreamItem | null>(null);
  const [vodInfo, setVodInfo] = useState<VodDetailInfo | null>(null);
  const [episodes, setEpisodes] = useState<SeriesEpisode[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [progress, setProgress] = useState<WatchProgress | null>(null);
  const [epProgressMap, setEpProgressMap] = useState<Record<string, WatchProgress>>({});
  const [loading, setLoading] = useState(true);
  const [epLoading, setEpLoading] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([getStreamById(id), getWatchProgressForStream(id)])
      .then(async ([stream, wp]) => {
        setItem(stream);
        setProgress(wp);
        if (!stream || !activeProfile || activeProfile.type !== 'xtream' || !stream.remoteId) {
          return;
        }
        if (stream.kind === 'movie') {
          const info = await fetchXtreamVodInfo(activeProfile, stream.remoteId);
          setVodInfo(info);
        } else if (stream.kind === 'series') {
          setEpLoading(true);
          try {
            const [eps, epProg] = await Promise.all([
              fetchXtreamSeriesEpisodes(activeProfile, stream.remoteId),
              getWatchProgressForSeries(stream.id),
            ]);
            setEpisodes(eps);
            setEpProgressMap(epProg);
            if (eps.length > 0) setSelectedSeason(eps[0].seasonNum);
          } catch {
            setEpisodes([]);
          } finally {
            setEpLoading(false);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [id, activeProfile]);

  const seasons = useMemo(() => {
    const s = new Set<number>();
    episodes.forEach((e) => s.add(e.seasonNum));
    return Array.from(s).sort((a, b) => a - b);
  }, [episodes]);

  const currentSeasonEps = useMemo(
    () => episodes.filter((e) => e.seasonNum === selectedSeason),
    [episodes, selectedSeason]
  );

  if (loading) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color="#FFFFFF" size="large" />
      </View>
    );
  }

  if (!item) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text style={styles.notFoundText}>İçerik bulunamadı.</Text>
        <PrismPressable style={styles.primaryBtn} onPress={() => router.back()}>
          <Text style={styles.primaryBtnText}>Geri dön</Text>
        </PrismPressable>
      </View>
    );
  }

  const isFav = favorites.includes(item.id);
  const existingDl = downloads.find((d) => d.streamId === item.id);
  const posterUri = item.logoUrl || vodInfo?.backdropUrl || item.backdropUrl;
  const plot = vodInfo?.plot || item.plot || 'Bu içerik hakkında özet bilgisi bulunmuyor.';
  const rating = vodInfo?.rating || item.rating;
  const year = vodInfo?.year || item.year;
  const genre = vodInfo?.genre || item.genre;
  const duration = vodInfo?.durationLabel || item.durationLabel;
  const resumeSec = progress && !progress.completed ? progress.positionSec : 0;

  const metaParts = [year, duration, rating ? `★ ${rating}` : null].filter(Boolean);

  const handleDownload = async () => {
    if (isHlsDownloadUrl(item.streamUrl)) {
      Alert.alert('HLS akışı', 'm3u8 canlı/HLS akışları yerine MP4/MKV dosyaları indirilebilir.');
      return;
    }
    if (isDownloadActive(item.id) || existingDl?.status === 'downloading') return;
    const dlItem = {
      id: `dl_${item.id}`,
      streamId: item.id,
      title: item.name,
      subtitle: `${item.containerExt?.toUpperCase() || 'MP4'} · Çevrimdışı`,
      remoteUrl: item.streamUrl,
      localUri: '',
      backdropUrl: posterUri,
      progress: 0.05,
      sizeLabel: 'Başlatılıyor',
      status: 'downloading' as const,
    };
    upsertDownloadState(dlItem);
    await startOfflineDownload(dlItem, updateDownloadProgress);
  };

  return (
    <View style={styles.root}>
      <SpatialBackdrop />

      {/* Top Navigation */}
      <View style={[styles.navBar, { paddingTop: insets.top + 8 }]}>
        <PrismPressable style={styles.navOrb} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
        </PrismPressable>

        <PrismPressable style={styles.navOrb} onPress={() => toggleFavorite(item.id)}>
          <Ionicons name={isFav ? 'star' : 'star-outline'} size={18} color="#FFFFFF" />
        </PrismPressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Split Header: Left Vertical Poster + Right Meta & Plot */}
        <View style={styles.splitHeader}>
          <View style={styles.posterBox}>
            {posterUri ? (
              <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
            ) : (
              <View style={styles.posterFallback}>
                <Ionicons
                  name={item.kind === 'series' ? 'albums-outline' : 'film-outline'}
                  size={28}
                  color={PRISM_COLORS.textMuted}
                />
              </View>
            )}
          </View>

          <View style={styles.metaCol}>
            <Text style={styles.title} numberOfLines={3}>
              {item.name}
            </Text>

            {metaParts.length > 0 ? (
              <Text style={styles.metaLine} numberOfLines={1}>
                {metaParts.join(' · ')}
              </Text>
            ) : null}

            {genre ? (
              <View style={styles.genrePill}>
                <Text style={styles.genreText} numberOfLines={1}>
                  {genre}
                </Text>
              </View>
            ) : null}

            <Text style={styles.plotText} numberOfLines={5}>
              {plot}
            </Text>
          </View>
        </View>

        {/* Single Full-Width Primary Action Button */}
        <PrismPressable
          style={styles.primaryBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setNowPlaying(item, { seekSec: resumeSec });
            router.push('/player');
          }}
        >
          <Ionicons name="play" size={17} color="#000000" />
          <Text style={styles.primaryBtnText}>
            {resumeSec > 10 ? `Devam Et (${fmtTime(resumeSec)})` : 'Şimdi İzle'}
          </Text>
        </PrismPressable>

        {/* Compact Offline Download Row for Movies */}
        {item.kind === 'movie' ? (
          <PrismPressable style={styles.downloadRow} onPress={handleDownload}>
            <View style={styles.downloadLeft}>
              <Ionicons
                name={existingDl?.status === 'done' ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                size={19}
                color="#FFFFFF"
              />
              <Text style={styles.downloadLabel}>
                {existingDl?.status === 'done'
                  ? 'Cihaza İndirildi'
                  : existingDl?.status === 'downloading'
                    ? `İndiriliyor · %${Math.round(existingDl.progress * 100)}`
                    : 'Çevrimdışı İzlemek İçin İndir'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={PRISM_COLORS.textMuted} />
          </PrismPressable>
        ) : null}

        {/* Series Season Tabs & Numbered Episode List */}
        {item.kind === 'series' ? (
          <View style={styles.episodesSection}>
            <Text style={styles.sectionTitle}>Bölümler</Text>

            {epLoading ? (
              <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 24 }} />
            ) : episodes.length === 0 ? (
              <View style={styles.emptyEpCard}>
                <Text style={styles.emptyEpText}>
                  Bölüm listesi Xtream API üzerinden yüklenir veya doğrudan oynatılır.
                </Text>
              </View>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.seasonTabs}
                >
                  {seasons.map((s) => {
                    const active = s === selectedSeason;
                    return (
                      <PrismPressable
                        key={s}
                        style={[styles.seasonTab, active && styles.seasonTabActive]}
                        onPress={() => setSelectedSeason(s)}
                      >
                        <Text style={[styles.seasonTabText, active && styles.seasonTabTextActive]}>
                          {s}. Sezon
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.episodeGroup}>
                  {currentSeasonEps.map((ep, idx) => {
                    const wp = epProgressMap[ep.id];
                    const pct = wp && wp.durationSec > 0 ? Math.min(1, wp.positionSec / wp.durationSec) : 0;
                    const isLast = idx === currentSeasonEps.length - 1;
                    const numLabel = String(ep.episodeNum).padStart(2, '0');

                    return (
                      <PrismPressable
                        key={ep.id}
                        style={[styles.epRow, !isLast && styles.rowBorder]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setNowPlaying(
                            {
                              ...item,
                              id: ep.id,
                              name: `${item.name} · S${ep.seasonNum}B${ep.episodeNum}`,
                              streamUrl: ep.streamUrl,
                              containerExt: ep.containerExt,
                            },
                            { episodeQueue: currentSeasonEps, seekSec: wp?.positionSec || 0 }
                          );
                          router.push('/player');
                        }}
                      >
                        <Text style={styles.epNum}>{numLabel}</Text>
                        <View style={styles.epBody}>
                          <Text style={styles.epTitle} numberOfLines={1}>
                            {ep.title}
                          </Text>
                          <Text style={styles.epSub} numberOfLines={1}>
                            {ep.durationLabel || 'Bölüm'}
                          </Text>
                          {pct > 0 ? (
                            <View style={styles.epProgressTrack}>
                              <View style={[styles.epProgressFill, { width: `${Math.round(pct * 100)}%` }]} />
                            </View>
                          ) : null}
                        </View>
                        <View style={styles.epPlayCircle}>
                          <Ionicons name="play" size={13} color="#FFFFFF" />
                        </View>
                      </PrismPressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  center: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  notFoundText: { color: '#FFFFFF', fontSize: 16, fontWeight: '500' },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  navOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 16,
  },
  splitHeader: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
  },
  posterBox: {
    width: 118,
    height: 177,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.bentoBorderStrong,
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  posterFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  metaCol: {
    flex: 1,
    gap: 6,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.4,
    lineHeight: 26,
  },
  metaLine: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  genrePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  genreText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  plotText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  primaryBtn: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '700',
  },
  downloadRow: {
    height: 46,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  downloadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  downloadLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  episodesSection: {
    gap: 12,
    marginTop: 4,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  emptyEpCard: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    padding: 18,
  },
  emptyEpText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  seasonTabs: {
    gap: 8,
  },
  seasonTab: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonTabActive: {
    backgroundColor: '#FFFFFF',
  },
  seasonTabText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  seasonTabTextActive: {
    color: '#000000',
  },
  episodeGroup: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 14,
    overflow: 'hidden',
  },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  epNum: {
    width: 24,
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  epBody: {
    flex: 1,
    gap: 3,
  },
  epTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  epSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  epProgressTrack: {
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginTop: 4,
    overflow: 'hidden',
  },
  epProgressFill: {
    height: 2.5,
    backgroundColor: '#FFFFFF',
  },
  epPlayCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
