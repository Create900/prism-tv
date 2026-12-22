import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { PrismBackupPayload, Profile } from '@/types/iptv';
import {
  getProfileCredentials,
  restoreBackupCollections,
  upsertProfile,
} from '@/db/database';

export async function exportPrismBackup(
  payload: Omit<PrismBackupPayload, 'app' | 'version' | 'exportedAt' | 'credentials' | 'profiles'> & {
    profiles: Profile[];
  }
): Promise<void> {
  const credentials: PrismBackupPayload['credentials'] = {};
  for (const p of payload.profiles) {
    credentials[p.id] = await getProfileCredentials(p.id);
  }

  const backup: PrismBackupPayload = {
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
      },
    });

    return parsed;
  } finally {
    if (FileSystem.cacheDirectory && assetUri.startsWith(FileSystem.cacheDirectory)) {
      await FileSystem.deleteAsync(assetUri, { idempotent: true }).catch(() => {});
    }
  }
}
