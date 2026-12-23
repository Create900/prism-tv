import * as FileSystem from 'expo-file-system/legacy';
import { OpenSubtitleResult } from '@/types/iptv';

const API_BASE = 'https://api.opensubtitles.com/api/v1';

export async function searchOpenSubtitles(
  query: string,
  apiKey: string,
  languages: string[] = ['tr', 'en']
): Promise<OpenSubtitleResult[]> {
  if (!apiKey.trim()) {
    return [];
  }

  const params = new URLSearchParams({
    query,
    languages: languages.join(','),
    order_by: 'download_count',
    order_direction: 'desc',
  });

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/subtitles?${params.toString()}`, {
      headers: {
        'Api-Key': apiKey.trim(),
        'User-Agent': 'PrismTV v1.0.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err: unknown) {
    clearTimeout(timer);
    if (timedOut) {
      throw new Error('OpenSubtitles araması zaman aşımına uğradı.');
    }
    throw err;
  }
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`OpenSubtitles API hatası: HTTP ${res.status}`);
  }

  const json = await res.json();
  const data = Array.isArray(json?.data) ? json.data : [];

  return data.slice(0, 12).map((row: any, idx: number) => {
    const attr = row.attributes || {};
    const firstFile = Array.isArray(attr.files) ? attr.files[0] : {};
    const langCode = String(attr.language || 'tr').toUpperCase();
    return {
      id: String(row.id || idx),
      fileId: Number(firstFile?.file_id || 0),
      language: langCode === 'TR' ? 'Türkçe (TR)' : langCode === 'EN' ? 'English (EN)' : langCode,
      release: String(attr.release || firstFile?.file_name || 'Altyazı.srt'),
      downloadCount: Number(attr.download_count || 0),
      matchScore: attr.from_trusted ? '%99 Güvenilir' : '%95 Uyumlu',
    };
  });
}

export async function downloadSubtitleToCache(
  fileId: number,
  apiKey: string
): Promise<string | null> {
  if (!apiKey.trim()) return null;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);

  let linkRes: Response;
  try {
    linkRes = await fetch(`${API_BASE}/download`, {
      method: 'POST',
      headers: {
        'Api-Key': apiKey.trim(),
        'Content-Type': 'application/json',
        'User-Agent': 'PrismTV v1.0.0',
        Accept: 'application/json',
      },
      body: JSON.stringify({ file_id: fileId }),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    clearTimeout(timer);
    if (timedOut) {
      throw new Error('Altyazı indirme isteği zaman aşımına uğradı.');
    }
    throw err;
  }
  clearTimeout(timer);

  if (!linkRes.ok) {
    throw new Error(`Altyazı indirme bağlantısı alınamadı (HTTP ${linkRes.status})`);
  }

  const linkJson = await linkRes.json();
  const downloadUrl = linkJson?.link;
  if (!downloadUrl) return null;

  const destUri = `${FileSystem.cacheDirectory}prism_sub_${fileId}.srt`;
  const result = await FileSystem.downloadAsync(downloadUrl, destUri);
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
    throw new Error(`Altyazı dosyası indirilemedi (HTTP ${result.status})`);
  }
  return result.uri;
}
