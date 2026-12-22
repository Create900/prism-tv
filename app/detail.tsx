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
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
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
        <ActivityIndicator color={PRISM_COLORS.titanium} size="large" />
      </View>
    );
  }

  if (!item) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text style={{ color: '#fff', fontSize: 15 }}>İçerik bulunamadı.</Text>
        <PrismPressable style={styles.primaryBtn} onPress={() => router.back()}>
          <Text style={styles.primaryBtnText}>Geri Dön</Text>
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

  const handleDownload = async () => {
    if (isHlsDownloadUrl(item.streamUrl)) {
      Alert.alert('HLS Akışı', 'm3u8 canlı/HLS akışları yerine MP4/MKV dosyaları indirilebilir.');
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
        {/* Full-Bleed Poster Hero */}
        <View style={styles.heroWrap}>
          {heroUri ? (
            <Image source={{ uri: heroUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: PRISM_COLORS.bentoBase }]} />
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.1)', 'rgba(0,0,0,0.85)', '#000000']}
            locations={[0, 0.35, 0.78, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.topNav, { paddingTop: insets.top + 10 }]}>
            <PrismPressable style={styles.orbBtn} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </PrismPressable>
            <PrismPressable style={styles.orbBtn} onPress={() => toggleFavorite(item.id)}>
              <Ionicons
                name={isFav ? 'star' : 'star-outline'}
                size={19}
                color={isFav ? PRISM_COLORS.titanium : '#FFFFFF'}
              />
            </PrismPressable>
          </View>
        </View>

        {/* Yüzen Konsol (Floating Bento Console) */}
        <View style={styles.consoleCard}>
          <View style={styles.metaChips}>
            {rating ? (
              <View style={styles.titaniumChip}>
                <Ionicons name="star" size={11} color="#000000" />
                <Text style={styles.titaniumChipText}>{rating}</Text>
              </View>
            ) : null}
            {year ? (
              <View style={styles.darkChip}>
                <Text style={styles.darkChipText}>{year}</Text>
              </View>
            ) : null}
            {duration ? (
              <View style={styles.darkChip}>
                <Text style={styles.darkChipText}>{duration}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.title}>{item.name}</Text>
          {genre ? <Text style={styles.genre}>{genre}</Text> : null}

          <View style={styles.consoleActions}>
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

            {item.kind === 'movie' ? (
              <PrismPressable style={styles.secondaryBtn} onPress={handleDownload}>
                <Ionicons
                  name={existingDl?.status === 'done' ? 'checkmark-circle' : 'cloud-download-outline'}
                  size={18}
                  color={PRISM_COLORS.titanium}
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

        {/* Series Seasons & Episodes */}
        {item.kind === 'series' ? (
          <View style={styles.episodesWrap}>
            <Text style={styles.sectionKicker}>SEZONLAR & BÖLÜMLER</Text>
            {epLoading ? (
              <ActivityIndicator color={PRISM_COLORS.titanium} style={{ marginVertical: 20 }} />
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
                          {s}. Sezon
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.epList}>
                  {currentSeasonEps.map((ep) => {
                    const wp = epProgressMap[ep.id];
                    const pct = wp && wp.durationSec > 0 ? Math.min(1, wp.positionSec / wp.durationSec) : 0;
                    return (
                      <PrismPressable
                        key={ep.id}
                        style={styles.epCard}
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
                        <View style={styles.epNumBadge}>
                          <Text style={styles.epNumText}>{ep.episodeNum}</Text>
                        </View>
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
                        <Ionicons name="play-circle" size={26} color={PRISM_COLORS.titanium} />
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
    paddingHorizontal: 14,
  },
  orbBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(13, 14, 18, 0.84)',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consoleCard: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    marginHorizontal: 14,
    marginTop: -44,
    padding: 18,
    gap: 10,
  },
  metaChips: { flexDirection: 'row', gap: 8 },
  titaniumChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PRISM_COLORS.titanium,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  titaniumChipText: { color: '#000000', fontSize: 11, fontWeight: '800' },
  darkChip: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  darkChipText: { color: PRISM_COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  genre: { color: PRISM_COLORS.titanium, fontSize: 13, fontWeight: '600' },
  consoleActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 15,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryBtnText: { color: '#000000', fontSize: 14, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: 15,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryBtnText: { color: PRISM_COLORS.titanium, fontSize: 14, fontWeight: '700' },
  plot: { color: PRISM_COLORS.textSecondary, fontSize: 13, lineHeight: 20, marginTop: 4 },
  episodesWrap: { marginTop: 20, paddingHorizontal: 14, gap: 12 },
  sectionKicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  emptyEpCard: { ...BENTO_CARD_STYLE, padding: 16 },
  emptyEpText: { color: PRISM_COLORS.textMuted, fontSize: 13 },
  seasonRow: { gap: 8 },
  seasonPill: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  seasonPillActive: {
    backgroundColor: PRISM_COLORS.titanium,
    borderColor: PRISM_COLORS.titanium,
  },
  seasonText: { color: PRISM_COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  seasonTextActive: { color: '#000000', fontWeight: '800' },
  epList: { gap: 10 },
  epCard: {
    ...BENTO_CARD_STYLE,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  epNumBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  epNumText: { color: PRISM_COLORS.titaniumBright, fontSize: 14, fontWeight: '800' },
  epTitle: { color: PRISM_COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  epSub: { color: PRISM_COLORS.textMuted, fontSize: 11 },
  epTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: PRISM_COLORS.bentoElevated,
    overflow: 'hidden',
  },
  epFill: { height: '100%', backgroundColor: PRISM_COLORS.titanium },
});
