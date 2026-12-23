import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Category, ContentKind, Profile, StreamItem } from '@/types/iptv';

function fnv1aHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function splitExtInfLine(line: string): { attrsPart: string; title: string } {
  const body = line.slice('#EXTINF:'.length);
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === ',' && !inSingle && !inDouble) {
      return {
        attrsPart: body.slice(0, i),
        title: body.slice(i + 1).trim(),
      };
    }
  }
  return { attrsPart: body, title: '' };
}

function extractAttr(attrsPart: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`(?:^|\\s)${escaped}=(?:"([^"]*)"|'([^']*)'|([^\\s,]+))`, 'i');
  const match = attrsPart.match(rx);
  const val = match?.[1] ?? match?.[2] ?? match?.[3];
  const trimmed = val?.trim();
  return trimmed ? trimmed : undefined;
}

function detectKind(group: string, name: string, url: string): ContentKind {
  if (
    /\/series\//i.test(url) ||
    /\bS\d{1,2}E\d{1,2}\b/i.test(name) ||
    /\bS\d{1,2}E\d{1,2}\b/i.test(url) ||
    /\b(diziler|series)\b/i.test(group)
  ) {
    return 'series';
  }
  if (
    /\/movie\//i.test(url) ||
    /\.(mkv|mp4|avi|mov|m4v)(\?|$)/i.test(url) ||
    /\b(vod|filmler|movies|sinema)\b/i.test(group)
  ) {
    return 'movie';
  }
  return 'live';
}

class M3uStreamParser {
  private readonly profileId: string;
  private readonly catMap = new Map<string, Category>();
  private readonly streams: StreamItem[] = [];
  private readonly seenIds = new Map<string, number>();

  private remainder = '';
  private currentName = '';
  private currentGroup = 'Genel';
  private currentLogo: string | undefined;
  private currentEpgId: string | undefined;
  private currentHeaders: Record<string, string> = {};
  private hasGroupFromExtInf = false;
  private counter = 0;

  constructor(profileId: string) {
    this.profileId = profileId;
  }

  private resetItemMeta(): void {
    this.currentName = '';
    this.currentGroup = 'Genel';
    this.currentLogo = undefined;
    this.currentEpgId = undefined;
    this.currentHeaders = {};
    this.hasGroupFromExtInf = false;
  }

  private processLine(rawLine: string): void {
    const line = rawLine.replace(/^\uFEFF/, '').trim();
    if (!line) return;

    if (line.startsWith('#EXTINF:')) {
      this.resetItemMeta();
      const { attrsPart, title } = splitExtInfLine(line);
      this.currentLogo = extractAttr(attrsPart, 'tvg-logo');
      this.currentEpgId = extractAttr(attrsPart, 'tvg-id');
      const grp = extractAttr(attrsPart, 'group-title');
      if (grp) {
        this.currentGroup = grp;
        this.hasGroupFromExtInf = true;
      }
      this.currentName = title || `Kanal ${this.counter + 1}`;
      return;
    }

    if (line.startsWith('#EXTGRP:')) {
      const grp = line.slice('#EXTGRP:'.length).trim();
      if (grp && !this.hasGroupFromExtInf) {
        this.currentGroup = grp;
      }
      return;
    }

    if (line.startsWith('#EXTVLCOPT:')) {
      const opt = line.slice('#EXTVLCOPT:'.length).trim();
      const eqIdx = opt.indexOf('=');
      if (eqIdx > 0) {
        const k = opt.slice(0, eqIdx).trim().toLowerCase();
        const v = opt.slice(eqIdx + 1).trim();
        if (k === 'http-user-agent' && v) {
          this.currentHeaders['User-Agent'] = v;
        } else if (k === 'http-referrer' && v) {
          this.currentHeaders.Referer = v;
        }
      }
      return;
    }

    if (line.startsWith('#KODIPROP:')) {
      const prop = line.slice('#KODIPROP:'.length).trim();
      if (prop.toLowerCase().startsWith('inputstream.adaptive.stream_headers=')) {
        const rawHdr = prop.slice('inputstream.adaptive.stream_headers='.length);
        for (const pair of rawHdr.split('&')) {
          const eqIdx = pair.indexOf('=');
          if (eqIdx > 0) {
            const hk = pair.slice(0, eqIdx).trim();
            const hv = pair.slice(eqIdx + 1).trim();
            if (hk && hv) {
              this.currentHeaders[safeDecodeURIComponent(hk)] = safeDecodeURIComponent(hv);
            }
          }
        }
      }
      return;
    }

    if (line.startsWith('#')) {
      return;
    }

    if (/^(https?|rtmps?|rtsps?):\/\//i.test(line)) {
      this.counter++;
      const kind = detectKind(this.currentGroup, this.currentName, line);
      const catKey = `${this.profileId}_${kind}_${this.currentGroup}`;
      if (!this.catMap.has(catKey)) {
        this.catMap.set(catKey, {
          id: catKey,
          profileId: this.profileId,
          remoteId: this.currentGroup,
          name: this.currentGroup,
          kind,
          isHidden: false,
          isLocked: false,
          sortOrder: this.catMap.size,
        });
      }

      const extMatch = line.match(/\.([a-z0-9]{2,5})(\?|$)/i);
      const ext = extMatch?.[1]?.toLowerCase() || (kind === 'live' ? 'ts' : 'mp4');

      const idSeed = this.currentEpgId ? `${this.currentEpgId}|${kind}|${line}` : line;
      const baseId = `${this.profileId}_m3u_${fnv1aHashHex(idSeed)}`;
      const dupCount = this.seenIds.get(baseId) ?? 0;
      this.seenIds.set(baseId, dupCount + 1);
      const streamId = dupCount === 0 ? baseId : `${baseId}_${dupCount}`;

      const hasHeaders = Object.keys(this.currentHeaders).length > 0;
      this.streams.push({
        id: streamId,
        profileId: this.profileId,
        categoryId: catKey,
        kind,
        name: this.currentName || `Yayın ${this.counter}`,
        streamUrl: line,
        logoUrl: this.currentLogo,
        epgChannelId: this.currentEpgId,
        containerExt: ext,
        engineHint: ext === 'mkv' || ext === 'ts' || ext === 'avi' ? 'VLCKit' : 'AVPlayer',
        httpHeaders: hasHeaders ? { ...this.currentHeaders } : undefined,
      });
    }

    this.resetItemMeta();
  }

