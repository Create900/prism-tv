import { getCachedTmdbMeta, saveCachedTmdbMeta } from '@/db/database';
import { StreamItem, TmdbCastMember, TmdbEnrichment } from '@/types/iptv';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_POSTER = 'https://image.tmdb.org/t/p/w780';
const TMDB_IMG_BACKDROP = 'https://image.tmdb.org/t/p/w1280';
const TMDB_IMG_PROFILE = 'https://image.tmdb.org/t/p/w185';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function cleanMediaTitleForTmdb(rawName: string): {
  cleanTitle: string;
  year?: string;
} {
  let text = rawName.trim();
  const yearMatch = text.match(/\b(19\d{2}|20[0-3]\d)\b/);
  const year = yearMatch ? yearMatch[1] : undefined;

  text = text
    // Strip leading country/language prefixes like "TR:", "TR |", "[TR]"
    .replace(/^\s*(\[?[A-Z]{2,4}\]?\s*[:|\-\u2013]\s*)/i, '')
    // Strip bracketed or parenthesized tags
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    // Strip quality / codec / audio tags
    .replace(
      /\b(4K|UHD|FHD|HD|SD|8K|HEVC|H\.?265|H\.?264|X264|X265|10BIT|HDR|HDR10|DV|ATMOS|BLURAY|WEBRIP|WEB-DL|TR\s*DUBLAJ|DUBLAJ|ALTYAZI|ALTYAZILI|DUAL|MULTI|TR|EN)\b/gi,
      ' '
    )
    // Strip trailing year if present
    .replace(/\b(19\d{2}|20[0-3]\d)\b/g, ' ')
    .replace(/[._|]+/g, ' ')
    .replace(/\s*-\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { cleanTitle: text || rawName.trim(), year };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface TmdbSearchResp {
  results?: Array<{
    id: number;
    title?: string;
    name?: string;
    overview?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    vote_average?: number;
    release_date?: string;
    first_air_date?: string;
  }>;
}

interface TmdbDetailResp {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  videos?: {
    results?: Array<{
      key?: string;
      site?: string;
      type?: string;
      official?: boolean;
    }>;
  };
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string;
      profile_path?: string | null;
    }>;
  };
}

function pickBestYoutubeKey(
  videos?: Array<{ key?: string; site?: string; type?: string; official?: boolean }>
): string | undefined {
  if (!videos || videos.length === 0) return undefined;
  const yt = videos.filter((v) => v.site === 'YouTube' && v.key);
  if (yt.length === 0) return undefined;
  const officialTrailer = yt.find((v) => v.type === 'Trailer' && v.official);
  if (officialTrailer?.key) return officialTrailer.key;
  const trailer = yt.find((v) => v.type === 'Trailer');
  if (trailer?.key) return trailer.key;
  const teaser = yt.find((v) => v.type === 'Teaser');
  return teaser?.key ?? yt[0].key;
}

