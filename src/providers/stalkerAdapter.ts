import { Category, ContentKind, Profile, SeriesEpisode, StreamItem } from '@/types/iptv';

export interface StalkerSession {
  portalUrl: string;
  token: string;
  mac: string;
  userAgent: string;
}

class StalkerRequestError extends Error {
  status?: number;
  isAuthError: boolean;

  constructor(message: string, status?: number, isAuthError = false) {
    super(message);
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

const sessionCache = new Map<string, StalkerSession>();

export function validateMacAddress(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/-/g, ':').toUpperCase();
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(trimmed)) {
    throw new Error('Geçersiz MAC adresi formatı (ör. 00:1A:79:00:00:01).');
  }
  return trimmed;
}

function cleanPortalUrl(raw: string): string {
  let trimmed = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  if (trimmed.endsWith('load.php') || trimmed.endsWith('portal.php')) return trimmed;
  if (trimmed.endsWith('/c')) return `${trimmed.slice(0, -2)}/portal.php`;
  return `${trimmed}/portal.php`;
}

export function stalkerHeaders(
  mac: string,
  userAgent: string,
  token?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent':
      userAgent || 'Mozilla/5.0 (QtEmbedded; U; Linux; C) MAG250 stbapp ver: 2 rev: 250',
    Cookie: `mac=${encodeURIComponent(mac)}; stb_lang=tr; timezone=Europe%2FIstanbul`,
    'X-User-Agent': 'Model: MAG250; Link: WiFi',
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function stalkerFetchJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 20_000
): Promise<any> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      throw new StalkerRequestError(
        `Stalker sunucu hatası: HTTP ${res.status}`,
        res.status,
        res.status === 401 || res.status === 403
      );
    }
    const json = await res.json();
    if (json?.js === false) {
      throw new StalkerRequestError('Stalker portal isteği reddetti.', res.status, false);
    }
    if (typeof json?.js === 'string') {
      const msg = json.js.trim();
      const isAuth = /auth|token|expired|unauthorized/i.test(msg);
      throw new StalkerRequestError(msg || 'Stalker portal hatası.', res.status, isAuth);
    }
    return json;
  } catch (err: unknown) {
    if (timedOut) {
      throw new StalkerRequestError('Stalker portal yanıt vermedi (zaman aşımı).');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function createStalkerSession(profile: Profile): Promise<StalkerSession> {
  const initialPortal = cleanPortalUrl(profile.serverUrl);
  const mac = validateMacAddress(profile.macAddress || '00:1A:79:00:00:01');
  const candidates = [initialPortal];
  if (!initialPortal.endsWith('/server/load.php')) {
    const base = initialPortal.replace(/\/portal\.php$/i, '');
    candidates.push(`${base}/server/load.php`);
  }

  let portalUrl = initialPortal;
  let token: string | undefined;
  let lastErr: unknown;

  for (const candidate of candidates) {
    try {
      const hsUrl = `${candidate}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`;
      const hsJson = await stalkerFetchJson(hsUrl, stalkerHeaders(mac, profile.userAgent));
      const candidateToken = hsJson?.js?.token;
      if (candidateToken) {
        portalUrl = candidate;
        token = String(candidateToken);
        break;
      }
      lastErr = new Error('Stalker portal token döndürmedi');
    } catch (err) {
      lastErr = err;
    }
  }

  if (!token) {
    throw lastErr instanceof Error ? lastErr : new Error('Stalker portal token döndürmedi');
  }

  // Register MAG profile session
  await stalkerFetchJson(
    `${portalUrl}?type=stb&action=get_profile&JsHttpRequest=1-xml`,
    stalkerHeaders(mac, profile.userAgent, token)
  ).catch(() => {});

  const session: StalkerSession = { portalUrl, token, mac, userAgent: profile.userAgent };
  sessionCache.set(profile.id, session);
  return session;
}

export async function getOrCreateStalkerSession(
  profile: Profile,
  forceRefresh = false
): Promise<StalkerSession> {
  if (!forceRefresh) {
    const cached = sessionCache.get(profile.id);
    if (cached) return cached;
  }
  return createStalkerSession(profile);
}

export async function resolveStalkerPlayLink(
  session: StalkerSession,
  cmd: string,
  kind: ContentKind = 'live'
): Promise<string> {
  const cleanCmd = cmd.trim();
  if (!cleanCmd) {
    throw new Error('Stalker akış komutu boş.');
  }
  const stkType = kind === 'live' ? 'itv' : 'vod';
  const url = `${session.portalUrl}?type=${stkType}&action=create_link&cmd=${encodeURIComponent(cleanCmd)}&JsHttpRequest=1-xml`;
  const json = await stalkerFetchJson(
    url,
    stalkerHeaders(session.mac, session.userAgent, session.token)
  );
  const rawCmd = String(json?.js?.cmd || '').trim();
  const resolved = rawCmd.replace(/^(ffmpeg|ffrt\d*)\s+/i, '').trim();
  if (!resolved) {
    throw new Error('Stalker oynatma bağlantısı çözümlenemedi.');
  }
  return resolved;
}

export async function resolveStalkerPlayback(
  profile: Profile,
  cmd: string,
  kind: ContentKind = 'live'
): Promise<{ url: string; headers: Record<string, string> }> {
  let session = await getOrCreateStalkerSession(profile);
  try {
    const url = await resolveStalkerPlayLink(session, cmd, kind);
    return {
      url,
      headers: stalkerHeaders(session.mac, session.userAgent, session.token),
    };
  } catch (err: unknown) {
    if (err instanceof StalkerRequestError && err.isAuthError) {
      session = await getOrCreateStalkerSession(profile, true);
      const url = await resolveStalkerPlayLink(session, cmd, kind);
      return {
        url,
        headers: stalkerHeaders(session.mac, session.userAgent, session.token),
      };
    }
    throw err;
  }
}

async function fetchOrderedListPaged(
  session: StalkerSession,
  stkType: 'itv' | 'vod' | 'series',
  maxPages = 25
): Promise<any[]> {
  const all: any[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${session.portalUrl}?type=${stkType}&action=get_ordered_list&p=${page}&JsHttpRequest=1-xml`;
    const json = await stalkerFetchJson(
      url,
      stalkerHeaders(session.mac, session.userAgent, session.token),
      25_000
    );
    const data = Array.isArray(json?.js?.data) ? json.js.data : [];
    if (data.length === 0) break;
    all.push(...data);
    const total = Number(json?.js?.total_items || 0);
    if (total > 0 && all.length >= total) break;
  }
  return all;
}

export async function syncStalkerProvider(profile: Profile): Promise<{
  categories: Category[];
  streams: StreamItem[];
  liveCount: number;
  movieCount: number;
  seriesCount: number;
}> {
  const session = await createStalkerSession(profile);
  const headers = stalkerHeaders(session.mac, session.userAgent, session.token);
  const persistedHeaders = stalkerHeaders(session.mac, session.userAgent);

  const categories: Category[] = [];
  const streams: StreamItem[] = [];
  let liveCount = 0;
  let movieCount = 0;
  let seriesCount = 0;

  // 1. Live TV (mandatory)
  const genresRes = await stalkerFetchJson(
    `${session.portalUrl}?type=itv&action=get_genres&JsHttpRequest=1-xml`,
    headers
  );
  const liveGenres = Array.isArray(genresRes?.js) ? genresRes.js : [];
  liveGenres.forEach((g: any, idx: number) => {
    categories.push({
      id: `${profile.id}_stk_live_${g.id}`,
      profileId: profile.id,
      remoteId: String(g.id),
      name: String(g.title || 'MAG Kanal'),
      kind: 'live',
      isHidden: false,
      isLocked: false,
      sortOrder: idx,
    });
  });

  const channelsRes = await stalkerFetchJson(
    `${session.portalUrl}?type=itv&action=get_all_channels&JsHttpRequest=1-xml`,
    headers,
    30_000
  );
  let liveChannels = Array.isArray(channelsRes?.js?.data) ? channelsRes.js.data : [];
  if (liveChannels.length === 0) {
    liveChannels = await fetchOrderedListPaged(session, 'itv', 25).catch(() => []);
  }

  for (const ch of liveChannels) {
    const rawCmd = String(ch.cmd || '').trim();
    if (!rawCmd) continue;
    liveCount++;
    streams.push({
      id: `${profile.id}_stk_ch_${ch.id}`,
      profileId: profile.id,
      categoryId: `${profile.id}_stk_live_${ch.tv_genre_id || 'all'}`,
      kind: 'live',
      name: String(ch.name || 'Kanal'),
      streamUrl: rawCmd,
      logoUrl: ch.logo || undefined,
      containerExt: 'ts',
      remoteId: String(ch.id),
      engineHint: 'VLCKit',
      httpHeaders: persistedHeaders,
    });
  }

  // 2. VOD (optional if portal supports type=vod)
  try {
    const vodCatsRes = await stalkerFetchJson(
      `${session.portalUrl}?type=vod&action=get_categories&JsHttpRequest=1-xml`,
      headers
    );
    const vodCats = Array.isArray(vodCatsRes?.js) ? vodCatsRes.js : [];
    vodCats.forEach((c: any, idx: number) => {
      categories.push({
        id: `${profile.id}_stk_movie_${c.id}`,
        profileId: profile.id,
        remoteId: String(c.id),
        name: String(c.title || 'Filmler'),
        kind: 'movie',
        isHidden: false,
        isLocked: false,
        sortOrder: idx,
      });
    });

    const vodItems = await fetchOrderedListPaged(session, 'vod', 15);
    for (const v of vodItems) {
      const rawCmd = String(v.cmd || '').trim();
      if (!rawCmd) continue;
      movieCount++;
      streams.push({
        id: `${profile.id}_stk_vod_${v.id}`,
        profileId: profile.id,
        categoryId: `${profile.id}_stk_movie_${v.category_id || 'all'}`,
        kind: 'movie',
        name: String(v.name || 'Film'),
        streamUrl: rawCmd,
        logoUrl: v.screenshot_uri || undefined,
        backdropUrl: v.screenshot_uri || undefined,
        plot: v.description || undefined,
        year: v.year ? String(v.year) : undefined,
        rating: v.rating_imdb ? String(v.rating_imdb) : undefined,
        containerExt: 'mp4',
        remoteId: String(v.id),
        engineHint: 'VLCKit',
        httpHeaders: persistedHeaders,
      });
    }
  } catch {
    // Portal does not support VOD module
  }

  // 3. Series (optional if portal supports type=series)
  try {
    const seriesCatsRes = await stalkerFetchJson(
      `${session.portalUrl}?type=series&action=get_categories&JsHttpRequest=1-xml`,
      headers
    );
    const seriesCats = Array.isArray(seriesCatsRes?.js) ? seriesCatsRes.js : [];
    seriesCats.forEach((c: any, idx: number) => {
      categories.push({
        id: `${profile.id}_stk_series_${c.id}`,
        profileId: profile.id,
        remoteId: String(c.id),
        name: String(c.title || 'Diziler'),
        kind: 'series',
        isHidden: false,
        isLocked: false,
        sortOrder: idx,
      });
    });

    const seriesItems = await fetchOrderedListPaged(session, 'series', 15);
    for (const s of seriesItems) {
      const rawCmd = String(s.cmd || '').trim();
      seriesCount++;
      streams.push({
        id: `${profile.id}_stk_ser_${s.id}`,
        profileId: profile.id,
        categoryId: `${profile.id}_stk_series_${s.category_id || 'all'}`,
        kind: 'series',
        name: String(s.name || 'Dizi'),
        streamUrl: rawCmd,
        logoUrl: s.screenshot_uri || undefined,
        backdropUrl: s.screenshot_uri || undefined,
        plot: s.description || undefined,
        year: s.year ? String(s.year) : undefined,
        rating: s.rating_imdb ? String(s.rating_imdb) : undefined,
        remoteId: String(s.id),
        engineHint: 'VLCKit',
        httpHeaders: persistedHeaders,
      });
    }
  } catch {
    // Portal does not support Series module
  }

  return { categories, streams, liveCount, movieCount, seriesCount };
}

export async function fetchStalkerSeriesEpisodes(
  profile: Profile,
  seriesRemoteId: string
): Promise<SeriesEpisode[]> {
  const session = await getOrCreateStalkerSession(profile);
  const headers = stalkerHeaders(session.mac, session.userAgent, session.token);
  const seasonsJson = await stalkerFetchJson(
    `${session.portalUrl}?type=series&action=get_ordered_list&movie_id=${encodeURIComponent(seriesRemoteId)}&JsHttpRequest=1-xml`,
    headers,
    25_000
  );
  const seasonRows = Array.isArray(seasonsJson?.js?.data) ? seasonsJson.js.data : [];
  const episodes: SeriesEpisode[] = [];

  for (let sIdx = 0; sIdx < seasonRows.length; sIdx++) {
    const row = seasonRows[sIdx];
    const seasonId = String(row.id ?? '');
    const seasonNum = Number(row.season_number ?? row.name?.match?.(/\d+/)?.[0] ?? sIdx + 1) || sIdx + 1;
    if (Array.isArray(row.series) && row.series.length > 0 && row.cmd) {
      for (const epNumRaw of row.series) {
        const epNum = Number(epNumRaw) || 1;
        episodes.push({
          id: `${seriesRemoteId}_s${seasonNum}_e${epNum}`,
          seasonNum,
          episodeNum: epNum,
          title: `Sezon ${seasonNum} · Bölüm ${epNum}`,
          streamUrl: String(row.cmd),
          containerExt: 'mp4',
          durationLabel: '',
          plot: '',
        });
      }
      continue;
    }
    if (!seasonId) continue;
    try {
      const epJson = await stalkerFetchJson(
        `${session.portalUrl}?type=series&action=get_ordered_list&movie_id=${encodeURIComponent(seriesRemoteId)}&season_id=${encodeURIComponent(seasonId)}&JsHttpRequest=1-xml`,
        headers,
        25_000
      );
      const epRows = Array.isArray(epJson?.js?.data) ? epJson.js.data : [];
      for (let eIdx = 0; eIdx < epRows.length; eIdx++) {
        const ep = epRows[eIdx];
        const cmd = String(ep.cmd || '').trim();
        if (!cmd) continue;
        const epNum = Number(ep.series_number ?? ep.episode_num ?? eIdx + 1) || eIdx + 1;
        episodes.push({
          id: String(ep.id || `${seriesRemoteId}_s${seasonNum}_e${epNum}`),
          seasonNum,
          episodeNum: epNum,
          title: String(ep.name || `Bölüm ${epNum}`),
          streamUrl: cmd,
          containerExt: 'mp4',
          durationLabel: String(ep.time ? `${ep.time} dk` : ''),
          plot: String(ep.description || ''),
          stillUrl: ep.screenshot_uri || undefined,
        });
      }
    } catch {
      // ignore individual season error
    }
  }

  return episodes.sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum);
}
