import * as FileSystem from 'expo-file-system/legacy';
import { DownloadItem } from '@/types/iptv';
import { deleteDownloadRow, upsertDownload } from '@/db/database';

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}prism_downloads/`;
const MIN_FREE_DISK_BYTES = 200 * 1024 * 1024; // 200 MB
const activeTasks = new Map<string, FileSystem.DownloadResumable>();
const startingIds = new Set<string>();

export type DownloadProgressCallback = (
  id: string,
  progress: number,
  status: DownloadItem['status'],
  extra?: Partial<DownloadItem>
) => void;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function isHlsDownloadUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url.trim());
}

export function isDownloadActive(id: string): boolean {
  return activeTasks.has(id) || startingIds.has(id);
}

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  }
}

async function assertDiskSpace(): Promise<void> {
  try {
    const freeBytes = await FileSystem.getFreeDiskStorageAsync();
    if (typeof freeBytes === 'number' && freeBytes > 0 && freeBytes < MIN_FREE_DISK_BYTES) {
      throw new Error('Cihazda yeterli boş depolama alanı yok (en az 200 MB gerekli).');
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes('depolama alanı')) {
      throw e;
    }
  }
}

function buildLocalUri(item: DownloadItem): { localUri: string; ext: string } {
  const safeName = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const extMatch = item.remoteUrl.match(/\.([a-z0-9]{2,5})(\?|$)/i);
  const ext = (extMatch?.[1] || 'mp4').toLowerCase();
  return {
    localUri: item.localUri || `${DOWNLOAD_DIR}${safeName}.${ext}`,
    ext,
  };
}

async function runDownloadTask(
  item: DownloadItem,
  onProgress: DownloadProgressCallback,
  resumeFromSaved: boolean
): Promise<DownloadItem> {
  if (isHlsDownloadUrl(item.remoteUrl)) {
    throw new Error('HLS (.m3u8) canlı/parçalı akışlar çevrimdışı indirilemez.');
  }
  if (activeTasks.has(item.id) || startingIds.has(item.id)) {
    return item;
  }

  startingIds.add(item.id);
  let lastSavedAt = 0;
  let latestProgress = item.progress || 0;

  try {
    await ensureDir();
    await assertDiskSpace();

    const { localUri, ext } = buildLocalUri(item);
    let parsedSaved: FileSystem.DownloadPauseState | null = null;
    if (resumeFromSaved && item.resumableData) {
      try {
        parsedSaved = JSON.parse(item.resumableData) as FileSystem.DownloadPauseState;
      } catch {
        parsedSaved = null;
      }
    }

    const progressHandler = (dp: FileSystem.DownloadProgressData) => {
      const total = dp.totalBytesExpectedToWrite > 0 ? dp.totalBytesExpectedToWrite : 1;
      const pct = Math.max(0, Math.min(1, dp.totalBytesWritten / total));
      latestProgress = pct;
      const sizeText =
        dp.totalBytesExpectedToWrite > 0
          ? `${formatBytes(dp.totalBytesWritten)} / ${formatBytes(dp.totalBytesExpectedToWrite)}`
          : formatBytes(dp.totalBytesWritten);
      onProgress(item.id, pct, 'downloading', { sizeLabel: sizeText });

      const now = Date.now();
      if (now - lastSavedAt >= 2000) {
        lastSavedAt = now;
        const task = activeTasks.get(item.id);
        let resumableStr = item.resumableData;
        if (task) {
          try {
            resumableStr = JSON.stringify(task.savable());
          } catch {
            // ignore savable error during active stream
          }
        }
        upsertDownload({
          ...item,
          localUri,
          progress: pct,
          sizeLabel: sizeText,
          status: 'downloading',
          resumableData: resumableStr,
        }).catch(() => {});
      }
    };

    const downloadable = parsedSaved
      ? FileSystem.createDownloadResumable(
          parsedSaved.url || item.remoteUrl,
          parsedSaved.fileUri || localUri,
          parsedSaved.options || {},
          progressHandler,
          parsedSaved.resumeData
        )
      : FileSystem.createDownloadResumable(item.remoteUrl, localUri, {}, progressHandler);

    activeTasks.set(item.id, downloadable);
    startingIds.delete(item.id);

    await upsertDownload({
      ...item,
      localUri,
      status: 'downloading',
      sizeLabel: item.sizeLabel || 'İndiriliyor',
    });
    onProgress(item.id, latestProgress, 'downloading');

    const result = parsedSaved
      ? await downloadable.resumeAsync()
      : await downloadable.downloadAsync();

    activeTasks.delete(item.id);

    // If paused by user, pauseOfflineDownload already persisted 'paused' state
    if (!result) {
      return { ...item, localUri, progress: latestProgress, status: 'paused' };
    }

    if (result.status < 200 || result.status >= 300) {
      await FileSystem.deleteAsync(result.uri || localUri, { idempotent: true }).catch(() => {});
      const errLabel = `HTTP ${result.status} Hatası`;
      const failed: DownloadItem = {
        ...item,
        localUri: '',
        progress: 0,
        sizeLabel: errLabel,
        status: 'error',
        resumableData: undefined,
      };
      await upsertDownload(failed);
      onProgress(item.id, 0, 'error', { sizeLabel: errLabel, localUri: '', resumableData: undefined });
      return failed;
    }

    const finalUri = result.uri || localUri;
    let realSize = 0;
    try {
      const info = await FileSystem.getInfoAsync(finalUri);
      if (info.exists && typeof info.size === 'number') {
        realSize = info.size;
      }
    } catch {
      // ignore stat error
    }

    const sizeLabel = realSize > 0 ? formatBytes(realSize) : 'İndirildi';
    const finished: DownloadItem = {
      ...item,
      localUri: finalUri,
      progress: 1,
      sizeLabel,
      subtitle: `${ext.toUpperCase()} · ${sizeLabel}`,
      status: 'done',
      resumableData: undefined,
    };
    await upsertDownload(finished);
    onProgress(item.id, 1, 'done', {
      localUri: finalUri,
      sizeLabel,
      subtitle: finished.subtitle,
      resumableData: undefined,
    });
    return finished;
  } catch (err) {
    startingIds.delete(item.id);
    activeTasks.delete(item.id);
    const errMsg = err instanceof Error && err.message ? err.message : 'İndirme Hatası';
    const errored: DownloadItem = {
      ...item,
      progress: latestProgress,
      sizeLabel: errMsg,
      status: 'error',
    };
    await upsertDownload(errored).catch(() => {});
    onProgress(item.id, latestProgress, 'error', { sizeLabel: errMsg });
    return errored;
  }
}

export async function startOfflineDownload(
  item: DownloadItem,
  onProgress: DownloadProgressCallback
): Promise<DownloadItem> {
  return runDownloadTask(item, onProgress, false);
}

export async function resumeOfflineDownload(
  item: DownloadItem,
  onProgress: DownloadProgressCallback
): Promise<DownloadItem> {
  return runDownloadTask(item, onProgress, Boolean(item.resumableData));
}

export async function pauseOfflineDownload(
  item: DownloadItem,
  onProgress?: DownloadProgressCallback
): Promise<void> {
  const task = activeTasks.get(item.id);
  if (!task) return;
  try {
    const pauseState = await task.pauseAsync();
    activeTasks.delete(item.id);
    const resumableData = pauseState ? JSON.stringify(pauseState) : item.resumableData;
    const pausedItem: DownloadItem = {
      ...item,
      status: 'paused',
      sizeLabel: 'Duraklatıldı',
      resumableData,
    };
    await upsertDownload(pausedItem);
    onProgress?.(item.id, item.progress, 'paused', {
      sizeLabel: 'Duraklatıldı',
      resumableData,
    });
  } catch {
    activeTasks.delete(item.id);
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
  startingIds.delete(item.id);
  if (item.localUri) {
    try {
      await FileSystem.deleteAsync(item.localUri, { idempotent: true });
    } catch {
      // ignore missing file
    }
  }
  await deleteDownloadRow(item.id);
}

export async function getOfflineStorageStats(
  downloads: DownloadItem[]
): Promise<{ usedBytes: number; freeBytes: number; totalBytes: number }> {
  let usedBytes = 0;
  for (const d of downloads) {
    if (!d.localUri) continue;
    try {
      const info = await FileSystem.getInfoAsync(d.localUri);
      if (info.exists && typeof info.size === 'number') {
        usedBytes += info.size;
      }
    } catch {
      // ignore missing file
    }
  }
  let freeBytes = 0;
  let totalBytes = 0;
  try {
    freeBytes = await FileSystem.getFreeDiskStorageAsync();
    totalBytes = await FileSystem.getTotalDiskCapacityAsync();
  } catch {
    // ignore simulator/platform errors
  }
  return { usedBytes, freeBytes, totalBytes };
}

const batchQueue: DownloadItem[] = [];
let batchRunning = false;

async function drainBatchQueue(onProgress: DownloadProgressCallback): Promise<void> {
  if (batchRunning) return;
  batchRunning = true;
  try {
    while (batchQueue.length > 0) {
      const next = batchQueue.shift();
      if (!next) continue;
      if (isHlsDownloadUrl(next.remoteUrl) || isDownloadActive(next.id)) continue;
      await startOfflineDownload(next, onProgress);
    }
  } finally {
    batchRunning = false;
  }
}

/**
 * Enqueues multiple episodes/items for sequential offline download without flooding Xtream connections.
 */
export async function enqueueOfflineDownloads(
  items: DownloadItem[],
  existingDownloads: DownloadItem[],
  onProgress: DownloadProgressCallback,
  onQueued?: (item: DownloadItem) => void
): Promise<{ queued: number; skipped: number }> {
  let queued = 0;
  let skipped = 0;

  for (const item of items) {
    if (!item.remoteUrl || isHlsDownloadUrl(item.remoteUrl)) {
      skipped++;
      continue;
    }
    const alreadyExists = existingDownloads.some(
      (d) =>
        (d.id === item.id || d.streamId === item.streamId) &&
        (d.status === 'done' || d.status === 'downloading')
    );
    const alreadyQueued = batchQueue.some((q) => q.id === item.id || q.streamId === item.streamId);
    if (alreadyExists || alreadyQueued || isDownloadActive(item.id)) {
      skipped++;
      continue;
    }

    const queuedItem: DownloadItem = {
      ...item,
      status: 'paused',
      sizeLabel: 'Sırada',
    };
    await upsertDownload(queuedItem);
    onQueued?.(queuedItem);
    batchQueue.push(queuedItem);
    queued++;
  }

  if (queued > 0) {
    void drainBatchQueue(onProgress);
  }
  return { queued, skipped };
}

/**
 * Removes an offline series episode once watched >= 95% when auto-delete is enabled.
 */
export async function cleanupWatchedOfflineDownload(
  streamId: string,
  progressRatio: number,
  downloads: DownloadItem[],
  onRemoved?: (id: string) => void
): Promise<boolean> {
  if (progressRatio < 0.95) return false;
  if (!streamId.includes('_ep_')) return false;
  const match = downloads.find((d) => d.status === 'done' && d.streamId === streamId);
  if (!match) return false;
  await removeOfflineDownload(match);
  onRemoved?.(match.id);
  return true;
}

export async function cleanupAllWatchedOfflineDownloads(
  downloads: DownloadItem[],
  getProgress: (streamId: string) => Promise<{ positionSec: number; durationSec: number; completed: boolean } | null>,
  onRemoved?: (id: string) => void
): Promise<number> {
  let removedCount = 0;
  for (const d of downloads) {
    if (d.status !== 'done' || !d.streamId.includes('_ep_')) continue;
    try {
      const wp = await getProgress(d.streamId);
      if (!wp) continue;
      const ratio = wp.durationSec > 0 ? wp.positionSec / wp.durationSec : wp.completed ? 1 : 0;
      if (wp.completed || ratio >= 0.95) {
        await removeOfflineDownload(d);
        onRemoved?.(d.id);
        removedCount++;
      }
    } catch {
      // ignore individual row errors
    }
  }
  return removedCount;
}