  feedChunk(chunk: string): void {
    const combined = this.remainder + chunk;
    let start = 0;
    let nl = combined.indexOf('\n', start);
    while (nl !== -1) {
      const line = combined.slice(start, nl);
      this.processLine(line);
      start = nl + 1;
      nl = combined.indexOf('\n', start);
    }
    this.remainder = combined.slice(start);
  }

  finish(): { categories: Category[]; streams: StreamItem[] } {
    if (this.remainder.trim()) {
      this.processLine(this.remainder);
    }
    this.remainder = '';
    return {
      categories: Array.from(this.catMap.values()),
      streams: this.streams,
    };
  }
}

export function parseM3uPlaylist(
  profileId: string,
  rawText: string
): { categories: Category[]; streams: StreamItem[] } {
  const parser = new M3uStreamParser(profileId);
  const SLICE_SIZE = 256 * 1024;
  for (let i = 0; i < rawText.length; i += SLICE_SIZE) {
    parser.feedChunk(rawText.slice(i, i + SLICE_SIZE));
  }
  return parser.finish();
}

export function safeDecodeURIComponent(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function splitCompleteUtf8(bytes: Uint8Array): { complete: Uint8Array; trailing: Uint8Array<ArrayBuffer> } {
  const len = bytes.length;
  if (len === 0) return { complete: bytes, trailing: new Uint8Array(0) };
  // Walk backwards at most 3 bytes to see if the end is an incomplete multi-byte UTF-8 sequence
  let i = len - 1;
  while (i >= 0 && i >= len - 4 && (bytes[i] & 0xc0) === 0x80) {
    i--;
  }
  if (i >= 0 && (bytes[i] & 0x80) !== 0) {
    const b = bytes[i];
    const expectedLen =
      (b & 0xe0) === 0xc0 ? 2 : (b & 0xf0) === 0xe0 ? 3 : (b & 0xf8) === 0xf0 ? 4 : 1;
    if (len - i < expectedLen) {
      return { complete: bytes.subarray(0, i), trailing: new Uint8Array(bytes.subarray(i)) };
    }
  }
  return { complete: bytes, trailing: new Uint8Array(0) };
}

function resolveLocalDocumentUri(uri: string): string {
  if (!FileSystem.documentDirectory) return uri;
  const marker = '/Documents/';
  const idx = uri.indexOf(marker);
  if (idx >= 0) {
    const rel = uri.slice(idx + marker.length).replace(/^\/+/, '');
    return `${FileSystem.documentDirectory}${rel}`;
  }
  return uri;
}

const WIN1254_HIGH =
  '\u20AC\u0081\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u008D\u017D\u008F' +
  '\u0090\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u009D\u017E\u0178' +
  '\u00A0\u00A1\u00A2\u00A3\u00A4\u00A5\u00A6\u00A7\u00A8\u00A9\u00AA\u00AB\u00AC\u00AD\u00AE\u00AF' +
  '\u00B0\u00B1\u00B2\u00B3\u00B4\u00B5\u00B6\u00B7\u00B8\u00B9\u00BA\u00BB\u00BC\u00BD\u00BE\u00BF' +
  '\u00C0\u00C1\u00C2\u00C3\u00C4\u00C5\u00C6\u00C7\u00C8\u00C9\u00CA\u00CB\u00CC\u00CD\u00CE\u00CF' +
  '\u011E\u00D1\u00D2\u00D3\u00D4\u00D5\u00D6\u00D7\u00D8\u00D9\u00DA\u00DB\u00DC\u0130\u015E\u00DF' +
  '\u00E0\u00E1\u00E2\u00E3\u00E4\u00E5\u00E6\u00E7\u00E8\u00E9\u00EA\u00EB\u00EC\u00ED\u00EE\u00EF' +
  '\u011F\u00F1\u00F2\u00F3\u00F4\u00F5\u00F6\u00F7\u00F8\u00F9\u00FA\u00FB\u00FC\u0131\u015F\u00FF';

function decodeChunkBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      out += b < 0x80 ? String.fromCharCode(b) : WIN1254_HIGH[b - 0x80];
    }
    return out;
  }
}

