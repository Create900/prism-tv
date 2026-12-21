import { Profile } from '@/types/iptv';
import { saveCatalogBatch, upsertProfile } from '@/db/database';
import { syncXtreamProvider } from './xtreamAdapter';
import { syncM3uProvider } from './m3uAdapter';
import { syncStalkerProvider } from './stalkerAdapter';

export async function syncUnifiedProvider(profile: Profile) {
  let result;
  if (profile.type === 'xtream') {
    result = await syncXtreamProvider(profile);
  } else if (profile.type === 'm3u') {
    result = await syncM3uProvider(profile);
  } else {
    result = await syncStalkerProvider(profile);
  }

  const liveCount = result.streams.filter((s) => s.kind === 'live').length;
  const vodCount = result.streams.filter((s) => s.kind !== 'live').length;

  await saveCatalogBatch(profile.id, result.categories, result.streams);
  await upsertProfile({
    ...profile,
    lastSyncedAt: new Date().toISOString(),
    statsLabel: `${liveCount.toLocaleString('tr-TR')} Kanal · ${vodCount.toLocaleString('tr-TR')} VOD`,
  });

  return result;
}
