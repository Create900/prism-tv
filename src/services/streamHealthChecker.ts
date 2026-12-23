import { StreamItem } from '@/types/iptv';

export interface ServerPingResult {
  reachable: boolean;
  latencyMs: number | null;
  label: string;
  tier: 'excellent' | 'medium' | 'poor' | 'offline';
}

export async function pingIptvServer(
  serverUrl: string,
  userAgent = 'VLC/3.0.20 LibVLC',
  timeoutMs = 5000
): Promise<ServerPingResult> {
  const trimmed = (serverUrl || '').trim();
  if (!trimmed) {
    return { reachable: false, latencyMs: null, label: 'Erişilemiyor', tier: 'offline' };
  }

  let targetUrl = trimmed;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://${trimmed}`);
    targetUrl = `${parsed.protocol}//${parsed.host}/`;
  } catch {
    return { reachable: false, latencyMs: null, label: 'Erişilemiyor', tier: 'offline' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(targetUrl, {
      method: 'HEAD',
      headers: { 'User-Agent': userAgent },
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Date.now() - start);
    if (res.status >= 500) {
      return {
        reachable: false,
        latencyMs,
        label: `${latencyMs} ms • Sunucu Hatası`,
        tier: 'offline',
      };
    }
    if (latencyMs <= 100) {
      return { reachable: true, latencyMs, label: `${latencyMs} ms • Mükemmel`, tier: 'excellent' };
    }
    if (latencyMs <= 250) {
      return { reachable: true, latencyMs, label: `${latencyMs} ms • Orta`, tier: 'medium' };
    }
    return { reachable: true, latencyMs, label: `${latencyMs} ms • Yavaş`, tier: 'poor' };
  } catch {
    return { reachable: false, latencyMs: null, label: 'Erişilemiyor', tier: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

export interface StreamHealthScanProgress {
  checked: number;
  total: number;
  deadIds: string[];
  aliveCount: number;
}

export async function checkSingleStreamAlive(
  stream: StreamItem,
  userAgent = 'VLC/3.0.20 LibVLC',
  timeoutMs = 4500,
  parentSignal?: AbortSignal
): Promise<boolean> {
  if (!stream.streamUrl || !/^https?:\/\//i.test(stream.streamUrl)) {
    return false;
  }

  const runProbe = async (method: 'HEAD' | 'GET', useRange: boolean): Promise<{ ok: boolean; status: number }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        return { ok: false, status: 0 };
      }
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    try {
      const headers: Record<string, string> = {
        'User-Agent': userAgent,
        ...(stream.httpHeaders ?? {}),
      };
      if (useRange) {
        headers.Range = 'bytes=0-1023';
      }
      const res = await fetch(stream.streamUrl, {
        method,
        headers,
        signal: controller.signal,
      });
      if (method === 'GET') {
        controller.abort();
      }
      const status = res.status;
      const ok = (status >= 200 && status < 400) || status === 416;
      return { ok, status };
    } catch {
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }
  };

  const runGetRangeXhr = (): Promise<{ ok: boolean; status: number }> => {
    return new Promise((resolve) => {
      if (parentSignal?.aborted) {
        resolve({ ok: false, status: 0 });
        return;
      }
      const xhr = new XMLHttpRequest();
      let settled = false;
      const finish = (ok: boolean, status: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (parentSignal) {
          parentSignal.removeEventListener('abort', onParentAbort);
        }
        resolve({ ok, status });
      };
      const onParentAbort = () => {
        try {
          xhr.abort();
        } catch {
          // ignore abort error
        }
        finish(false, 0);
      };
      const timer = setTimeout(() => {
        try {
          xhr.abort();
        } catch {
          // ignore timeout abort error
        }
        finish(false, 0);
      }, timeoutMs);

      if (parentSignal) {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }

      try {
        xhr.open('GET', stream.streamUrl, true);
        xhr.setRequestHeader('User-Agent', userAgent);
        xhr.setRequestHeader('Range', 'bytes=0-1023');
        if (stream.httpHeaders) {
          for (const [k, v] of Object.entries(stream.httpHeaders)) {
            if (k && v) xhr.setRequestHeader(k, v);
          }
        }
        xhr.onreadystatechange = () => {
          if (settled) return;
          if (xhr.readyState >= 2) {
            const status = xhr.status || 0;
            if (status > 0) {
              const ok = (status >= 200 && status < 400) || status === 416;
              try {
                xhr.abort();
              } catch {
                // ignore abort after headers received
              }
              finish(ok, status);
            }
          }
        };
        xhr.onerror = () => finish(false, xhr.status || 0);
        xhr.ontimeout = () => finish(false, 0);
        xhr.send();
      } catch {
        finish(false, 0);
      }
    });
  };

  const headRes = await runProbe('HEAD', false);
  if (headRes.ok) return true;
  if (parentSignal?.aborted) return false;
  // Many IPTV origins reject HEAD with 403/405/501; fallback to a 1KB Range GET probe via XHR
  if (headRes.status === 403 || headRes.status === 405 || headRes.status === 501 || headRes.status === 0) {
    const getRes = await runGetRangeXhr();
    return getRes.ok;
  }
  return false;
}

export async function scanStreamsHealth(opts: {
  streams: StreamItem[];
  userAgent?: string;
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (progress: StreamHealthScanProgress) => void;
}): Promise<StreamHealthScanProgress> {
  const { streams, userAgent = 'VLC/3.0.20 LibVLC', concurrency = 2, signal, onProgress } = opts;
  const effectiveConcurrency = Math.min(3, Math.max(1, concurrency), Math.max(1, streams.length));
  const total = streams.length;
  let checked = 0;
  let aliveCount = 0;
  const deadIds: string[] = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < total && !signal?.aborted) {
      const idx = cursor++;
      const stream = streams[idx];
      const alive = await checkSingleStreamAlive(stream, userAgent, 4500, signal);
      if (signal?.aborted) break;
      checked++;
      if (alive) {
        aliveCount++;
      } else {
        deadIds.push(stream.id);
      }
      onProgress?.({ checked, total, deadIds: [...deadIds], aliveCount });
    }
  };

  const workers = Array.from({ length: effectiveConcurrency }, () => worker());
  await Promise.all(workers);

  return { checked, total, deadIds, aliveCount };
}
