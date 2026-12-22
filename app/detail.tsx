import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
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
import { usePrismStore } from '@/store/usePrismStore';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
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
        <Pressable style={styles.playBtn} onPress={() => router.back()}>
          <Text style={styles.playBtnText}>Geri Dön</Text>
        </Pressable>
      </View>
    );
  }

  const isFav = favorites.includes(item.id);
  const heroImg = vodInfo?.backdropUrl || item.backdropUrl || item.logoUrl;
  const plot = vodInfo?.plot || item.plot || '';
  const rating = vodInfo?.rating || item.rating;
  const year = vodInfo?.year || item.year;
  const genre = vodInfo?.genre || item.genre;
  const duration = vodInfo?.durationLabel || item.durationLabel;

  const startDownload = (title: string, url: string, streamId: string) => {
    if (isHlsDownloadUrl(url)) {
      Alert.alert(
        'İndirilemez Format',
        'HLS (.m3u8) canlı/parçalı yayınlar çevrimdışı indirilemez. Yalnızca doğrudan video dosyaları (.mp4, .mkv vb.) indirilebilir.'
      );
      return;
    }
    const dlId = `dl-${streamId}`;
    const existing = downloads.find((d) => d.id === dlId);
    if (isDownloadActive(dlId) || existing?.status === 'downloading') {
      Alert.alert('Zaten İndiriliyor', `${title} şu anda indiriliyor.`);
      return;
    }
    if (existing?.status === 'done' && existing.localUri) {
      Alert.alert('Zaten İndirildi', `${title} çevrimdışı arşivde mevcut.`);
      return;
    }
    const dl = {
      id: dlId,
      streamId,
      title,
      subtitle: `${item.containerExt?.toUpperCase() || 'Video'}`,
      remoteUrl: url,
      localUri: '',
      backdropUrl: heroImg,
      progress: 0,
      sizeLabel: 'İndiriliyor',
      status: 'downloading' as const,
    };
    upsertDownloadState(dl);
    Alert.alert('İndirme Başladı', `${title} çevrimdışı arşive ekleniyor.`);
    startOfflineDownload(dl, updateDownloadProgress).catch((err) => {
      const msg = err instanceof Error ? err.message : 'İndirme başlatılamadı.';
      Alert.alert('İndirme Hatası', msg);
    });
  };

  const playEpisode = (ep: SeriesEpisode) => {
    const epId = `${item.id}_ep_${ep.id}`;
    const epStream: StreamItem = {
      id: epId,
      profileId: item.profileId,
      categoryId: item.categoryId,
      kind: 'series',
      name: `${item.name} · S${ep.seasonNum} B${ep.episodeNum}`,
      streamUrl: ep.streamUrl,
      logoUrl: item.logoUrl,
      backdropUrl: ep.stillUrl || heroImg,
      containerExt: ep.containerExt,
      epgNow: ep.title,
      engineHint: ep.containerExt === 'mkv' || ep.containerExt === 'avi' ? 'VLCKit' : 'AVPlayer',
    };
    const epWp = epProgressMap[epId];
    setNowPlaying(epStream, {
      episodeQueue: episodes,
      seekSec: epWp && !epWp.completed && epWp.positionSec > 15 ? epWp.positionSec : 0,
    });
    router.push('/player');
  };

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 + insets.bottom }}>
        <View style={styles.hero}>
          {heroImg ? (
            <Image source={{ uri: heroImg }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: '#14161F' }]} />
          )}
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', '#05060B']} style={StyleSheet.absoluteFill} />
          <Pressable
            style={[styles.closeWrap, { top: Math.max(insets.top + 8, 18), right: Math.max(insets.right + 16, 16) }]}
            onPress={() => router.back()}
          >
            <LiquidGlassSurface style={styles.closeBtn} interactive>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
        </View>

        <View style={styles.body}>
          <View style={styles.badgeRow}>
            {item.containerExt ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{item.containerExt.toUpperCase()}</Text>
              </View>
            ) : null}
            {vodInfo?.videoCodec ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{vodInfo.videoCodec.toUpperCase()}</Text>
              </View>
            ) : null}
            {vodInfo?.audioCodec ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{vodInfo.audioCodec.toUpperCase()}</Text>
              </View>
            ) : null}
            {rating ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>IMDb {rating}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.meta}>
            {[year, genre, duration].filter(Boolean).join(' · ') || 'Film / Dizi'}
          </Text>
          {plot ? <Text style={styles.plot}>{plot}</Text> : null}

          {item.kind === 'movie' ? (
            <View style={styles.actions}>
              <Pressable
                style={[styles.playBtn, { flex: 1 }]}
                onPress={() => {
                  setNowPlaying(item, {
                    seekSec: progress && !progress.completed ? progress.positionSec : 0,
                  });
                  router.push('/player');
                }}
              >
                <Ionicons name="play" size={18} color="#000000" />
                <Text style={styles.playBtnText}>
                  {progress && !progress.completed && progress.positionSec > 15
                    ? `Devam Et (${fmtTime(progress.positionSec)})`
                    : 'Şimdi İzle'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.iconBtn}
                onPress={() => toggleFavorite(item.id)}
                accessibilityRole="button"
                accessibilityLabel={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
              >
                <Ionicons name={isFav ? 'star' : 'star-outline'} size={20} color={isFav ? '#FFD60A' : '#FFFFFF'} />
              </Pressable>
              <Pressable
                style={styles.iconBtn}
                onPress={() => startDownload(item.name, item.streamUrl, item.id)}
                accessibilityRole="button"
                accessibilityLabel="Çevrimdışı indir"
              >
                <Ionicons name="arrow-down-circle-outline" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <View style={{ marginTop: 6 }}>
              {epLoading ? (
                <ActivityIndicator color="#FFFFFF" style={{ paddingVertical: 20 }} />
              ) : seasons.length > 0 ? (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
                    {seasons.map((s) => (
                      <Pressable
                        key={s}
                        style={[styles.seasonPill, selectedSeason === s && styles.seasonPillActive]}
                        onPress={() => setSelectedSeason(s)}
                      >
                        <Text style={[styles.seasonText, selectedSeason === s && styles.seasonTextActive]}>
                          {s}. Sezon
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <View style={styles.epCard}>
                    {currentSeasonEps.map((ep) => (
                      <View key={ep.id} style={styles.epRow}>
                        <Pressable style={styles.epMain} onPress={() => playEpisode(ep)}>
                          <View style={styles.epNumBox}>
                            <Text style={styles.epNum}>{ep.episodeNum}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.epTitle} numberOfLines={1}>{ep.title}</Text>
                            <Text style={styles.epSub} numberOfLines={1}>
                              {[
                                ep.durationLabel,
                                ep.containerExt?.toUpperCase(),
                                epProgressMap[`${item.id}_ep_${ep.id}`]?.positionSec
                                  ? `${fmtTime(epProgressMap[`${item.id}_ep_${ep.id}`].positionSec)} izlendi`
                                  : undefined,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>
                        </Pressable>
                        <Pressable
                          style={styles.epDlBtn}
                          onPress={() => startDownload(`${item.name} S${ep.seasonNum}B${ep.episodeNum}`, ep.streamUrl, `${item.id}_${ep.id}`)}
                          accessibilityRole="button"
                          accessibilityLabel={`${ep.title} bölümünü indir`}
                        >
                          <Ionicons name="arrow-down-circle-outline" size={20} color="rgba(255,255,255,0.75)" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>
                  Bu dizi için bölüm listesi alınamadı.
                </Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#05060B' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  hero: { height: 290, width: '100%' },
  closeWrap: { position: 'absolute', top: 18, right: 16 },
  closeBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 18, marginTop: -22 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  chipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  meta: { color: 'rgba(235,235,245,0.58)', fontSize: 13, marginTop: 6, marginBottom: 12 },
  plot: { color: 'rgba(235,235,245,0.82)', fontSize: 14, lineHeight: 20, marginBottom: 20 },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  playBtn: {
    height: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  playBtnText: { color: '#000000', fontSize: 15, fontWeight: '800' },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonPill: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center' },
  seasonPillActive: { backgroundColor: '#FFFFFF' },
  seasonText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '700' },
  seasonTextActive: { color: '#000000' },
  epCard: { backgroundColor: '#111218', borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)' },
  epRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  epMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  epNumBox: { width: 32, height: 32, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  epNum: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  epTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  epSub: { color: 'rgba(235,235,245,0.52)', fontSize: 11.5, marginTop: 2 },
  epDlBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
