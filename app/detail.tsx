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
import { LinearGradient } from 'expo-linear-gradient';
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
        <Text style={{ color: '#fff', fontSize: 15 }}>İçerik bulunamadı.</Text>
        <PrismPressable style={styles.primaryBtn} onPress={() => router.back()}>
          <Text style={styles.primaryBtnText}>Geri dön</Text>
        </PrismPressable>
      </View>
    );
  }

  const isFav = favorites.includes(item.id);
  const existingDl = downloads.find((d) => d.streamId === item.id);
  const heroUri = vodInfo?.backdropUrl || item.backdropUrl || item.logoUrl;
  const plot = vodInfo?.plot || item.plot || 'Bu içerik hakkında özet bilgisi bulunmuyor.';
  const rating = vodInfo?.rating || item.rating;
  const year = vodInfo?.year || item.year;
  const genre = vodInfo?.genre || item.genre;
  const duration = vodInfo?.durationLabel || item.durationLabel;
  const resumeSec = progress && !progress.completed ? progress.positionSec : 0;

  const metaLine = [year, genre, duration, rating ? `★ ${rating}` : null].filter(Boolean).join(' · ');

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
      backdropUrl: heroUri,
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
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroWrap}>
          {heroUri ? (
            <Image source={{ uri: heroUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: PRISM_COLORS.bentoBase }]} />
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.1)', 'rgba(0,0,0,0.86)', '#000000']}
            locations={[0, 0.35, 0.78, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.topNav, { paddingTop: insets.top + 12 }]}>
            <PrismPressable style={styles.orbBtn} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </PrismPressable>
            <PrismPressable style={styles.orbBtn} onPress={() => toggleFavorite(item.id)}>
              <Ionicons
                name={isFav ? 'star' : 'star-outline'}
                size={19}
                color="#FFFFFF"
              />
            </PrismPressable>
          </View>
        </View>

        <View style={styles.infoBlock}>
          <Text style={styles.title}>{item.name}</Text>
          {metaLine ? <Text style={styles.metaLine}>{metaLine}</Text> : null}

          <View style={styles.actionsRow}>
            <PrismPressable
              style={styles.primaryBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setNowPlaying(item, { seekSec: resumeSec });
                router.push('/player');
              }}
            >
              <Ionicons name="play" size={16} color="#000000" />
              <Text style={styles.primaryBtnText}>
                {resumeSec > 10 ? `Devam et (${fmtTime(resumeSec)})` : 'İzle'}
              </Text>
            </PrismPressable>

            {item.kind === 'movie' ? (
              <PrismPressable style={styles.secondaryBtn} onPress={handleDownload}>
                <Ionicons
                  name={existingDl?.status === 'done' ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.secondaryBtnText}>
                  {existingDl?.status === 'done'
                    ? 'İndirildi'
                    : existingDl?.status === 'downloading'
                      ? `%${Math.round(existingDl.progress * 100)}`
                      : 'İndir'}
                </Text>
              </PrismPressable>
            ) : null}
          </View>

          <Text style={styles.plot}>{plot}</Text>
        </View>

        {item.kind === 'series' ? (
          <View style={styles.episodesWrap}>
            <Text style={styles.sectionTitle}>Bölümler</Text>
            {epLoading ? (
              <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 20 }} />
            ) : episodes.length === 0 ? (
              <View style={styles.emptyEpCard}>
                <Text style={styles.emptyEpText}>
                  Bölüm listesi doğrudan oynatma veya Xtream API üzerinden yüklenir.
                </Text>
              </View>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.seasonRow}
                >
                  {seasons.map((s) => {
                    const active = s === selectedSeason;
                    return (
                      <PrismPressable
                        key={s}
                        style={[styles.seasonPill, active && styles.seasonPillActive]}
                        onPress={() => setSelectedSeason(s)}
                      >
                        <Text style={[styles.seasonText, active && styles.seasonTextActive]}>
                          {s}. sezon
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.epList}>
                  {currentSeasonEps.map((ep, idx) => {
                    const wp = epProgressMap[ep.id];
                    const pct = wp && wp.durationSec > 0 ? Math.min(1, wp.positionSec / wp.durationSec) : 0;
                    const isLast = idx === currentSeasonEps.length - 1;
                    return (
                      <PrismPressable
                        key={ep.id}
                        style={[styles.epRow, !isLast && styles.rowBorder]}
                        onPress={() => {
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
                        <Text style={styles.epNumText}>{ep.episodeNum}</Text>
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={styles.epTitle} numberOfLines={1}>
                            {ep.title}
                          </Text>
                          <Text style={styles.epSub} numberOfLines={1}>
                            {ep.durationLabel || 'Bölüm'}
                          </Text>
                          {pct > 0 ? (
                            <View style={styles.epTrack}>
                              <View style={[styles.epFill, { width: `${Math.round(pct * 100)}%` }]} />
                            </View>
                          ) : null}
                        </View>
                        <Ionicons name="play" size={16} color={PRISM_COLORS.textMuted} />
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
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  heroWrap: { height: 340, justifyContent: 'space-between' },
  topNav: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  orbBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(28, 28, 30, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBlock: {
    paddingHorizontal: 16,
    marginTop: -24,
    gap: 10,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  metaLine: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: { color: '#000000', fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '500' },
  plot: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  episodesWrap: { marginTop: 24, paddingHorizontal: 16, gap: 12 },
  sectionTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  emptyEpCard: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 12,
    padding: 16,
  },
  emptyEpText: { color: PRISM_COLORS.textMuted, fontSize: 13 },
  seasonRow: { gap: 8 },
  seasonPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  seasonPillActive: {
    backgroundColor: '#FFFFFF',
  },
  seasonText: { color: PRISM_COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  seasonTextActive: { color: '#000000', fontWeight: '600' },
  epList: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    overflow: 'hidden',
  },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  epNumText: {
    color: PRISM_COLORS.textMuted,
    fontSize: 15,
    fontWeight: '600',
    width: 24,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  epTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  epSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  epTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
    marginTop: 2,
  },
  epFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
});
