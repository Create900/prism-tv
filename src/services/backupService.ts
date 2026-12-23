import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  AspectRatioMode,
  LiveStreamFormat,
  PrismBackupPayload,
  Profile,
  SmoothMotionMode,
  UiAnimationMode,
} from '@/types/iptv';
import {
  getPref,
  getProfileCredentials,
  listCategoryFlagsForBackup,
  listFavoriteIds,
  listProfiles,
  listWatchProgress,
  restoreBackupCollections,
  upsertProfile,
} from '@/db/database';

const AUTO_BACKUP_DIR = `${FileSystem.documentDirectory ?? ''}backups/`;
const AUTO_BACKUP_FILE = `${AUTO_BACKUP_DIR}PrismTV-AutoBackup.prismbackup`;
let autoBackupTimer: ReturnType<typeof setTimeout> | null = null;

async function buildBackupPayload(
  payload: Omit<PrismBackupPayload, 'app' | 'version' | 'exportedAt' | 'credentials' | 'profiles'> & {
    profiles: Profile[];
  }
): Promise<PrismBackupPayload> {
  const credentials: PrismBackupPayload['credentials'] = {};
  for (const p of payload.profiles) {
    credentials[p.id] = await getProfileCredentials(p.id);
  }

  return {
    app: 'PrismTV',
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    activeProfileId: payload.activeProfileId,
    profiles: payload.profiles.map(({ username, password, macAddress, ...rest }) => rest),
    credentials,
    hiddenCategoryIds: payload.hiddenCategoryIds,
    lockedCategoryIds: payload.lockedCategoryIds,
    favorites: payload.favorites,
    watchProgress: payload.watchProgress,
    preferences: payload.preferences,
  };
}

async function applyParsedBackup(parsed: PrismBackupPayload): Promise<PrismBackupPayload> {
  if (
    !parsed ||
    parsed.app !== 'PrismTV' ||
    !Array.isArray(parsed.profiles) ||
    !parsed.preferences ||
    typeof parsed.preferences !== 'object'
  ) {
    throw new Error('Geçersiz .prismbackup yedek dosyası.');
  }

  for (const p of parsed.profiles) {
    if (!p?.id || !p?.name || !p?.serverUrl) continue;
    const creds = parsed.credentials?.[p.id] || {};
    await upsertProfile({ ...p, ...creds });
  }

  const resolvedActiveId =
    parsed.activeProfileId && parsed.profiles.some((p) => p.id === parsed.activeProfileId)
      ? parsed.activeProfileId
      : parsed.profiles[0]?.id;

  await restoreBackupCollections({
    favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
    watchProgress: Array.isArray(parsed.watchProgress) ? parsed.watchProgress : [],
    hiddenCategoryIds: Array.isArray(parsed.hiddenCategoryIds) ? parsed.hiddenCategoryIds : [],
    lockedCategoryIds: Array.isArray(parsed.lockedCategoryIds) ? parsed.lockedCategoryIds : [],
    activeProfileId: resolvedActiveId,
    preferences: {
      userAgent: parsed.preferences.userAgent || 'VLC/3.0.20 LibVLC',
      yadif2xEnabled: Boolean(parsed.preferences.yadif2xEnabled),
      smoothMotionMode: parsed.preferences.smoothMotionMode || 'smooth60',
      uiAnimationMode: parsed.preferences.uiAnimationMode || 'subtle',
      liveFormat: parsed.preferences.liveFormat || 'ts',
      openSubtitlesApiKey: parsed.preferences.openSubtitlesApiKey || '',
      tmdbApiKey: parsed.preferences.tmdbApiKey || '',
      autoDeleteWatchedDownloads: Boolean(parsed.preferences.autoDeleteWatchedDownloads),
      networkCachingMs: parsed.preferences.networkCachingMs,
      aspectRatioMode: parsed.preferences.aspectRatioMode,
    },
  });

  return parsed;
}

export async function exportPrismBackup(
  payload: Omit<PrismBackupPayload, 'app' | 'version' | 'exportedAt' | 'credentials' | 'profiles'> & {
    profiles: Profile[];
  }
): Promise<void> {
  const backup = await buildBackupPayload(payload);

  const fileUri = `${FileSystem.cacheDirectory}PrismTV-iPhone16Pro.prismbackup`;
  try {
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(backup, null, 2), {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/json',
        dialogTitle: 'PrismTV Yedeğini iCloud Drive veya Dosyalara Kaydet',
        UTI: 'public.json',
      });
    }
  } finally {
    await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
  }
}

export async function importPrismBackup(): Promise<PrismBackupPayload | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    type: ['application/json', '*/*'],
  });

  if (picked.canceled || !picked.assets?.length) {
    return null;
  }

  const assetUri = picked.assets[0].uri;
  try {
    const raw = await FileSystem.readAsStringAsync(assetUri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    const parsed = JSON.parse(raw) as PrismBackupPayload;
    return await applyParsedBackup(parsed);
  } finally {
    if (FileSystem.cacheDirectory && assetUri.startsWith(FileSystem.cacheDirectory)) {
      await FileSystem.deleteAsync(assetUri, { idempotent: true }).catch(() => {});
    }
  }
}