async function fetchFromTmdbApi(
  stream: StreamItem,
  cleanTitle: string,
  year: string | undefined,
  apiKey: string
): Promise<TmdbEnrichment | null> {
  const mediaType: 'movie' | 'tv' = stream.kind === 'series' ? 'tv' : 'movie';
  const encodedQ = encodeURIComponent(cleanTitle);
  const yearParam = year
    ? mediaType === 'movie'
      ? `&year=${encodeURIComponent(year)}`
      : `&first_air_date_year=${encodeURIComponent(year)}`
    : '';

  let search = await fetchJsonWithTimeout<TmdbSearchResp>(
    `${TMDB_BASE}/search/${mediaType}?api_key=${encodeURIComponent(apiKey)}&language=tr-TR&query=${encodedQ}${yearParam}`
  );
  if ((!search?.results || search.results.length === 0) && yearParam) {
    search = await fetchJsonWithTimeout<TmdbSearchResp>(
      `${TMDB_BASE}/search/${mediaType}?api_key=${encodeURIComponent(apiKey)}&language=tr-TR&query=${encodedQ}`
    );
  }
  const hit = search?.results?.[0];
  if (!hit) return null;

  const detail = await fetchJsonWithTimeout<TmdbDetailResp>(
    `${TMDB_BASE}/${mediaType}/${hit.id}?api_key=${encodeURIComponent(apiKey)}&language=tr-TR&append_to_response=videos,credits`
  );

  let trailerKey = pickBestYoutubeKey(detail?.videos?.results);
  if (!trailerKey) {
    const enVideos = await fetchJsonWithTimeout<{
      results?: Array<{ key?: string; site?: string; type?: string; official?: boolean }>;
    }>(
      `${TMDB_BASE}/${mediaType}/${hit.id}/videos?api_key=${encodeURIComponent(apiKey)}&language=en-US`
    );
    trailerKey = pickBestYoutubeKey(enVideos?.results);
  }

  const rawDate = detail?.release_date || detail?.first_air_date || hit.release_date || hit.first_air_date;
  const releaseYear = rawDate ? rawDate.slice(0, 4) : year;
  const vote = detail?.vote_average ?? hit.vote_average;
  const posterPath = detail?.poster_path ?? hit.poster_path;
  const backdropPath = detail?.backdrop_path ?? hit.backdrop_path;

  const cast: TmdbCastMember[] = (detail?.credits?.cast ?? []).slice(0, 10).map((c) => ({
    id: c.id,
    name: c.name,
    character: c.character || undefined,
    profileUrl: c.profile_path ? `${TMDB_IMG_PROFILE}${c.profile_path}` : undefined,
  }));

  const trailerUrl = trailerKey
    ? `https://www.youtube.com/watch?v=${trailerKey}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${cleanTitle} ${releaseYear || ''} fragman`)}`;

  return {
    streamId: stream.id,
    tmdbId: hit.id,
    mediaType,
    title: detail?.title || detail?.name || hit.title || hit.name,
    overview: (detail?.overview || hit.overview || '').trim() || undefined,
    posterUrl: posterPath ? `${TMDB_IMG_POSTER}${posterPath}` : undefined,
    backdropUrl: backdropPath ? `${TMDB_IMG_BACKDROP}${backdropPath}` : undefined,
    voteAverage: typeof vote === 'number' && vote > 0 ? vote.toFixed(1) : undefined,
    releaseYear: releaseYear || undefined,
    trailerKey,
    trailerUrl,
    cast,
    source: 'tmdb',
    updatedAt: new Date().toISOString(),
  };
}

async function fetchFromOpenFallback(
  stream: StreamItem,
  cleanTitle: string,
  year: string | undefined
): Promise<TmdbEnrichment> {
  const mediaType: 'movie' | 'tv' = stream.kind === 'series' ? 'tv' : 'movie';
  const trailerSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${cleanTitle}${year ? ` ${year}` : ''} fragman`
  )}`;

  if (mediaType === 'tv') {
    const tvMaze = await fetchJsonWithTimeout<{
      name?: string;
      summary?: string;
      premiered?: string;
      rating?: { average?: number | null };
      image?: { original?: string; medium?: string };
      _embedded?: {
        cast?: Array<{
          person?: { id: number; name: string; image?: { medium?: string } };
          character?: { name?: string };
        }>;
      };
    }>(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}&embed=cast`);

    if (tvMaze?.name) {
      const overview = tvMaze.summary
        ? tvMaze.summary.replace(/<[^>]+>/g, '').trim()
        : undefined;
      const cast: TmdbCastMember[] = (tvMaze._embedded?.cast ?? [])
        .slice(0, 8)
        .filter((c) => c.person?.name)
        .map((c) => ({
          id: c.person!.id,
          name: c.person!.name,
          character: c.character?.name,
          profileUrl: c.person?.image?.medium,
        }));

      return {
        streamId: stream.id,
        mediaType,
        title: tvMaze.name,
        overview,
        posterUrl: tvMaze.image?.original || tvMaze.image?.medium,
        backdropUrl: tvMaze.image?.original,
        voteAverage:
          typeof tvMaze.rating?.average === 'number' && tvMaze.rating.average > 0
            ? tvMaze.rating.average.toFixed(1)
            : undefined,
        releaseYear: tvMaze.premiered ? tvMaze.premiered.slice(0, 4) : year,
        trailerUrl: trailerSearchUrl,
        cast,
        source: 'fallback',
        updatedAt: new Date().toISOString(),
      };
    }
  }

  const itunes = await fetchJsonWithTimeout<{
    results?: Array<{
      trackName?: string;
      collectionName?: string;
      longDescription?: string;
      shortDescription?: string;
      artworkUrl100?: string;
      releaseDate?: string;
    }>;
  }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=tr&media=${
      mediaType === 'tv' ? 'tvShow' : 'movie'
    }&limit=3`
  );
  const first = itunes?.results?.[0];
  const hiResArt = first?.artworkUrl100
    ? first.artworkUrl100.replace(/100x100bb/i, '900x900bb')
    : undefined;

  return {
    streamId: stream.id,
    mediaType,
    title: first?.trackName || first?.collectionName || cleanTitle,
    overview: (first?.longDescription || first?.shortDescription || '').trim() || undefined,
    posterUrl: hiResArt,
    backdropUrl: hiResArt,
    releaseYear: first?.releaseDate ? first.releaseDate.slice(0, 4) : year,
    trailerUrl: trailerSearchUrl,
    cast: [],
    source: 'fallback',
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchOrGetTmdbEnrichment(
  stream: StreamItem,
  tmdbApiKey?: string
): Promise<TmdbEnrichment | null> {
  if (stream.kind !== 'movie' && stream.kind !== 'series') return null;

  const trimmedKey = (tmdbApiKey || '').trim();
  const cached = await getCachedTmdbMeta(stream.id);
  if (cached) {
    const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
    const shouldUpgradeFromFallback = Boolean(trimmedKey) && cached.source === 'fallback';
    if (!Number.isNaN(ageMs) && ageMs < CACHE_TTL_MS && !shouldUpgradeFromFallback) {
      return cached;
    }
  }

  const { cleanTitle, year } = cleanMediaTitleForTmdb(stream.name);
  let result: TmdbEnrichment | null = null;

  if (trimmedKey) {
    result = await fetchFromTmdbApi(stream, cleanTitle, year, trimmedKey);
  }
  if (!result) {
    result = await fetchFromOpenFallback(stream, cleanTitle, year);
  }

  await saveCachedTmdbMeta(result).catch(() => {});
  return result;
}
