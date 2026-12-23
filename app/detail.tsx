import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { getStreamById, getWatchProgressForSeries, getWatchProgressForStream } from '@/db/database';
import { fetchXtreamSeriesEpisodes, fetchXtreamVodInfo } from '@/providers/xtreamAdapter';
import { fetchStalkerSeriesEpisodes } from '@/providers/stalkerAdapter';
import {
  enqueueOfflineDownloads,
  isDownloadQueued,
  isHlsDownloadUrl,
  pauseOfflineDownload,
  removeOfflineDownload,
  resolveLocalDownloadUri,
  resumeOfflineDownload,
  startOfflineDownload,
} from '@/services/downloadManager';
import { fetchOrGetTmdbEnrichment } from '@/services/tmdbService';
import {
  DownloadItem,
  SeriesEpisode,
  StreamItem,
  TmdbEnrichment,
  VodDetailInfo,
  WatchProgress,
} from '@/types/iptv';

export default function DetailScreen() {
  const params = useLocalSearchParams<{ id?: string; streamId?: string }>();
  const targetId = params.id || params.streamId;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    favorites,
    downloads,
    tmdbApiKey,
    toggleFavorite,
    setNowPlaying,
    upsertDownloadState,
    updateDownloadProgress,
    removeDownloadState,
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
  const [tmdbMeta, setTmdbMeta] = useState<TmdbEnrichment | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!targetId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setTmdbMeta(null);
    Promise.all([getStreamById(targetId), getWatchProgressForStream(targetId)])
      .then(async ([stream, wp]) => {
        if (cancelled) return;
        setItem(stream);
        setProgress(wp);
        if (stream && (stream.kind === 'movie' || stream.kind === 'series')) {
          fetchOrGetTmdbEnrichment(stream, tmdbApiKey)
            .then((meta) => {
              if (!cancelled && meta) setTmdbMeta(meta);
            })
            .catch(() => {});
        }
        const profile = usePrismStore.getState().profiles.find((p) => p.id === activeProfileId) ?? null;
        if (!stream || !profile || !stream.remoteId) {
          return;
        }
        if (profile.type === 'xtream' && stream.kind === 'movie') {
          const info = await fetchXtreamVodInfo(profile, stream.remoteId);
          if (!cancelled) setVodInfo(info);
        } else if (stream.kind === 'series' && (profile.type === 'xtream' || profile.type === 'stalker')) {
          setEpLoading(true);
          try {
            const [eps, epProg] = await Promise.all([
              profile.type === 'stalker'
                ? fetchStalkerSeriesEpisodes(profile, stream.remoteId)
                : fetchXtreamSeriesEpisodes(profile, stream.remoteId),
              getWatchProgressForSeries(stream.id),
            ]);
            if (cancelled) return;
            setEpisodes(eps);
            setEpProgressMap(epProg);
            if (eps.length > 0) setSelectedSeason(eps[0].seasonNum);
          } catch {
            if (!cancelled) setEpisodes([]);
          } finally {
            if (!cancelled) setEpLoading(false);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetId, activeProfileId, tmdbApiKey]);

  useFocusEffect(
    useCallback(() => {
      if (!targetId) return;
      getWatchProgressForStream(targetId)
        .then((wp) => setProgress(wp))
        .catch(() => {});
      if (item?.kind === 'series') {
        getWatchProgressForSeries(item.id)
          .then((epProg) => setEpProgressMap(epProg))
          .catch(() => {});
      }
    }, [targetId, item?.id, item?.kind])
  );

  const seasons = useMemo(() => {
    const s = new Set<number>();
    episodes.forEach((e) => s.add(e.seasonNum));
    return Array.from(s).sort((a, b) => a - b);
  }, [episodes]);

  const currentSeasonEps = useMemo(
    () => episodes.filter((e) => e.seasonNum === selectedSeason),
    [episodes, selectedSeason]
  );

  const isFav = item ? favorites.includes(item.id) : false;

  const targetResumeEp = useMemo(() => {
    if (!item || item.kind !== 'series' || episodes.length === 0) return null;
    let bestEp: SeriesEpisode | null = null;
    let bestTime = '';
    for (const ep of episodes) {
      const wp = epProgressMap[`${item.id}_ep_${ep.id}`];
      if (wp && wp.positionSec > 5 && !wp.completed && wp.updatedAt >= bestTime) {
        bestTime = wp.updatedAt;
        bestEp = ep;
      }
    }
    return bestEp ?? currentSeasonEps[0] ?? episodes[0] ?? null;
  }, [item, episodes, currentSeasonEps, epProgressMap]);

  const playMainWithSeek = (forceRestart: boolean) => {
    if (!item) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (item.kind === 'series' && targetResumeEp) {
      const epStreamId = `${item.id}_ep_${targetResumeEp.id}`;
      const matchedOffline = downloads.find(
        (d) =>
          (d.id === `dl-${item.id}-ep-${targetResumeEp.id}` || d.streamId === epStreamId) &&
          d.status === 'done' &&
          Boolean(d.localUri)
      );
      const resolvedUrl = matchedOffline
        ? resolveLocalDownloadUri(matchedOffline.localUri)
        : targetResumeEp.streamUrl;
      const isAvFile = /\.(mp4|m4v|mov)(\?|$)/i.test(resolvedUrl);
      const epStream: StreamItem = {
        ...item,
        id: epStreamId,
        name: `${item.name} · S${targetResumeEp.seasonNum} B${targetResumeEp.episodeNum}`,
        streamUrl: resolvedUrl,
        containerExt: targetResumeEp.containerExt,
        engineHint: matchedOffline ? (isAvFile ? 'AVPlayer' : 'VLCKit') : item.engineHint,
      };
      setNowPlaying(epStream, {
        seekSec: forceRestart ? 0 : (epProgressMap[epStreamId]?.positionSec ?? 0),
        episodeQueue: episodes,
      });
    } else {
      const matchedOffline = downloads.find(
        (d) =>
          (d.id === `dl-${item.id}` || d.streamId === item.id) &&
          d.status === 'done' &&
          Boolean(d.localUri)
      );
      const resolvedUrl = matchedOffline
        ? resolveLocalDownloadUri(matchedOffline.localUri)
        : item.streamUrl;
      const isAvFile = /\.(mp4|m4v|mov)(\?|$)/i.test(resolvedUrl);
      const playItem: StreamItem = matchedOffline
        ? {
            ...item,
            streamUrl: resolvedUrl,
            engineHint: isAvFile ? 'AVPlayer' : 'VLCKit',
          }
        : item;
      setNowPlaying(playItem, { seekSec: forceRestart ? 0 : (progress?.positionSec ?? 0) });
    }
    router.push('/player');
  };

  const handlePlayMain = () => playMainWithSeek(false);
  const handleRestartMain = () => playMainWithSeek(true);

  const formatEpisodeDownloadTitle = (seriesName: string, ep: SeriesEpisode) => {
    const sPad = String(ep.seasonNum).padStart(2, '0');
    const ePad = String(ep.episodeNum).padStart(2, '0');
    return `${seriesName} - S${sPad}B${ePad}`;
  };

  const handlePlayEpisode = (ep: SeriesEpisode, offlineItem?: DownloadItem) => {
    if (!item) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const epStreamId = `${item.id}_ep_${ep.id}`;
    const matchedOffline =
      offlineItem ??
      downloads.find(
        (d) =>
          (d.id === `dl-${item.id}-ep-${ep.id}` || d.streamId === epStreamId) &&
          d.status === 'done' &&
          Boolean(d.localUri)
      );
    const resolvedOfflineUri = matchedOffline
      ? resolveLocalDownloadUri(matchedOffline.localUri)
      : null;
    const epStream: StreamItem = {
      ...item,
      id: epStreamId,
      name: `${item.name} · S${ep.seasonNum} B${ep.episodeNum}`,
      streamUrl: resolvedOfflineUri || ep.streamUrl,
      containerExt: ep.containerExt,
      engineHint: resolvedOfflineUri
        ? /\.(mp4|m4v|mov)(\?|$)/i.test(resolvedOfflineUri)
          ? 'AVPlayer'
          : 'VLCKit'
        : item.engineHint,
    };
    setNowPlaying(epStream, {
      seekSec: epProgressMap[epStreamId]?.positionSec ?? 0,
      episodeQueue: episodes,
    });
    router.push('/player');
  };

  const handleDownload = async () => {
    if (!item) return;
    const targetEp = item.kind === 'series' && currentSeasonEps.length > 0 ? currentSeasonEps[0] : null;
    const url = targetEp ? targetEp.streamUrl : item.streamUrl;
    if (!url || isHlsDownloadUrl(url)) {
      setDownloadNotice('Canlı veya HLS (.m3u8) akışlar indirilemez.');
      Alert.alert('İndirme', 'Canlı veya HLS akışları doğrudan indirilemez.');
      return;
    }
    const streamId = targetEp ? `${item.id}_ep_${targetEp.id}` : item.id;
    const dlId = targetEp ? `dl-${item.id}-ep-${targetEp.id}` : `dl-${item.id}`;
    const existingDl = downloads.find((d) => d.id === dlId || d.streamId === streamId);
    if (existingDl && (existingDl.status === 'downloading' || existingDl.status === 'done')) {
      const msg =
        existingDl.status === 'done'
          ? 'Bu içerik zaten Arşiv sekmesine indirilmiş.'
          : 'Bu içerik şu anda indiriliyor.';
      setDownloadNotice(msg);
      Alert.alert('Zaten Listede', msg);
      return;
    }
    const title = targetEp
      ? `${item.name} · S${targetEp.seasonNum} B${targetEp.episodeNum}`
      : item.name;
    const dlItem: DownloadItem = {
      id: dlId,
      streamId,
      title,
      subtitle: targetEp ? targetEp.title : item.genre || 'Çevrimdışı',
      remoteUrl: url,
      localUri: '',
      backdropUrl: targetEp?.stillUrl || item.logoUrl || item.backdropUrl,
      progress: 0,
      sizeLabel: 'Hesaplanıyor...',
      status: 'downloading',
    };
    upsertDownloadState(dlItem);
    setDownloadNotice(`${title} Arşiv'e indiriliyor...`);
    Alert.alert('İndirme Başladı', `${title} Arşiv sekmesine eklendi.`);
    await startOfflineDownload(dlItem, (id, p, st, extra) =>
      updateDownloadProgress(id, p, st, extra)
    );
  };

  const startBatchEpisodes = async (epsToQueue: SeriesEpisode[], silent = false) => {
    if (!item || epsToQueue.length === 0) return;
    const dlItems: DownloadItem[] = epsToQueue.map((ep) => ({
      id: `dl-${item.id}-ep-${ep.id}`,
      streamId: `${item.id}_ep_${ep.id}`,
      title: formatEpisodeDownloadTitle(item.name, ep),
      subtitle: ep.title || `Sezon ${ep.seasonNum} Bölüm ${ep.episodeNum}`,
      remoteUrl: ep.streamUrl,
      localUri: '',
      backdropUrl: ep.stillUrl || posterUri,
      progress: 0,
      sizeLabel: 'Sırada',
      status: 'paused',
    }));

    const { queued, skipped } = await enqueueOfflineDownloads(
      dlItems,
      downloads,
      (id, p, st, extra) => updateDownloadProgress(id, p, st, extra),
      (queuedItem) => upsertDownloadState(queuedItem)
    );

    if (silent) return;
    if (queued === 0) {
      Alert.alert('Bilgi', 'Seçilen bölümler zaten indirilmiş veya HLS akışı olduğu için indirilemiyor.');
    } else {
      Alert.alert(
        'Kuyruğa Eklendi',
        `${queued} bölüm sıraya alındı${skipped > 0 ? ` (${skipped} atlandı)` : ''}. Arşiv sekmesinden takip edebilirsiniz.`
      );
    }
  };

  const handleEpisodeDownloadAction = (ep: SeriesEpisode) => {
    if (!item) return;
    Haptics.selectionAsync().catch(() => {});
    const epStreamId = `${item.id}_ep_${ep.id}`;
    const epDlId = `dl-${item.id}-ep-${ep.id}`;
    const existing = downloads.find((d) => d.id === epDlId || d.streamId === epStreamId);

    if (existing?.status === 'done') {
      Alert.alert(existing.title, 'Bu bölüm çevrimdışı olarak indirildi.', [
        {
          text: 'Çevrimdışı Oynat',
          onPress: () => handlePlayEpisode(ep, existing),
        },
        {
          text: 'İndirmeyi Sil',
          style: 'destructive',
          onPress: () => {
            void removeOfflineDownload(existing);
            removeDownloadState(existing.id);
          },
        },
        { text: 'Vazgeç', style: 'cancel' },
      ]);
      return;
    }

    if (existing?.status === 'downloading') {
      const pct = Math.round((existing.progress || 0) * 100);
      Alert.alert(existing.title, `İndiriliyor (%${pct})`, [
        {
          text: 'Duraklat',
          onPress: () => {
            void pauseOfflineDownload(existing, (id, p, st, extra) =>
              updateDownloadProgress(id, p, st, extra)
            );
          },
        },
        {
          text: 'İptal Et',
          style: 'destructive',
          onPress: () => {
            void removeOfflineDownload(existing);
            removeDownloadState(existing.id);
          },
        },
        { text: 'Vazgeç', style: 'cancel' },
      ]);
      return;
    }

    if (existing?.status === 'paused') {
      const queued = isDownloadQueued(existing.id) || existing.sizeLabel === 'Sırada';
      if (queued) {
        Alert.alert(existing.title, 'Bu bölüm indirme sırasında bekliyor.', [
          {
            text: 'Sıradan Çıkar',
            style: 'destructive',
            onPress: () => {
              void removeOfflineDownload(existing);
              removeDownloadState(existing.id);
            },
          },
          { text: 'Vazgeç', style: 'cancel' },
        ]);
      } else {
        void resumeOfflineDownload(existing, (id, p, st, extra) =>
          updateDownloadProgress(id, p, st, extra)
        );
      }
      return;
    }

    if (!ep.streamUrl || isHlsDownloadUrl(ep.streamUrl)) {
      Alert.alert('İndirme', 'Canlı veya HLS akışları doğrudan indirilemez.');
      return;
    }

    void startBatchEpisodes([ep], true);
  };

  const handleBatchDownload = () => {
    if (!item || currentSeasonEps.length === 0) return;
    Haptics.selectionAsync().catch(() => {});

    const unwatchedOrMissing = currentSeasonEps.filter((ep) => {
      const sid = `${item.id}_ep_${ep.id}`;
      const wp = epProgressMap[sid] ?? epProgressMap[ep.id];
      const alreadyDownloaded = downloads.some(
        (d) => d.streamId === sid && (d.status === 'done' || d.status === 'downloading')
      );
      return !alreadyDownloaded && !(wp && wp.completed);
    });
    const nextThree = (unwatchedOrMissing.length > 0 ? unwatchedOrMissing : currentSeasonEps).slice(0, 3);

    Alert.alert('Toplu Bölüm İndirme', `Sezon ${selectedSeason} için indirme seçeneğini seçin:`, [
      {
        text: `Sonraki ${nextThree.length} Bölümü İndir`,
        onPress: () => {
          void startBatchEpisodes(nextThree);
        },
      },
      {
        text: `Tüm Sezonu İndir (${currentSeasonEps.length} Bölüm)`,
        onPress: () => {
          void startBatchEpisodes(currentSeasonEps);
        },
      },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  };

  const cycleSeason = () => {
    if (seasons.length <= 1) return;
    Haptics.selectionAsync().catch(() => {});
    const idx = seasons.indexOf(selectedSeason);
    setSelectedSeason(seasons[(idx + 1) % seasons.length]);
  };

  if (loading) {
    return (
      <View style={[styles.screen, styles.centerBox]}>
        <ActivityIndicator color="#FFFFFF" size="small" />
      </View>
    );
  }

  if (!item) {
    return (
      <View style={[styles.screen, styles.centerBox]}>
        <Text style={styles.emptyTitle}>İçerik bulunamadı</Text>
        <PrismPressable style={styles.backFallback} onPress={() => router.back()}>
          <Text style={styles.backFallbackText}>Geri Dön</Text>
        </PrismPressable>
      </View>
    );
  }

  const posterUri = item.logoUrl || tmdbMeta?.posterUrl || vodInfo?.backdropUrl || item.backdropUrl;
  const heroBackdropUri = tmdbMeta?.backdropUrl || posterUri;
  const genreText = vodInfo?.genre || item.genre || (item.kind === 'series' ? 'Dizi' : 'Film');
  const yearText = vodInfo?.year || item.year || tmdbMeta?.releaseYear || undefined;
  const ratingText = vodInfo?.rating || item.rating || tmdbMeta?.voteAverage;
  const plotText = vodInfo?.plot || item.plot || tmdbMeta?.overview;

  const handleOpenTrailer = () => {
    if (!tmdbMeta?.trailerUrl) return;
    Haptics.selectionAsync().catch(() => {});
    Linking.openURL(tmdbMeta.trailerUrl).catch(() => {
      Alert.alert('Hata', 'Fragman bağlantısı açılamadı.');
    });
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Blurred Backdrop Header */}
      <View style={[styles.heroArea, { paddingTop: Math.max(insets.top + 8, 24) }]}>
        {heroBackdropUri ? (
          <Image
            source={{ uri: heroBackdropUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : null}
        <LinearGradient
          colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.45)', '#000000']}
          locations={[0, 0.62, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Floating Liquid Glass Top Header */}
        <View style={styles.topBar}>
          <PrismPressable onPress={() => router.back()} accessibilityLabel="Geri">
            <LiquidGlassSurface style={styles.glassCircleBtn} interactive>
              <PrismIcon name="chevron.left" size={18} color="#FFFFFF" weight="semibold" />
            </LiquidGlassSurface>
          </PrismPressable>

          <View style={styles.topRightBtns}>
            <PrismPressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                toggleFavorite(item.id);
              }}
              accessibilityLabel="Favorilere ekle"
            >
              <LiquidGlassSurface style={styles.glassCircleBtn} interactive>
                <PrismIcon
                  name={isFav ? 'heart.fill' : 'heart'}
                  size={16}
                  color={isFav ? PRISM_COLORS.liveRed : '#FFFFFF'}
                />
              </LiquidGlassSurface>
            </PrismPressable>

            <PrismPressable onPress={handleDownload} accessibilityLabel="İndir">
              <LiquidGlassSurface style={styles.glassCircleBtn} interactive>
                <PrismIcon name="arrow.down.circle" size={17} color="#FFFFFF" />
              </LiquidGlassSurface>
            </PrismPressable>
          </View>
        </View>

        {/* Left 2:3 Poster + Right Metadata */}
        <View style={styles.posterMetaRow}>
          <View style={styles.posterBox}>
            {posterUri ? (
              <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
            ) : null}
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.genreLabel} numberOfLines={1}>
              {genreText}
            </Text>
            <Text style={styles.titleText} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={styles.subMeta} numberOfLines={1}>
              {[
                yearText,
                seasons.length > 0 ? `${seasons.length} Sezon` : vodInfo?.durationLabel,
                ratingText ? `${ratingText} IMDb` : null,
              ]
                .filter(Boolean)
                .join(' • ')}
            </Text>
            {vodInfo?.videoCodec || vodInfo?.audioCodec ? (
              <View style={styles.badgeRow}>
                {vodInfo?.videoCodec ? (
                  <View style={styles.techBadge}>
                    <Text style={styles.techBadgeText}>{vodInfo.videoCodec.toUpperCase()}</Text>
                  </View>
                ) : null}
                {vodInfo?.audioCodec ? (
                  <View style={styles.techBadge}>
                    <Text style={styles.techBadgeText}>{vodInfo.audioCodec.toUpperCase()}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* Main Body */}
      <View style={styles.body}>
        {downloadNotice ? (
          <Text style={{ color: '#D4AF7A', fontSize: 13, fontWeight: '600' }}>
            {downloadNotice}
          </Text>
        ) : null}
        <View style={styles.actionRow}>
          {(() => {
            const targetEpId =
              item.kind === 'series' && targetResumeEp
                ? `${item.id}_ep_${targetResumeEp.id}`
                : null;
            const activeProg = targetEpId ? epProgressMap[targetEpId] : progress;
            const canResume = Boolean(
              activeProg && activeProg.positionSec > 5 && !activeProg.completed
            );
            return (
              <>
                <PrismPressable
                  style={[styles.primaryPill, (tmdbMeta?.trailerUrl || canResume) ? styles.primaryPillFlex : null]}
                  onPress={handlePlayMain}
                >
                  <PrismIcon name="play.fill" size={16} color="#000000" />
                  <Text style={styles.primaryPillText}>
                    {canResume
                      ? 'İzlemeye Devam Et'
                      : item.kind === 'series'
                        ? 'Bölümü Oynat'
                        : 'Oynat'}
                  </Text>
                </PrismPressable>

                {canResume ? (
                  <PrismPressable onPress={handleRestartMain} accessibilityLabel="Baştan Başla">
                    <LiquidGlassSurface style={styles.trailerPill} interactive>
                      <PrismIcon name="arrow.triangle.2.circlepath" size={15} color="#FFFFFF" />
                      <Text style={styles.trailerPillText}>Baştan Başla</Text>
                    </LiquidGlassSurface>
                  </PrismPressable>
                ) : null}
              </>
            );
          })()}

          {tmdbMeta?.trailerUrl ? (
            <PrismPressable onPress={handleOpenTrailer} accessibilityLabel="Fragmanı İzle">
              <LiquidGlassSurface style={styles.trailerPill} interactive>
                <PrismIcon name="play.rectangle.fill" size={15} color="#FFFFFF" />
                <Text style={styles.trailerPillText}>Fragmanı İzle</Text>
              </LiquidGlassSurface>
            </PrismPressable>
          ) : null}
        </View>

        {plotText ? (
          <Text style={styles.plotText} numberOfLines={5}>
            {plotText}
          </Text>
        ) : null}

        {tmdbMeta?.cast && tmdbMeta.cast.length > 0 ? (
          <View style={styles.castSection}>
            <Text style={styles.castHeading}>Oyuncu Kadrosu</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.castRow}
            >
              {tmdbMeta.cast.map((member) => (
                <View key={member.id} style={styles.castCard}>
                  <View style={styles.castAvatarBox}>
                    {member.profileUrl ? (
                      <Image
                        source={{ uri: member.profileUrl }}
                        style={styles.castAvatarImg}
                        contentFit="cover"
                      />
                    ) : (
                      <Text style={styles.castInitial}>
                        {member.name.slice(0, 1).toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.castName} numberOfLines={1}>
                    {member.name}
                  </Text>
                  {member.character ? (
                    <Text style={styles.castRole} numberOfLines={1}>
                      {member.character}
                    </Text>
                  ) : null}
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Season Picker + Episodes for Series */}
        {item.kind === 'series' ? (
          <View style={styles.episodesSection}>
            <View style={styles.seasonHeader}>
              <PrismPressable onPress={cycleSeason}>
                <LiquidGlassSurface style={styles.seasonPill} interactive>
                  <Text style={styles.seasonPillText}>Sezon {selectedSeason}</Text>
                  <PrismIcon name="chevron.down" size={13} color={PRISM_COLORS.textSecondary} />
                </LiquidGlassSurface>
              </PrismPressable>
              <View style={styles.seasonRightGroup}>
                {currentSeasonEps.length > 0 ? (
                  <PrismPressable onPress={handleBatchDownload} accessibilityLabel="Toplu İndir">
                    <LiquidGlassSurface style={styles.seasonDownloadPill} interactive>
                      <PrismIcon name="arrow.down.circle" size={13} color="#FFFFFF" />
                      <Text style={styles.seasonDownloadText}>Sezonu İndir</Text>
                    </LiquidGlassSurface>
                  </PrismPressable>
                ) : null}
                <Text style={styles.epCount}>{currentSeasonEps.length} Bölüm</Text>
              </View>
            </View>

            {epLoading ? (
              <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 20 }} />
            ) : (
              <View style={styles.epList}>
                {currentSeasonEps.map((ep) => {
                  const epStreamId = `${item.id}_ep_${ep.id}`;
                  const wp = epProgressMap[epStreamId];
                  const pct =
                    wp && wp.durationSec > 0
                      ? Math.max(0.06, Math.min(1, wp.positionSec / wp.durationSec))
                      : 0;
                  const epDlId = `dl-${item.id}-ep-${ep.id}`;
                  const epDownload = downloads.find(
                    (d) => d.id === epDlId || d.streamId === epStreamId
                  );
                  const isDownloading = epDownload?.status === 'downloading';
                  const isDone = epDownload?.status === 'done';
                  const isPaused = epDownload?.status === 'paused';
                  const isQueued =
                    isPaused && (isDownloadQueued(epDownload.id) || epDownload.sizeLabel === 'Sırada');
                  const dlPct = Math.round((epDownload?.progress || 0) * 100);

                  return (
                    <View key={ep.id} style={styles.epCard}>
                      <PrismPressable
                        style={styles.epMainTap}
                        onPress={() => handlePlayEpisode(ep)}
                      >
                        <View style={styles.epThumbBox}>
                          {ep.stillUrl || posterUri ? (
                            <Image
                              source={{ uri: ep.stillUrl || posterUri }}
                              style={styles.epThumb}
                              contentFit="cover"
                            />
                          ) : null}
                          {pct > 0 ? (
                            <View style={styles.epTrack}>
                              <View style={[styles.epFill, { width: `${Math.round(pct * 100)}%` }]} />
                            </View>
                          ) : null}
                        </View>
                        <View style={styles.epInfo}>
                          <Text style={styles.epTitle} numberOfLines={1}>
                            {ep.episodeNum}. {ep.title}
                          </Text>
                          {ep.durationLabel ? (
                            <Text style={styles.epMeta} numberOfLines={1}>
                              {ep.durationLabel}
                            </Text>
                          ) : null}
                          {ep.plot ? (
                            <Text style={styles.epPlot} numberOfLines={1}>
                              {ep.plot}
                            </Text>
                          ) : null}
                        </View>
                      </PrismPressable>

                      <PrismPressable
                        style={styles.epDownloadBtn}
                        onPress={() => handleEpisodeDownloadAction(ep)}
                        hitSlop={8}
                        accessibilityLabel="Bölüm İndir"
                      >
                        {isDone ? (
                          <PrismIcon name="checkmark.circle.fill" size={22} color="#30D158" />
                        ) : isDownloading ? (
                          <View style={styles.epProgressCol}>
                            <PrismIcon name="stop.circle" size={20} color="#D4AF7A" />
                            <Text style={styles.epProgressText}>%{dlPct}</Text>
                          </View>
                        ) : isPaused ? (
                          <View style={styles.epProgressCol}>
                            <PrismIcon
                              name={isQueued ? 'stop.circle' : 'arrow.down.circle'}
                              size={20}
                              color={isQueued ? PRISM_COLORS.textSecondary : '#FFFFFF'}
                            />
                            <Text style={styles.epProgressText}>
                              {isQueued ? 'Sırada' : `%${dlPct}`}
                            </Text>
                          </View>
                        ) : (
                          <PrismIcon name="arrow.down.circle" size={22} color="#FFFFFF" />
                        )}
                      </PrismPressable>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  scrollContent: {
    paddingBottom: 60,
  },
  heroArea: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  glassCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 16,
  },
  posterBox: {
    width: 112,
    aspectRatio: 2 / 3,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
  },
  posterImg: {
    width: '100%',
    height: '100%',
  },
  metaCol: {
    flex: 1,
    gap: 4,
    paddingBottom: 2,
  },
  genreLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  titleText: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#FFFFFF',
  },
  subMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
  },
  techBadge: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  techBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: PRISM_COLORS.textSecondary,
  },
  body: {
    paddingHorizontal: 16,
    gap: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  primaryPill: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 9999,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryPillFlex: {
    flex: 1,
    width: undefined,
  },
  primaryPillText: {
    color: '#000000',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  trailerPill: {
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  trailerPillText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  plotText: {
    fontSize: 14,
    lineHeight: 20,
    color: PRISM_COLORS.textSecondary,
  },
  castSection: {
    gap: 10,
  },
  castHeading: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  castRow: {
    gap: 10,
    paddingRight: 8,
  },
  castCard: {
    width: 82,
    alignItems: 'center',
    gap: 5,
  },
  castAvatarBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  castAvatarImg: {
    width: '100%',
    height: '100%',
  },
  castInitial: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  castName: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  castRole: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 10,
    textAlign: 'center',
  },
  episodesSection: {
    gap: 12,
  },
  seasonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  seasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  seasonPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  seasonRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  seasonDownloadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  seasonDownloadText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  epCount: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  epList: {
    gap: 12,
  },
  epCard: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  epMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  epDownloadBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  epProgressCol: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  epProgressText: {
    fontSize: 10,
    fontWeight: '600',
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  epThumbBox: {
    width: 128,
    aspectRatio: 16 / 9,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  epThumb: {
    width: '100%',
    height: '100%',
  },
  epTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(44, 44, 46, 0.7)',
  },
  epFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  epInfo: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  epTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  epMeta: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  epPlot: {
    fontSize: 12,
    color: PRISM_COLORS.textSecondary,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  backFallback: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 9999,
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  backFallbackText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
