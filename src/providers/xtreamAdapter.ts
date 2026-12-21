import { Category, Profile, SeriesEpisode, StreamItem } from '@/types/iptv';

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function fetchJson(url: string, userAgent: string): Promise<any> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': userAgent || 'VLC/3.0.20 LibVLC',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Xtream HTTP ${res.status}`);
  }
  return res.json();
}

export interface XtreamSyncResult {
  categories: Category[];
  streams: StreamItem[];
}

export async function syncXtreamProvider(profile: Profile): Promise<XtreamSyncResult> {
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
    streams.push({
      id: `${profile.id}_live_${sid}`,
      profileId: profile.id,
      categoryId: `${profile.id}_live_${s.category_id}`,
      kind: 'live',
      name: String(s.name || 'Kanal'),
      streamUrl: `${base}/live/${user}/${pass}/${sid}.m3u8`,
      logoUrl: s.stream_icon || undefined,
      epgChannelId: s.epg_channel_id || undefined,
      containerExt: 'm3u8',
      remoteId: sid,
      catchupDays: Number(s.tv_archive_duration || 0),
      engineHint: 'AVPlayer',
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

  return { categories, streams };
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
        durationLabel: ep.info?.duration || '48 dk',
        plot: ep.info?.plot || '',
        streamUrl: `${base}/series/${user}/${pass}/${ep.id}.${ext}`,
        containerExt: ext,
        stillUrl: ep.info?.movie_image || undefined,
      });
    }
  }
  return episodes;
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
