import {
  Category,
  LiveStreamFormat,
  Profile,
  SeriesEpisode,
  ShortEpgInfo,
  StreamItem,
  VodDetailInfo,
  XtreamAccountInfo,
} from '@/types/iptv';

function normalizeBaseUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(clean) ? clean : `http://${clean}`;
}

async function fetchJson(url: string, userAgent: string): Promise<any> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': userAgent || 'VLC/3.0.20 LibVLC',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Sunucu HTTP ${res.status} döndürdü`);
  }
  return res.json();
}

function decodeMaybeBase64(input: unknown): string {
  const str = String(input || '').trim();
  if (!str) return '';
  try {
    if (/^[A-Za-z0-9+/=]+$/.test(str) && str.length >= 4 && str.length % 4 === 0) {
      const bin = atob(str);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (decoded && !/[\x00-\x08\x0E-\x1F]/.test(decoded)) {
        return decoded.trim();
      }
    }
  } catch {
    // plain text fallback
  }
  return str;
}

export async function verifyXtreamAccount(profile: Profile): Promise<XtreamAccountInfo> {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const json = await fetchJson(
    `${base}/player_api.php?username=${user}&password=${pass}`,
    profile.userAgent
  );
  const ui = json?.user_info;
  if (!ui || String(ui.auth) === '0') {
    throw new Error('Kullanıcı adı veya şifre doğrulanamadı.');
  }

  let expDateLabel = 'Süresiz';
  if (ui.exp_date && ui.exp_date !== 'null') {
    const ms = Number(ui.exp_date) * 1000;
    if (!Number.isNaN(ms) && ms > 0) {
      expDateLabel = new Date(ms).toLocaleDateString('tr-TR');
    }
  }

  return {
    username: String(ui.username || profile.username || ''),
    status: String(ui.status || 'Active'),
    expDateLabel,
    activeCons: Number(ui.active_cons || 0),
    maxConnections: Number(ui.max_connections || 1),
    isTrial: String(ui.is_trial) === '1',
  };
}

export interface XtreamSyncResult {
  categories: Category[];
  streams: StreamItem[];
  liveCount: number;
  movieCount: number;
  seriesCount: number;
}

export async function syncXtreamProvider(
  profile: Profile,
  liveFormat: LiveStreamFormat = 'ts'
): Promise<XtreamSyncResult> {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const api = (action: string) =>
    `${base}/player_api.php?username=${user}&password=${pass}&action=${action}`;

  const [liveCats, liveStreams, vodCats, vodStreams, seriesCats, seriesList] = await Promise.all([
    fetchJson(api('get_live_categories'), profile.userAgent).catch(() => []),
    fetchJson(api('get_live_streams'), profile.userAgent).catch(() => []),
    fetchJson(api('get_vod_categories'), profile.userAgent).catch(() => []),
    fetchJson(api('get_vod_streams'), profile.userAgent).catch(() => []),
    fetchJson(api('get_series_categories'), profile.userAgent).catch(() => []),
    fetchJson(api('get_series'), profile.userAgent).catch(() => []),
  ]);

  const categories: Category[] = [];
  const streams: StreamItem[] = [];
  let liveCount = 0;
  let movieCount = 0;
  let seriesCount = 0;

  (Array.isArray(liveCats) ? liveCats : []).forEach((c: any, idx: number) => {
    categories.push({
      id: `${profile.id}_live_${c.category_id}`,
      profileId: profile.id,
      remoteId: String(c.category_id),
      name: String(c.category_name || 'Genel'),
      kind: 'live',
      isHidden: false,
      isLocked: false,
      sortOrder: idx,
    });
  });

  (Array.isArray(liveStreams) ? liveStreams : []).forEach((s: any) => {
    const sid = String(s.stream_id);
    liveCount++;
    streams.push({
      id: `${profile.id}_live_${sid}`,
      profileId: profile.id,
      categoryId: `${profile.id}_live_${s.category_id}`,
      kind: 'live',
      name: String(s.name || 'Kanal'),
      streamUrl: `${base}/live/${user}/${pass}/${sid}.${liveFormat}`,
      logoUrl: s.stream_icon || undefined,
      epgChannelId: s.epg_channel_id || undefined,
      containerExt: liveFormat,
      remoteId: sid,
      catchupDays: Number(s.tv_archive_duration || 0),
      engineHint: liveFormat === 'ts' ? 'VLCKit' : 'AVPlayer',
    });
  });

  (Array.isArray(vodCats) ? vodCats : []).forEach((c: any, idx: number) => {
    categories.push({
      id: `${profile.id}_movie_${c.category_id}`,
      profileId: profile.id,
      remoteId: String(c.category_id),
      name: String(c.category_name || 'Filmler'),
      kind: 'movie',
      isHidden: false,
      isLocked: false,
      sortOrder: idx,
    });
  });

  (Array.isArray(vodStreams) ? vodStreams : []).forEach((m: any) => {
    const sid = String(m.stream_id);
    const ext = String(m.container_extension || 'mp4').toLowerCase();
    movieCount++;
    streams.push({
      id: `${profile.id}_movie_${sid}`,
      profileId: profile.id,
      categoryId: `${profile.id}_movie_${m.category_id}`,
      kind: 'movie',
      name: String(m.name || 'Film'),
      streamUrl: `${base}/movie/${user}/${pass}/${sid}.${ext}`,
      logoUrl: m.stream_icon || undefined,
      backdropUrl: m.stream_icon || undefined,
      containerExt: ext,
      rating: m.rating ? String(m.rating) : undefined,
      remoteId: sid,
      engineHint: ext === 'mkv' || ext === 'avi' ? 'VLCKit' : 'AVPlayer',
    });
  });

  (Array.isArray(seriesCats) ? seriesCats : []).forEach((c: any, idx: number) => {
    categories.push({
      id: `${profile.id}_series_${c.category_id}`,
      profileId: profile.id,
      remoteId: String(c.category_id),
      name: String(c.category_name || 'Diziler'),
      kind: 'series',
      isHidden: false,
      isLocked: false,
      sortOrder: idx,
    });
  });

  (Array.isArray(seriesList) ? seriesList : []).forEach((sr: any) => {
    const sid = String(sr.series_id);
    const backdrops = Array.isArray(sr.backdrop_path) ? sr.backdrop_path : [];
    seriesCount++;
    streams.push({
      id: `${profile.id}_series_${sid}`,
      profileId: profile.id,
      categoryId: `${profile.id}_series_${sr.category_id}`,
      kind: 'series',
      name: String(sr.name || 'Dizi'),
      streamUrl: `${base}/series/${user}/${pass}/${sid}`,
      logoUrl: sr.cover || undefined,
      backdropUrl: backdrops[0] || sr.cover || undefined,
      rating: sr.rating ? String(sr.rating) : undefined,
      year: sr.releaseDate ? String(sr.releaseDate).slice(0, 4) : undefined,
      plot: sr.plot || undefined,
      genre: sr.genre || undefined,
      remoteId: sid,
      engineHint: 'VLCKit',
    });
  });

  return { categories, streams, liveCount, movieCount, seriesCount };
}

