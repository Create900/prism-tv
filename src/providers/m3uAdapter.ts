import { Category, ContentKind, Profile, StreamItem } from '@/types/iptv';

function extractAttr(line: string, key: string): string | undefined {
  const rx = new RegExp(`${key}="([^"]*)"`, 'i');
  const match = line.match(rx);
  return match?.[1]?.trim() || undefined;
}

function detectKind(group: string, url: string): ContentKind {
  const lower = `${group} ${url}`.toLowerCase();
  if (lower.includes('/movie/') || lower.includes('vod') || /\.(mkv|mp4|avi)(\?|$)/.test(lower)) {
    return lower.includes('/series/') || /s\d{1,2}e\d{1,2}/i.test(lower) ? 'series' : 'movie';
  }
  if (lower.includes('/series/')) return 'series';
  return 'live';
}

export function parseM3uPlaylist(
  profileId: string,
  rawText: string
): { categories: Category[]; streams: StreamItem[] } {
  const lines = rawText.split(/\r?\n/);
  const catMap = new Map<string, Category>();
  const streams: StreamItem[] = [];

  let currentName = '';
  let currentGroup = 'Genel';
  let currentLogo: string | undefined;
  let currentEpgId: string | undefined;
  let counter = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentLogo = extractAttr(line, 'tvg-logo');
      currentEpgId = extractAttr(line, 'tvg-id');
      currentGroup = extractAttr(line, 'group-title') || 'Genel';
      const commaIdx = line.lastIndexOf(',');
      currentName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : `Kanal ${counter + 1}`;
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (/^https?:\/\//i.test(line) || line.startsWith('rtmp://') || line.startsWith('rtsp://')) {
      const kind = detectKind(currentGroup, line);
      const catKey = `${profileId}_${kind}_${currentGroup}`;
      if (!catMap.has(catKey)) {
        catMap.set(catKey, {
          id: catKey,
          profileId,
          remoteId: currentGroup,
          name: currentGroup,
          kind,
          isHidden: false,
          isLocked: false,
          sortOrder: catMap.size,
        });
      }

      const extMatch = line.match(/\.([a-z0-9]{2,5})(\?|$)/i);
      const ext = extMatch?.[1]?.toLowerCase() || (kind === 'live' ? 'ts' : 'mp4');

      streams.push({
        id: `${profileId}_m3u_${counter++}`,
        profileId,
        categoryId: catKey,
        kind,
        name: currentName || `Yayın ${counter}`,
        streamUrl: line,
        logoUrl: currentLogo,
        epgChannelId: currentEpgId,
        containerExt: ext,
        engineHint: ext === 'mkv' || ext === 'ts' || ext === 'avi' ? 'VLCKit' : 'AVPlayer',
      });

      currentName = '';
      currentLogo = undefined;
      currentEpgId = undefined;
    }
  }

  return {
    categories: Array.from(catMap.values()),
    streams,
  };
}

export async function syncM3uProvider(profile: Profile) {
  const res = await fetch(profile.serverUrl, {
    headers: { 'User-Agent': profile.userAgent || 'VLC/3.0.20 LibVLC' },
  });
  if (!res.ok) {
    throw new Error(`M3U indirme hatası: HTTP ${res.status}`);
  }
  const text = await res.text();
  return parseM3uPlaylist(profile.id, text);
}
