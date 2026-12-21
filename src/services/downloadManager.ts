import * as FileSystem from 'expo-file-system/legacy';
import { DownloadItem } from '@/types/iptv';
import { deleteDownloadRow, upsertDownload } from '@/db/database';

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}prism_downloads/`;
const activeTasks = new Map<string, FileSystem.DownloadResumable>();

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  }
}

export async function startOfflineDownload(
  item: DownloadItem,
  onProgress: (id: string, progress: number, status: DownloadItem['status']) => void
): Promise<DownloadItem> {
  await ensureDir();
  const safeName = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const extMatch = item.remoteUrl.match(/\.([a-z0-9]{2,5})(\?|$)/i);
  const ext = extMatch?.[1] || 'mp4';
  const localUri = `${DOWNLOAD_DIR}${safeName}.${ext}`;

  const downloadable = FileSystem.createDownloadResumable(
    item.remoteUrl,
    localUri,
    {},
    (dp) => {
      const total = dp.totalBytesExpectedToWrite > 0 ? dp.totalBytesExpectedToWrite : 1;
      const pct = Math.max(0, Math.min(1, dp.totalBytesWritten / total));
      onProgress(item.id, pct, 'downloading');
    }
  );

  activeTasks.set(item.id, downloadable);
  await upsertDownload({ ...item, localUri, status: 'downloading' });

  try {
    const result = await downloadable.downloadAsync();
    activeTasks.delete(item.id);
    const finished: DownloadItem = {
      ...item,
      localUri: result?.uri || localUri,
      progress: 1,
      status: 'done',
    };
    await upsertDownload(finished);
    onProgress(item.id, 1, 'done');
    return finished;
  } catch {
    activeTasks.delete(item.id);
    await upsertDownload({ ...item, localUri, status: 'error' });
    onProgress(item.id, item.progress, 'error');
    return { ...item, localUri, status: 'error' };
  }
}

export async function pauseOfflineDownload(id: string): Promise<void> {
  const task = activeTasks.get(id);
  if (!task) return;
  try {
    await task.pauseAsync();
  } catch {
    // ignore pause race
  }
}

export async function removeOfflineDownload(item: DownloadItem): Promise<void> {
  const task = activeTasks.get(item.id);
  if (task) {
    try {
      await task.cancelAsync();
    } catch {
      // ignore cancel race
    }
    activeTasks.delete(item.id);
  }
  if (item.localUri) {
    try {
      await FileSystem.deleteAsync(item.localUri, { idempotent: true });
    } catch {
      // ignore missing file
    }
  }
  await deleteDownloadRow(item.id);
}
