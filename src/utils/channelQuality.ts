const COUNTRY_PREFIX_RE = /^(?:TR|US|UK|GB|DE|FR|NL|IT|ES|AR|AZ|RU|PT|BR|CA|AU|VIP|4K|UHD|FHD|HD|SD)[\s:|\-\]]+/i;
const BRACKET_PREFIX_RE = /^(?:\[[^\]]{1,10}\]|\([^)]{1,10}\))\s*/;

const QUALITY_TOKEN_RE =
  /\b(4K|UHD|ULTRA\s*HD|FHD|FULL\s*HD|HD|SD|HEVC|H\.?265|H\.?264|RAW|VIP|BACKUP|YEDEK|50FPS|60FPS|1080P|720P|2160P)\b/gi;

export interface ChannelQualityBadge {
  label: string;
  rank: number;
}

/**
 * Extracts a normalized quality badge and sort rank (higher = better) from a channel name.
 */
export function detectChannelQuality(name: string): ChannelQualityBadge {
  const upper = name.toUpperCase();
  if (/\b(4K|UHD|2160P|ULTRA\s*HD)\b/.test(upper)) {
    return { label: '4K', rank: 60 };
  }
  if (/\b(HEVC|H\.?265)\b/.test(upper)) {
    return { label: 'HEVC', rank: 55 };
  }
  if (/\b(FHD|FULL\s*HD|1080P)\b/.test(upper)) {
    return { label: 'FHD', rank: 50 };
  }
  if (/\bRAW\b/.test(upper)) {
    return { label: 'RAW', rank: 45 };
  }
  if (/\b(HD|720P)\b/.test(upper)) {
    return { label: 'HD', rank: 40 };
  }
  if (/\bSD\b/.test(upper)) {
    return { label: 'SD', rank: 20 };
  }
  return { label: 'Yayın', rank: 30 };
}

/**
 * Normalizes a channel name to its core root name by stripping country prefixes,
 * quality/codec tags (4K, FHD, HD, HEVC, RAW, etc.), and punctuation.
 */
export function normalizeChannelRootName(name: string): string {
  let cleaned = name.trim();
  for (let i = 0; i < 3; i++) {
    const next = cleaned.replace(BRACKET_PREFIX_RE, '').replace(COUNTRY_PREFIX_RE, '').trim();
    if (next === cleaned) break;
    cleaned = next;
  }

  cleaned = cleaned
    .replace(QUALITY_TOKEN_RE, ' ')
    .replace(/[İI]/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/[Şş]/g, 's')
    .replace(/[Ğğ]/g, 'g')
    .replace(/[Üü]/g, 'u')
    .replace(/[Öö]/g, 'o')
    .replace(/[Çç]/g, 'c')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  return cleaned;
}

/**
 * Extracts normalized search tokens from the root channel name for FTS5 lookup.
 */
export function extractChannelRootTokens(name: string): string[] {
  const root = normalizeChannelRootName(name);
  if (!root) return [];
  return root.split(/\s+/).filter((t) => t.length > 0);
}