export async function fetchXtreamShortEpg(
  profile: Profile,
  remoteStreamId: string
): Promise<ShortEpgInfo | null> {
  if (profile.type !== 'xtream') return null;
  try {
    const base = normalizeBaseUrl(profile.serverUrl);
    const user = encodeURIComponent(profile.username ?? '');
    const pass = encodeURIComponent(profile.password ?? '');
    const data = await fetchJson(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_short_epg&stream_id=${remoteStreamId}&limit=2`,
      profile.userAgent
    );
    const listings = Array.isArray(data?.epg_listings) ? data.epg_listings : [];
    if (!listings.length) return null;

    const now = listings[0];
    const next = listings[1];
    const nowSec = Date.now() / 1000;
    const startSec = Number(now.start_timestamp || 0);
    const stopSec = Number(now.stop_timestamp || 0);
    const progress =
      startSec > 0 && stopSec > startSec
        ? Math.max(0, Math.min(1, (nowSec - startSec) / (stopSec - startSec)))
        : 0;

    return {
      nowTitle: decodeMaybeBase64(now.title),
      nextTitle: next ? decodeMaybeBase64(next.title) : undefined,
      progress,
    };
  } catch {
    return null;
  }
}

export async function fetchXtreamVodInfo(
  profile: Profile,
  remoteVodId: string
): Promise<VodDetailInfo | null> {
  if (profile.type !== 'xtream') return null;
  try {
    const base = normalizeBaseUrl(profile.serverUrl);
    const user = encodeURIComponent(profile.username ?? '');
    const pass = encodeURIComponent(profile.password ?? '');
    const data = await fetchJson(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_vod_info&vod_id=${remoteVodId}`,
      profile.userAgent
    );
    const info = data?.info || {};
    const backdrops = Array.isArray(info.backdrop_path) ? info.backdrop_path : [];
    return {
      plot: info.plot || info.description || undefined,
      rating: info.rating ? String(info.rating) : undefined,
      year: info.releasedate ? String(info.releasedate).slice(0, 4) : undefined,
      genre: info.genre || undefined,
      durationLabel: info.duration || undefined,
      backdropUrl: backdrops[0] || info.movie_image || undefined,
      videoCodec: info.video?.codec_name || undefined,
      audioCodec: info.audio?.codec_name || undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchXtreamSeriesEpisodes(
  profile: Profile,
  seriesRemoteId: string
): Promise<SeriesEpisode[]> {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const data = await fetchJson(
    `${base}/player_api.php?username=${user}&password=${pass}&action=get_series_info&series_id=${seriesRemoteId}`,
    profile.userAgent
  );

  const episodes: SeriesEpisode[] = [];
  const seasonsObj = data?.episodes || {};
  for (const seasonKey of Object.keys(seasonsObj)) {
    const seasonNum = Number(seasonKey) || 1;
    const epList = Array.isArray(seasonsObj[seasonKey]) ? seasonsObj[seasonKey] : [];
    for (const ep of epList) {
      const ext = String(ep.container_extension || 'mkv').toLowerCase();
      episodes.push({
        id: String(ep.id),
        seasonNum,
        episodeNum: Number(ep.episode_num || 1),
        title: String(ep.title || `Bölüm ${ep.episode_num}`),
        durationLabel: ep.info?.duration || '',
        plot: ep.info?.plot || '',
        streamUrl: `${base}/series/${user}/${pass}/${ep.id}.${ext}`,
        containerExt: ext,
        stillUrl: ep.info?.movie_image || undefined,
      });
    }
  }
  return episodes.sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum);
}

export function buildXtreamCatchupUrl(
  profile: Profile,
  streamId: string,
  durationMin: number,
  startIso: string
): string {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const d = new Date(startIso);
  const pad = (n: number) => String(n).padStart(2, '0');
  const startStr = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}:${pad(d.getUTCHours())}-${pad(d.getUTCMinutes())}`;
  return `${base}/timeshift/${user}/${pass}/${durationMin}/${startStr}/${streamId}.m3u8`;
}
