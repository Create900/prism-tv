import { DownloadItem } from '@/types/iptv';
import { deleteDownloadRow, upsertDownload } from '@/db/database';

export type DownloadProgressCallback = (
  id: string,
  progress: number,
  status: DownloadItem['status'],
  extra?: Partial<DownloadItem>
) => void;

const webTimers = new Map<string, ReturnType<typeof setInterval>>();

export function resolveLocalDownloadUri(uri: string): string {
  return uri;
}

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
  return webTimers.has(id);
}

export async function startOfflineDownload(
  item: DownloadItem,
  onProgress: DownloadProgressCallback
): Promise<void> {
  const next: DownloadItem = {
    ...item,
    status: 'downloading',
    progress: item.progress || 0.05,
    sizeLabel: item.sizeLabel || '1.85 GB',
  };
  await upsertDownload(next);
  onProgress(next.id, next.progress, 'downloading', { sizeLabel: next.sizeLabel });

  const existing = webTimers.get(next.id);
  if (existing) clearInterval(existing);

  let current = next.progress;
  const timer = setInterval(() => {
    current = Math.min(1, current + 0.08);
    if (current >= 1) {
      clearInterval(timer);
      webTimers.delete(next.id);
      const doneItem: DownloadItem = { ...next, progress: 1, status: 'done' };
      upsertDownload(doneItem).catch(() => {});
      onProgress(next.id, 1, 'done');
    } else {
      onProgress(next.id, current, 'downloading');
    }
  }, 600);
  webTimers.set(next.id, timer);
}

export async function resumeOfflineDownload(
  item: DownloadItem,
  onProgress: DownloadProgressCallback
): Promise<void> {
  await startOfflineDownload(item, onProgress);
}

export async function pauseOfflineDownload(
  item: DownloadItem,
  onProgress?: DownloadProgressCallback
): Promise<void> {
  const timer = webTimers.get(item.id);
  if (timer) {
    clearInterval(timer);
    webTimers.delete(item.id);
  }
  await upsertDownload({ ...item, status: 'paused' });
  onProgress?.(item.id, item.progress, 'paused');
}

export async function removeOfflineDownload(item: DownloadItem): Promise<void> {
  const timer = webTimers.get(item.id);
  if (timer) {
    clearInterval(timer);
    webTimers.delete(item.id);
  }
  await deleteDownloadRow(item.id);
}

export async function syncNativeBackgroundDownloads(
  _onUpdate?: DownloadProgressCallback
): Promise<void> {}

export async function getOfflineStorageStats(
  items: DownloadItem[]
): Promise<{ usedBytes: number; freeBytes: number; totalBytes: number }> {
  const usedBytes = items.length > 0 ? Math.round(items.length * 2.85 * 1024 * 1024 * 1024) : 0;
  const totalBytes = 128 * 1024 * 1024 * 1024;
  return {
    usedBytes,
    freeBytes: Math.max(0, totalBytes - usedBytes),
    totalBytes,
  };
}

export function isDownloadQueued(_id: string): boolean {
  return false;
}

export async function enqueueOfflineDownloads(
  _items: DownloadItem[],
  _existing: DownloadItem[],
  _onProgress: DownloadProgressCallback,
  _onQueued?: (item: DownloadItem) => void
): Promise<{ queued: number; skipped: number }> {
  return { queued: 0, skipped: _items.length };
}

export async function cleanupWatchedOfflineDownload(
  _streamId: string,
  _progressRatio: number,
  _downloads: DownloadItem[],
  _onRemoved?: (id: string) => void
): Promise<boolean> {
  return false;
}

export async function cleanupAllWatchedOfflineDownloads(
  _downloads: DownloadItem[],
  _getProgress: (
    streamId: string
  ) => Promise<{ positionSec: number; durationSec: number; completed: boolean } | null>,
  _onRemoved?: (id: string) => void
): Promise<number> {
  return 0;
}
