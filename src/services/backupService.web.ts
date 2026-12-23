import { PrismBackupPayload, Profile } from '@/types/iptv';
import { listCategoryFlagsForBackup, listFavoriteIds, listWatchProgress } from '@/db/database';

export async function exportPrismBackup(opts: {
  profiles: Profile[];
  activeProfileId?: string;
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
  favorites: string[];
  watchProgress: PrismBackupPayload['watchProgress'];
  preferences: PrismBackupPayload['preferences'];
}): Promise<string> {
  const [flags, favorites, watchProgress] = await Promise.all([
    listCategoryFlagsForBackup(),
    listFavoriteIds(),
    listWatchProgress(500),
  ]);

  const payload: PrismBackupPayload = {
    app: 'PrismTV',
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    profiles: opts.profiles.map(({ password: _p, username: _u, macAddress: _m, ...rest }) => rest),
    credentials: {},
    activeProfileId: opts.activeProfileId ?? undefined,
    hiddenCategoryIds: flags.hiddenCategoryIds,
    lockedCategoryIds: flags.lockedCategoryIds,
    favorites,
    watchProgress,
    preferences: opts.preferences,
  };

  if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prismtv-backup-${new Date().toISOString().slice(0, 10)}.prismbackup`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return 'prismtv-web-backup.prismbackup';
}

export async function importPrismBackup(): Promise<PrismBackupPayload | null> {
  return null;
}

export function scheduleAutoLocalBackup(_delayMs = 2500): void {}

export async function writeAutoLocalBackupNow(): Promise<void> {}

export async function getAutoLocalBackupInfo(): Promise<{
  exists: boolean;
  updatedAt?: string;
  sizeBytes?: number;
}> {
  return { exists: false };
}

export async function restoreAutoLocalBackup(): Promise<PrismBackupPayload> {
  throw new Error('Otomatik yerel yedek yalnızca iOS cihazda desteklenir.');
}

export async function deleteAutoLocalBackup(): Promise<void> {}
