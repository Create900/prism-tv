import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { PrismBackupPayload, Profile } from '@/types/iptv';
import { getProfileCredentials, upsertProfile } from '@/db/database';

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
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    profiles: payload.profiles.map(({ username, password, macAddress, ...rest }) => rest),
    credentials,
    hiddenCategoryIds: payload.hiddenCategoryIds,
    lockedCategoryIds: payload.lockedCategoryIds,
    favorites: payload.favorites,
    watchProgress: payload.watchProgress,
    preferences: payload.preferences,
  };

  const fileUri = `${FileSystem.cacheDirectory}PrismTV-iPhone16Pro.prismbackup`;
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
}

export async function importPrismBackup(): Promise<PrismBackupPayload | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    type: ['application/json', '*/*'],
  });

  if (picked.canceled || !picked.assets?.length) {
    return null;
  }

  const raw = await FileSystem.readAsStringAsync(picked.assets[0].uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const parsed = JSON.parse(raw) as PrismBackupPayload;
  if (parsed.app !== 'PrismTV') {
    throw new Error('Geçersiz .prismbackup yedek dosyası.');
  }

  for (const p of parsed.profiles) {
    const creds = parsed.credentials?.[p.id] || {};
    await upsertProfile({ ...p, ...creds });
  }

  return parsed;
}