export async function parseM3uFile(
  profileId: string,
  fileUri: string
): Promise<{ categories: Category[]; streams: StreamItem[] }> {
  const info = await FileSystem.getInfoAsync(fileUri);
  if (!info.exists) {
    throw new Error('M3U dosyası diskte bulunamadı.');
  }
  const totalSize = typeof info.size === 'number' ? info.size : 0;
  const parser = new M3uStreamParser(profileId);
  const CHUNK_SIZE = 512 * 1023; // multiple of 3 bytes for Base64 chunking

  if (totalSize === 0) {
    const raw = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    parser.feedChunk(raw);
    return parser.finish();
  }

  let pendingBytes: Uint8Array = new Uint8Array(0);
  let chunkIdx = 0;

  for (let offset = 0; offset < totalSize; offset += CHUNK_SIZE) {
    const length = Math.min(CHUNK_SIZE, totalSize - offset);
    const b64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
      position: offset,
      length,
    });
    const rawBytes = base64ToBytes(b64);
    let combined: Uint8Array;
    if (pendingBytes.length > 0) {
      combined = new Uint8Array(pendingBytes.length + rawBytes.length);
      combined.set(pendingBytes, 0);
      combined.set(rawBytes, pendingBytes.length);
    } else {
      combined = rawBytes;
    }

    const isLastChunk = offset + length >= totalSize;
    if (isLastChunk) {
      pendingBytes = new Uint8Array(0);
      parser.feedChunk(decodeChunkBytes(combined));
    } else {
      const { complete, trailing } = splitCompleteUtf8(combined);
      pendingBytes = trailing;
      if (complete.length > 0) {
        parser.feedChunk(decodeChunkBytes(complete));
      }
    }
    if (chunkIdx % 2 === 1) {
      await new Promise((r) => setTimeout(r, 0));
    }
    chunkIdx++;
  }

  return parser.finish();
}

export async function syncM3uProvider(profile: Profile) {
  const target = (profile.serverUrl || '').trim();
  if (target.startsWith('file://')) {
    let resolvedTarget = target;
    let info = await FileSystem.getInfoAsync(resolvedTarget);
    if (!info.exists) {
      const remapped = resolveLocalDocumentUri(target);
      if (remapped !== target) {
        const remappedInfo = await FileSystem.getInfoAsync(remapped);
        if (remappedInfo.exists) {
          resolvedTarget = remapped;
          info = remappedInfo;
        }
      }
    }
    if (!info.exists) {
      throw new Error('Yerel M3U dosyası bulunamadı. Lütfen dosyayı yeniden içe aktarın.');
    }
    return parseM3uFile(profile.id, resolvedTarget);
  }

  if (!/^https?:\/\//i.test(target)) {
    throw new Error('Yerel M3U dosyası yolu geçersiz. Lütfen dosyayı yeniden içe aktarın.');
  }

  if (Platform.OS === 'web' || !FileSystem.cacheDirectory) {
    const res = await fetch(target, {
      headers: { 'User-Agent': profile.userAgent || 'VLC/3.0.20 LibVLC' },
    });
    if (!res.ok) {
      throw new Error(`M3U indirme hatası: HTTP ${res.status}`);
    }
    const text = await res.text();
    const parser = new M3uStreamParser(profile.id);
    parser.feedChunk(text);
    return parser.finish();
  }

  const tempPath = `${FileSystem.cacheDirectory}m3u_sync_${profile.id}_${Date.now()}.m3u`;
  try {
    const res = await FileSystem.downloadAsync(target, tempPath, {
      headers: { 'User-Agent': profile.userAgent || 'VLC/3.0.20 LibVLC' },
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`M3U indirme hatası: HTTP ${res.status}`);
    }
    return await parseM3uFile(profile.id, res.uri);
  } finally {
    await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
  }
}
