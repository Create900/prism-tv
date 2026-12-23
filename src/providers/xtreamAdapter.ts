import {
  CatchupProgram,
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
  let clean = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    clean = `http://${clean}`;
  }
  clean = clean.replace(/\/(player_api\.php|get\.php|xmltv\.php|panel_api\.php)(\?.*)?$/i, '');
  return clean.replace(/\/+$/, '');
}

async function fetchJson(
  url: string,
  userAgent: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<unknown> {
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new Error('İstek iptal edildi.');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': userAgent || 'VLC/3.0.20 LibVLC',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Sunucu HTTP ${res.status} döndürdü`);
    }
    return await res.json();
  } catch (err: unknown) {
    if (timedOut) {
      throw new Error('Sunucu yanıt vermedi (zaman aşımı).');
    }
    if (controller.signal.aborted) {
      throw new Error('İstek iptal edildi.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}

function isUnsupportedEndpointError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : '';
  return /\bHTTP (400|404|501)\b/.test(msg);
}

function decodeMaybeBase64(input: unknown): string {
  const str = String(input || '').trim();
  if (!str) return '';
  try {
    const looksLikeBase64 =
      /^[A-Za-z0-9+/]+={0,2}$/.test(str) &&
      str.length >= 4 &&
      str.length % 4 === 0 &&
      (str.length >= 8 || str.endsWith('='));

    if (looksLikeBase64) {
      const bin = atob(str);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
      if (
        decoded &&
        !/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFD]/.test(decoded)
      ) {
        return decoded;
      }
    }
  } catch {
    // plain text fallback
  }
  return str;
}

export async function verifyXtreamAccount(
  profile: Profile,
  signal?: AbortSignal
): Promise<XtreamAccountInfo> {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const json = (await fetchJson(
    `${base}/player_api.php?username=${user}&password=${pass}`,
    profile.userAgent,
    { timeoutMs: 20_000, signal }
  )) as Record<string, any>;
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
  liveFormat: LiveStreamFormat = 'ts',
  signal?: AbortSignal
): Promise<XtreamSyncResult> {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  const api = (action: string) =>
    `${base}/player_api.php?username=${user}&password=${pass}&action=${action}`;

  const categories: Category[] = [];
  const streams: StreamItem[] = [];
  let liveCount = 0;
  let movieCount = 0;
  let seriesCount = 0;

  // Fetch sequentially in controlled stages to avoid rate limits (429) and peak RAM spikes
  const liveCats = await fetchJson(api('get_live_categories'), profile.userAgent, {
    timeoutMs: 30_000,
    signal,
  });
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

  const liveStreams = await fetchJson(api('get_live_streams'), profile.userAgent, {
    timeoutMs: 45_000,
    signal,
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
      catchupDays:
        Number(s.tv_archive) === 1
          ? Math.max(1, Number(s.tv_archive_duration || 1))
          : Number(s.tv_archive_duration || 0),
      engineHint: liveFormat === 'ts' ? 'VLCKit' : 'AVPlayer',
    });
  });

  try {
    const vodCats = await fetchJson(api('get_vod_categories'), profile.userAgent, {
      timeoutMs: 30_000,
      signal,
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

    const vodStreams = await fetchJson(api('get_vod_streams'), profile.userAgent, {
      timeoutMs: 45_000,
      signal,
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
  } catch (err: unknown) {
    if (!isUnsupportedEndpointError(err)) throw err;
  }

  try {
    const seriesCats = await fetchJson(api('get_series_categories'), profile.userAgent, {
      timeoutMs: 30_000,
      signal,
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

    const seriesList = await fetchJson(api('get_series'), profile.userAgent, {
      timeoutMs: 45_000,
      signal,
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
        streamUrl: '',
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
  } catch (err: unknown) {
    if (!isUnsupportedEndpointError(err)) throw err;
  }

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
    const data = (await fetchJson(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_short_epg&stream_id=${remoteStreamId}&limit=2`,
      profile.userAgent,
      { timeoutMs: 10_000 }
    )) as Record<string, any>;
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
    const data = (await fetchJson(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_vod_info&vod_id=${remoteVodId}`,
      profile.userAgent,
      { timeoutMs: 15_000 }
    )) as Record<string, any>;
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
  const data = (await fetchJson(
    `${base}/player_api.php?username=${user}&password=${pass}&action=get_series_info&series_id=${seriesRemoteId}`,
    profile.userAgent,
    { timeoutMs: 20_000 }
  )) as Record<string, any>;

  const episodes: SeriesEpisode[] = [];
  const seasonsObj = data?.episodes || {};
  for (const seasonKey of Object.keys(seasonsObj)) {
    const parsedSeason = Number(seasonKey);
    const seasonNum = Number.isFinite(parsedSeason) && parsedSeason >= 0 ? parsedSeason : 1;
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

export async function fetchXtreamCatchupEpg(
  profile: Profile,
  remoteStreamId: string
): Promise<CatchupProgram[]> {
  if (profile.type !== 'xtream' || !remoteStreamId) return [];
  try {
    const base = normalizeBaseUrl(profile.serverUrl);
    const user = encodeURIComponent(profile.username ?? '');
    const pass = encodeURIComponent(profile.password ?? '');
    const data = (await fetchJson(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_simple_data_table&stream_id=${remoteStreamId}`,
      profile.userAgent,
      { timeoutMs: 12_000 }
    )) as Record<string, any>;
    const listings = Array.isArray(data?.epg_listings) ? data.epg_listings : [];
    const nowSec = Math.floor(Date.now() / 1000);
    const pad = (n: number) => String(n).padStart(2, '0');

    const today = new Date();
    const todayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
    const yesterday = new Date(Date.now() - 86_400_000);
    const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;

    const programs: CatchupProgram[] = [];
    for (let i = 0; i < listings.length; i++) {
      const item = listings[i];
      const startSec = Number(item.start_timestamp || 0);
      const stopSec = Number(item.stop_timestamp || 0);
      if (!startSec || stopSec <= startSec) continue;
      // Only past programs (already aired)
      if (stopSec > nowSec) continue;

      if (item.has_archive !== undefined && Number(item.has_archive) === 0) continue;
      const hasArchive = Number(item.has_archive ?? 1) === 1;
      const rawStart =
        typeof item.start === 'string' && item.start.trim() ? item.start.trim() : undefined;
      const startDate = new Date(startSec * 1000);
      const endDate = new Date(stopSec * 1000);
      const dateKey = `${startDate.getFullYear()}-${startDate.getMonth()}-${startDate.getDate()}`;
      const dateLabel =
        dateKey === todayKey
          ? 'Bugün'
          : dateKey === yesterdayKey
            ? 'Dün'
            : `${pad(startDate.getDate())}.${pad(startDate.getMonth() + 1)}`;

      programs.push({
        id: String(item.id || `${remoteStreamId}_${startSec}_${i}`),
        title: decodeMaybeBase64(item.title) || 'Program',
        description: decodeMaybeBase64(item.description) || undefined,
        startTimestamp: startSec,
        stopTimestamp: stopSec,
        rawStart,
        durationMin: Math.max(1, Math.round((stopSec - startSec) / 60)),
        startLabel: `${pad(startDate.getHours())}:${pad(startDate.getMinutes())}`,
        endLabel: `${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`,
        dateLabel,
        hasArchive,
      });
    }

    return programs
      .sort((a, b) => b.startTimestamp - a.startTimestamp)
      .slice(0, 60);
  } catch {
    return [];
  }
}

export function buildXtreamCatchupUrl(
  profile: Profile,
  streamId: string,
  durationMin: number,
  startIsoOrUnixSec: string | number,
  ext: LiveStreamFormat = 'ts'
): string {
  const base = normalizeBaseUrl(profile.serverUrl);
  const user = encodeURIComponent(profile.username ?? '');
  const pass = encodeURIComponent(profile.password ?? '');
  let startStr: string | null = null;
  if (typeof startIsoOrUnixSec === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}):(\d{2})(?::\d{2})?$/.exec(
      startIsoOrUnixSec.trim()
    );
    if (m) {
      startStr = `${m[1]}:${m[2]}-${m[3]}`;
    }
  }
  if (!startStr) {
    const d =
      typeof startIsoOrUnixSec === 'number'
        ? new Date(startIsoOrUnixSec * 1000)
        : new Date(startIsoOrUnixSec);
    const pad = (n: number) => String(n).padStart(2, '0');
    startStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}:${pad(d.getHours())}-${pad(d.getMinutes())}`;
  }
  return `${base}/timeshift/${user}/${pass}/${durationMin}/${startStr}/${streamId}.${ext}`;
}
