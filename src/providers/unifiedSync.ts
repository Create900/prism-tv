import { Category, LiveStreamFormat, Profile, StreamItem, XtreamAccountInfo } from '@/types/iptv';
import { saveCatalogBatch, setPref, upsertProfile } from '@/db/database';
import { syncXtreamProvider, verifyXtreamAccount } from './xtreamAdapter';
import { syncM3uProvider } from './m3uAdapter';
import { syncStalkerProvider } from './stalkerAdapter';

export interface UnifiedSyncSummary {
  accountInfo: XtreamAccountInfo | null;
  categories: Category[];
  liveCount: number;
  movieCount: number;
  seriesCount: number;
  addedCount: number;
}

export async function syncUnifiedProvider(
  profile: Profile,
  liveFormat: LiveStreamFormat = 'ts',
  onProgress?: (label: string, progress: number) => void
): Promise<UnifiedSyncSummary> {
  let accountInfo: XtreamAccountInfo | null = null;
  let categories: Category[] = [];
  let streams: StreamItem[] = [];
  let liveCount = 0;
  let movieCount = 0;
  let seriesCount = 0;

  if (profile.type === 'xtream') {
    onProgress?.('Hesap doğrulanıyor...', 0.12);
    accountInfo = await verifyXtreamAccount(profile);
    onProgress?.('Canlı TV, Film ve Dizi listesi indiriliyor...', 0.38);
    const res = await syncXtreamProvider(profile, liveFormat);
    categories = res.categories;
    streams = res.streams;
    liveCount = res.liveCount;
    movieCount = res.movieCount;
    seriesCount = res.seriesCount;
  } else if (profile.type === 'm3u') {
    onProgress?.('M3U çalma listesi indiriliyor...', 0.35);
    const res = await syncM3uProvider(profile);
    categories = res.categories;
    streams = res.streams;
    liveCount = streams.filter((s) => s.kind === 'live').length;
    movieCount = streams.filter((s) => s.kind === 'movie').length;
    seriesCount = streams.filter((s) => s.kind === 'series').length;
  } else {
    onProgress?.('Stalker portal el sıkışması (MAC)...', 0.25);
    const res = await syncStalkerProvider(profile);
    categories = res.categories;
    streams = res.streams;
    liveCount = res.liveCount;
    movieCount = res.movieCount;
    seriesCount = res.seriesCount;
  }

  onProgress?.(`${streams.length.toLocaleString('tr-TR')} içerik SQLite'a indeksleniyor...`, 0.72);
  const { addedCount } = await saveCatalogBatch(profile.id, categories, streams);

  const updatedProfile: Profile = {
    ...profile,
    lastSyncedAt: new Date().toISOString(),
    statsLabel: `${liveCount.toLocaleString('tr-TR')} Kanal · ${(movieCount + seriesCount).toLocaleString('tr-TR')} VOD`,
  };
  await upsertProfile(updatedProfile);
  await setPref('activeProfileId', profile.id);

  onProgress?.('Hazır!', 1.0);
  return { accountInfo, categories, liveCount, movieCount, seriesCount, addedCount };
}

/**
 * Silently checks the active provider in the background without freezing UI.
 * Preserves favorites, watch history, and category preferences; returns added item count.
 */
export async function runBackgroundDeltaSync(
  profile: Profile,
  liveFormat: LiveStreamFormat = 'ts',
  shouldCancel?: () => boolean
): Promise<{ addedCount: number; updatedProfile: Profile } | null> {
  try {
    let categories: Category[] = [];
    let streams: StreamItem[] = [];
    let liveCount = 0;
    let movieCount = 0;
    let seriesCount = 0;

    if (profile.type === 'xtream') {
      const res = await syncXtreamProvider(profile, liveFormat);
      categories = res.categories;
      streams = res.streams;
      liveCount = res.liveCount;
      movieCount = res.movieCount;
      seriesCount = res.seriesCount;
    } else if (profile.type === 'm3u') {
      const res = await syncM3uProvider(profile);
      categories = res.categories;
      streams = res.streams;
      liveCount = streams.filter((s) => s.kind === 'live').length;
      movieCount = streams.filter((s) => s.kind === 'movie').length;
      seriesCount = streams.filter((s) => s.kind === 'series').length;
    } else {
      const res = await syncStalkerProvider(profile);
      categories = res.categories;
      streams = res.streams;
      liveCount = res.liveCount;
      movieCount = res.movieCount;
      seriesCount = res.seriesCount;
    }

    if (streams.length === 0 || shouldCancel?.()) return null;

    const { addedCount } = await saveCatalogBatch(profile.id, categories, streams);
    const updatedProfile: Profile = {
      ...profile,
      lastSyncedAt: new Date().toISOString(),
      statsLabel: `${liveCount.toLocaleString('tr-TR')} Kanal · ${(movieCount + seriesCount).toLocaleString('tr-TR')} VOD`,
    };
    await upsertProfile(updatedProfile);
    return { addedCount, updatedProfile };
  } catch {
    return null;
  }
}
