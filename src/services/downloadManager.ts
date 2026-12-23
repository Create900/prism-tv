import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { DownloadItem } from '@/types/iptv';
import {
  deleteDownloadRow,
  getPref,
  getStreamById,
  listDownloads,
  recoverInterruptedDownloads,
  upsertDownload,
} from '@/db/database';
import {
  BgDownloadCompleteEvent,
  BgDownloadErrorEvent,
  BgDownloadProgressEvent,
  PrismBgDownload,
} from '../../modules/prism-vlc';

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}prism_downloads/`;
const MIN_FREE_DISK_BYTES = 200 * 1024 * 1024; // 200 MB
const activeTasks = new Map<string, FileSystem.DownloadResumable>();
const startingIds = new Set<string>();
const activeNativeIds = new Set<string>();
const activeNativeItems = new Map<string, DownloadItem>();
const progressCallbacks = new Map<string, DownloadProgressCallback>();
const pendingResolvers = new Map<string, (item: DownloadItem) => void>();
const nativeLastSavedAt = new Map<string, number>();
let globalBgUpdateHandler: DownloadProgressCallback | null = null;
let bgListenersRegistered = false;

export type DownloadProgressCallback = (
  id: string,
  progress: number,
  status: DownloadItem['status'],
  extra?: Partial<DownloadItem>
) => void;

export function resolveLocalDownloadUri(uri: string): string {
  if (!uri || !FileSystem.documentDirectory) return uri;
  const marker = 'prism_downloads/';
  const idx = uri.indexOf(marker);
  if (idx >= 0) {
    return `${FileSystem.documentDirectory}${uri.slice(idx)}`;
  }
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
  return activeTasks.has(id) || activeNativeIds.has(id) || startingIds.has(id);
}

export function isDownloadQueued(id: string): boolean {
  return batchQueue.some((q) => q.id === id);
}

function getExtFromUri(uri: string, fallback = 'mp4'): string {
  const extMatch = uri.match(/\.([a-z0-9]{2,5})(\?|$)/i);
  return (extMatch?.[1] || fallback).toLowerCase();
}

function ensureNativeBgListeners(fallbackHandler?: DownloadProgressCallback): void {
  if (fallbackHandler) {
    globalBgUpdateHandler = fallbackHandler;
  }
  if (bgListenersRegistered || Platform.OS !== 'ios' || !PrismBgDownload) {
    return;
  }
  bgListenersRegistered = true;

  const notify = (
    id: string,
    progress: number,
    status: DownloadItem['status'],
    extra?: Partial<DownloadItem>
  ) => {
    const cb = progressCallbacks.get(id) ?? globalBgUpdateHandler;
    cb?.(id, progress, status, extra);
  };

  PrismBgDownload.addListener('onDownloadProgress', (ev: BgDownloadProgressEvent) => {
    const sizeText =
      ev.totalBytesExpected > 0
        ? `${formatBytes(ev.bytesWritten)} / ${formatBytes(ev.totalBytesExpected)}`
        : formatBytes(ev.bytesWritten);
    notify(ev.id, ev.progress, 'downloading', { sizeLabel: sizeText });

    const now = Date.now();
    const last = nativeLastSavedAt.get(ev.id) ?? 0;
    if (now - last >= 2000) {
      nativeLastSavedAt.set(ev.id, now);
      const item = activeNativeItems.get(ev.id);
      if (item) {
        const updated: DownloadItem = {
          ...item,
          progress: ev.progress,
          sizeLabel: sizeText,
          status: 'downloading',
        };
        activeNativeItems.set(ev.id, updated);
        upsertDownload(updated).catch(() => {});
      }
    }
  });

  PrismBgDownload.addListener('onDownloadComplete', (ev: BgDownloadCompleteEvent) => {
    activeNativeIds.delete(ev.id);
    nativeLastSavedAt.delete(ev.id);
    const existing = activeNativeItems.get(ev.id);
    activeNativeItems.delete(ev.id);

    const resolve = pendingResolvers.get(ev.id);
    pendingResolvers.delete(ev.id);
    const cb = progressCallbacks.get(ev.id) ?? globalBgUpdateHandler;
    progressCallbacks.delete(ev.id);

    const sizeLabel = ev.bytesWritten > 0 ? formatBytes(ev.bytesWritten) : 'İndirildi';
    const finalUri = ev.localUri || existing?.localUri || '';
    const ext = getExtFromUri(finalUri || existing?.remoteUrl || '');
    const subtitle = `${ext.toUpperCase()} · ${sizeLabel}`;

    const persistAndNotify = async () => {
      let base = existing;
      if (!base) {
        const all = await listDownloads().catch(() => []);
        base = all.find((d) => d.id === ev.id);
      }
      if (base) {
        const finished: DownloadItem = {
          ...base,
          localUri: finalUri || base.localUri,
          progress: 1,
          sizeLabel,
          subtitle,
          status: 'done',
          resumableData: undefined,
        };
        await upsertDownload(finished).catch(() => {});
        cb?.(ev.id, 1, 'done', {
          localUri: finished.localUri,
          sizeLabel,
          subtitle,
          resumableData: undefined,
        });
        resolve?.(finished);
      } else {
        cb?.(ev.id, 1, 'done', {
          localUri: finalUri,
          sizeLabel,
          subtitle,
          resumableData: undefined,
        });
      }
    };
    void persistAndNotify();
  });

  PrismBgDownload.addListener('onDownloadError', (ev: BgDownloadErrorEvent) => {
    activeNativeIds.delete(ev.id);
    nativeLastSavedAt.delete(ev.id);
    const existing = activeNativeItems.get(ev.id);
    activeNativeItems.delete(ev.id);

    const resolve = pendingResolvers.get(ev.id);
    pendingResolvers.delete(ev.id);
    const cb = progressCallbacks.get(ev.id) ?? globalBgUpdateHandler;
    progressCallbacks.delete(ev.id);

    const errMsg = ev.error || 'İndirme Hatası';
    const persistAndNotify = async () => {
      let base = existing;
      if (!base) {
        const all = await listDownloads().catch(() => []);
        base = all.find((d) => d.id === ev.id);
      }
      if (base) {
        const errored: DownloadItem = {
          ...base,
          sizeLabel: errMsg,
          status: 'error',
        };
        await upsertDownload(errored).catch(() => {});
        cb?.(ev.id, errored.progress, 'error', { sizeLabel: errMsg });
        resolve?.(errored);
      } else {
        cb?.(ev.id, 0, 'error', { sizeLabel: errMsg });
      }
    };
    void persistAndNotify();
  });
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
    localUri: item.localUri
      ? resolveLocalDownloadUri(item.localUri)
      : `${DOWNLOAD_DIR}${safeName}.${ext}`,
    ext,
  };
}

async function runNativeBackgroundTask(
  item: DownloadItem,
  onProgress: DownloadProgressCallback,
  resumeFromSaved: boolean
): Promise<DownloadItem> {
  if (!PrismBgDownload) {
    throw new Error('Native background downloader unavailable');
  }
  if (isHlsDownloadUrl(item.remoteUrl)) {
    throw new Error('HLS (.m3u8) canlı/parçalı akışlar çevrimdışı indirilemez.');
  }
  if (isDownloadActive(item.id)) {
    return item;
  }

  startingIds.add(item.id);
  try {
    await ensureDir();
    await assertDiskSpace();
    ensureNativeBgListeners(onProgress);

    const { localUri } = buildLocalUri(item);
    const activeItem: DownloadItem = {
      ...item,
      localUri,
      status: 'downloading',
      sizeLabel: item.sizeLabel || 'İndiriliyor',
    };

    activeNativeIds.add(item.id);
    activeNativeItems.set(item.id, activeItem);
    progressCallbacks.set(item.id, onProgress);
    startingIds.delete(item.id);

    await upsertDownload(activeItem);
    onProgress(item.id, item.progress || 0, 'downloading', {
      localUri,
      sizeLabel: activeItem.sizeLabel,
    });

    const [ua, stream] = await Promise.all([
      getPref('userAgent', 'VLC/3.0.20 LibVLC'),
      getStreamById(item.streamId).catch(() => null),
    ]);
    const headers: Record<string, string> = {
      'User-Agent': ua || 'VLC/3.0.20 LibVLC',
      ...(stream?.httpHeaders || {}),
    };
    const completionPromise = new Promise<DownloadItem>((resolve) => {
      pendingResolvers.set(item.id, resolve);
    });

    const started =
      resumeFromSaved && item.resumableData
        ? await PrismBgDownload.resumeBackgroundDownload(
            item.id,
            item.resumableData,
            item.remoteUrl,
            localUri,
            headers
          )
        : await PrismBgDownload.startBackgroundDownload(item.id, item.remoteUrl, localUri, headers);

    if (!started) {
      activeNativeIds.delete(item.id);
      activeNativeItems.delete(item.id);
      progressCallbacks.delete(item.id);
      pendingResolvers.delete(item.id);
      const errItem: DownloadItem = {
        ...activeItem,
        status: 'error',
        sizeLabel: 'Geçersiz İndirme URL',
      };
      await upsertDownload(errItem);
      onProgress(item.id, activeItem.progress, 'error', { sizeLabel: errItem.sizeLabel });
      return errItem;
    }

    return await completionPromise;
  } catch (err) {
    startingIds.delete(item.id);
    activeNativeIds.delete(item.id);
    activeNativeItems.delete(item.id);
    progressCallbacks.delete(item.id);
    pendingResolvers.delete(item.id);
    const errMsg = err instanceof Error && err.message ? err.message : 'İndirme Hatası';
    const errored: DownloadItem = {
      ...item,
      sizeLabel: errMsg,
      status: 'error',
    };
    await upsertDownload(errored).catch(() => {});
    onProgress(item.id, item.progress, 'error', { sizeLabel: errMsg });
    return errored;
  }
}

async function runDownloadTask(
  item: DownloadItem,
  onProgress: DownloadProgressCallback,
  resumeFromSaved: boolean
): Promise<DownloadItem> {
  if (Platform.OS === 'ios' && PrismBgDownload) {
    return runNativeBackgroundTask(item, onProgress, resumeFromSaved);
  }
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

    const [ua, stream] = await Promise.all([
      getPref('userAgent', 'VLC/3.0.20 LibVLC'),
      getStreamById(item.streamId).catch(() => null),
    ]);
    const headers: Record<string, string> = {
      'User-Agent': ua || 'VLC/3.0.20 LibVLC',
      ...(stream?.httpHeaders || {}),
    };

    const downloadable = parsedSaved
      ? FileSystem.createDownloadResumable(
          parsedSaved.url || item.remoteUrl,
          resolveLocalDownloadUri(parsedSaved.fileUri || localUri),
          parsedSaved.options || { headers },
          progressHandler,
          parsedSaved.resumeData
        )
      : FileSystem.createDownloadResumable(item.remoteUrl, localUri, { headers }, progressHandler);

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
  if (Platform.OS === 'ios' && PrismBgDownload && activeNativeIds.has(item.id)) {
    try {
      const resumeData = await PrismBgDownload.pauseBackgroundDownload(item.id);
      activeNativeIds.delete(item.id);
      nativeLastSavedAt.delete(item.id);
      const currentItem = activeNativeItems.get(item.id) ?? item;
      activeNativeItems.delete(item.id);
      progressCallbacks.delete(item.id);

      const pausedItem: DownloadItem = {
        ...currentItem,
        status: 'paused',
        sizeLabel: 'Duraklatıldı',
        resumableData: resumeData || currentItem.resumableData,
      };
      await upsertDownload(pausedItem);
      onProgress?.(item.id, pausedItem.progress, 'paused', {
        sizeLabel: 'Duraklatıldı',
        resumableData: pausedItem.resumableData,
      });

      const resolve = pendingResolvers.get(item.id);
      pendingResolvers.delete(item.id);
      resolve?.(pausedItem);
    } catch {
      activeNativeIds.delete(item.id);
      activeNativeItems.delete(item.id);
      progressCallbacks.delete(item.id);
      const resolve = pendingResolvers.get(item.id);
      pendingResolvers.delete(item.id);
      resolve?.({ ...item, status: 'paused' });
    }
    return;
  }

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
  const qIdx = batchQueue.findIndex((q) => q.id === item.id);
  if (qIdx >= 0) {
    batchQueue.splice(qIdx, 1);
  }
  if (Platform.OS === 'ios' && PrismBgDownload) {
    try {
      await PrismBgDownload.cancelBackgroundDownload(item.id);
    } catch {
      // ignore native cancel race
    }
    activeNativeIds.delete(item.id);
    activeNativeItems.delete(item.id);
    nativeLastSavedAt.delete(item.id);
    progressCallbacks.delete(item.id);
    const resolve = pendingResolvers.get(item.id);
    pendingResolvers.delete(item.id);
    resolve?.({ ...item, status: 'paused' });
  }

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
      await FileSystem.deleteAsync(resolveLocalDownloadUri(item.localUri), { idempotent: true });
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
      const info = await FileSystem.getInfoAsync(resolveLocalDownloadUri(d.localUri));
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

export async function syncNativeBackgroundDownloads(
  onUpdate?: DownloadProgressCallback
): Promise<void> {
  if (Platform.OS !== 'ios' || !PrismBgDownload) {
    await recoverInterruptedDownloads();
    return;
  }

  ensureNativeBgListeners(onUpdate);
  try {
    const [tasks, dbDownloads] = await Promise.all([
      PrismBgDownload.getAllBackgroundDownloadTasks(),
      listDownloads(),
    ]);
    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    const ackedIds: string[] = [];

    for (const d of dbDownloads) {
      const t = taskMap.get(d.id);
      if (t) {
        if (t.status === 'done') {
          const finalUri = resolveLocalDownloadUri(t.localUri || d.localUri);
          const sizeLabel = t.bytesWritten > 0 ? formatBytes(t.bytesWritten) : 'İndirildi';
          const ext = getExtFromUri(finalUri || d.remoteUrl);
          const subtitle = `${ext.toUpperCase()} · ${sizeLabel}`;
          const finished: DownloadItem = {
            ...d,
            localUri: finalUri,
            progress: 1,
            sizeLabel,
            subtitle,
            status: 'done',
            resumableData: undefined,
          };
          activeNativeIds.delete(d.id);
          activeNativeItems.delete(d.id);
          await upsertDownload(finished);
          ackedIds.push(d.id);
          onUpdate?.(d.id, 1, 'done', {
            localUri: finalUri,
            sizeLabel,
            subtitle,
            resumableData: undefined,
          });
        } else if (t.status === 'error') {
          const errLabel = t.error || 'İndirme Hatası';
          activeNativeIds.delete(d.id);
          activeNativeItems.delete(d.id);
          await upsertDownload({ ...d, status: 'error', sizeLabel: errLabel });
          ackedIds.push(d.id);
          onUpdate?.(d.id, d.progress, 'error', { sizeLabel: errLabel });
        } else if (t.status === 'downloading') {
          const sizeLabel =
            t.totalBytesExpected > 0
              ? `${formatBytes(t.bytesWritten)} / ${formatBytes(t.totalBytesExpected)}`
              : t.bytesWritten > 0
                ? formatBytes(t.bytesWritten)
                : d.sizeLabel || 'İndiriliyor';
          const updated: DownloadItem = {
            ...d,
            localUri: resolveLocalDownloadUri(t.localUri || d.localUri),
            status: 'downloading',
            progress: t.progress,
            sizeLabel,
          };
          activeNativeIds.add(d.id);
          activeNativeItems.set(d.id, updated);
          await upsertDownload(updated);
          onUpdate?.(d.id, t.progress, 'downloading', { sizeLabel });
        } else if (t.status === 'paused') {
          activeNativeIds.delete(d.id);
          activeNativeItems.delete(d.id);
          await upsertDownload({ ...d, status: 'paused', progress: t.progress, sizeLabel: 'Duraklatıldı' });
          onUpdate?.(d.id, t.progress, 'paused', { sizeLabel: 'Duraklatıldı' });
        }
      } else if (d.status === 'downloading' && !activeNativeIds.has(d.id) && !activeTasks.has(d.id)) {
        await upsertDownload({ ...d, status: 'paused', sizeLabel: 'Duraklatıldı' });
        onUpdate?.(d.id, d.progress, 'paused', { sizeLabel: 'Duraklatıldı' });
      }
    }

    if (ackedIds.length > 0) {
      await PrismBgDownload.ackBackgroundDownloadEvents(ackedIds).catch(() => {});
    }

    if (activeNativeIds.size === 0 && activeTasks.size === 0) {
      const queuedRows = dbDownloads.filter(
        (d) =>
          d.status === 'paused' &&
          d.sizeLabel === 'Sırada' &&
          !batchQueue.some((q) => q.id === d.id)
      );
      if (queuedRows.length > 0) {
        batchQueue.push(...queuedRows);
        if (onUpdate) {
          void drainBatchQueue(onUpdate);
        }
      }
    }
  } catch {
    await recoverInterruptedDownloads();
  }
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