/**
 * Silently writes a debounced local backup to iOS Files > PrismTV (`documentDirectory/backups/PrismTV-AutoBackup.prismbackup`).
 */
export function scheduleAutoLocalBackup(delayMs = 2500): void {
  if (!FileSystem.documentDirectory) return;
  if (autoBackupTimer) {
    clearTimeout(autoBackupTimer);
  }
  autoBackupTimer = setTimeout(() => {
    autoBackupTimer = null;
    getPref('autoLocalBackupEnabled', '1')
      .then((enabled) => {
        if (enabled === '0') return;
        return writeAutoLocalBackupNow();
      })
      .catch(() => {});
  }, delayMs);
}

export async function writeAutoLocalBackupNow(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const [
    profiles,
    favorites,
    watchProgress,
    flags,
    activeProfileId,
    userAgent,
    yadif,
    motion,
    uiAnim,
    fmt,
    osKey,
    tmdbKey,
    autoDel,
    cachingStr,
    aspectStr,
  ] = await Promise.all([
    listProfiles(),
    listFavoriteIds(),
    listWatchProgress(),
    listCategoryFlagsForBackup(),
    getPref('activeProfileId', ''),
    getPref('userAgent', 'VLC/3.0.20 LibVLC'),
    getPref('yadif2xEnabled', '0'),
    getPref('smoothMotionMode', 'smooth60'),
    getPref('uiAnimationMode', 'subtle'),
    getPref('liveFormat', 'ts'),
    getPref('openSubtitlesApiKey', ''),
    getPref('tmdbApiKey', ''),
    getPref('autoDeleteWatchedDownloads', '0'),
    getPref('networkCachingMs', '4000'),
    getPref('aspectRatioMode', 'contain'),
  ]);

  if (profiles.length === 0) return;

  const parsedCaching = Number(cachingStr);
  const resolvedAspect: AspectRatioMode =
    aspectStr === 'stretch' || aspectStr === 'contain' || aspectStr === 'fill' || aspectStr === '16:9'
      ? aspectStr
      : 'contain';

  const backup = await buildBackupPayload({
    profiles,
    activeProfileId: activeProfileId || profiles[0]?.id,
    hiddenCategoryIds: flags.hiddenCategoryIds,
    lockedCategoryIds: flags.lockedCategoryIds,
    favorites,
    watchProgress,
    preferences: {
      userAgent: userAgent || 'VLC/3.0.20 LibVLC',
      yadif2xEnabled: yadif === '1',
      smoothMotionMode: (motion as SmoothMotionMode) || 'smooth60',
      uiAnimationMode: (uiAnim as UiAnimationMode) || 'subtle',
      liveFormat: (fmt as LiveStreamFormat) || 'ts',
      openSubtitlesApiKey: osKey || '',
      tmdbApiKey: tmdbKey || '',
      autoDeleteWatchedDownloads: autoDel === '1',
      networkCachingMs: Number.isFinite(parsedCaching) && parsedCaching > 0 ? parsedCaching : 4000,
      aspectRatioMode: resolvedAspect,
    },
  });

  const dirInfo = await FileSystem.getInfoAsync(AUTO_BACKUP_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(AUTO_BACKUP_DIR, { intermediates: true });
  }

  await FileSystem.writeAsStringAsync(AUTO_BACKUP_FILE, JSON.stringify(backup, null, 2), {
    encoding: FileSystem.EncodingType.UTF8,
  });
}

export async function getAutoLocalBackupInfo(): Promise<{ exists: boolean; modifiedAt?: string }> {
  if (!FileSystem.documentDirectory) return { exists: false };
  try {
    const info = await FileSystem.getInfoAsync(AUTO_BACKUP_FILE);
    if (!info.exists) return { exists: false };
    const modTime =
      'modificationTime' in info && typeof info.modificationTime === 'number'
        ? new Date(info.modificationTime * 1000).toLocaleString('tr-TR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })
        : undefined;
    return { exists: true, modifiedAt: modTime };
  } catch {
    return { exists: false };
  }
}

export async function restoreAutoLocalBackup(): Promise<PrismBackupPayload> {
  if (!FileSystem.documentDirectory) {
    throw new Error('Yerel belge dizini bulunamadı.');
  }
  const info = await FileSystem.getInfoAsync(AUTO_BACKUP_FILE);
  if (!info.exists) {
    throw new Error('Henüz oluşturulmuş bir otomatik yerel yedek bulunamadı.');
  }
  const raw = await FileSystem.readAsStringAsync(AUTO_BACKUP_FILE, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const parsed = JSON.parse(raw) as PrismBackupPayload;
  return await applyParsedBackup(parsed);
}

export async function deleteAutoLocalBackup(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  await FileSystem.deleteAsync(AUTO_BACKUP_FILE, { idempotent: true }).catch(() => {});
}
