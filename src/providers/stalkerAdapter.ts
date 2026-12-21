import { Category, Profile, StreamItem } from '@/types/iptv';

export interface StalkerSession {
  portalUrl: string;
  token: string;
  mac: string;
  userAgent: string;
}

function cleanPortalUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('load.php')) return trimmed;
  if (trimmed.endsWith('/c')) return `${trimmed.slice(0, -2)}/portal.php`;
  return `${trimmed}/portal.php`;
}

function stalkerHeaders(mac: string, userAgent: string, token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent':
      userAgent || 'Mozilla/5.0 (QtEmbedded; U; Linux; C) MAG250 stbapp ver: 2 rev: 250',
    Cookie: `mac=${encodeURIComponent(mac)}; stb_lang=tr; timezone=Europe%2FIstanbul`,
    'X-User-Agent': 'Model: MAG250; Link: WiFi',
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function createStalkerSession(profile: Profile): Promise<StalkerSession> {
  const portalUrl = cleanPortalUrl(profile.serverUrl);
  const mac = profile.macAddress || '00:1A:79:00:00:01';

  const hsUrl = `${portalUrl}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`;
  const hsRes = await fetch(hsUrl, { headers: stalkerHeaders(mac, profile.userAgent) });
  if (!hsRes.ok) throw new Error(`Stalker handshake hatası: HTTP ${hsRes.status}`);
  const hsJson = await hsRes.json();
  const token = hsJson?.js?.token;
  if (!token) throw new Error('Stalker portal token döndürmedi');

  // Register MAG profile session
  await fetch(`${portalUrl}?type=stb&action=get_profile&JsHttpRequest=1-xml`, {
    headers: stalkerHeaders(mac, profile.userAgent, token),
  }).catch(() => {});

  return { portalUrl, token, mac, userAgent: profile.userAgent };
}

export async function resolveStalkerPlayLink(
  session: StalkerSession,
  cmd: string
): Promise<string> {
  const url = `${session.portalUrl}?type=itv&action=create_link&cmd=${encodeURIComponent(cmd)}&JsHttpRequest=1-xml`;
  const res = await fetch(url, {
    headers: stalkerHeaders(session.mac, session.userAgent, session.token),
  });
  const json = await res.json();
  const rawCmd = String(json?.js?.cmd || '');
  return rawCmd.replace(/^ffmpeg\s+/i, '').trim();
}

export async function syncStalkerProvider(
  profile: Profile
): Promise<{ categories: Category[]; streams: StreamItem[] }> {
  const session = await createStalkerSession(profile);

  const [genresRes, channelsRes] = await Promise.all([
    fetch(`${session.portalUrl}?type=itv&action=get_genres&JsHttpRequest=1-xml`, {
      headers: stalkerHeaders(session.mac, session.userAgent, session.token),
    }).then((r) => r.json()),
    fetch(`${session.portalUrl}?type=itv&action=get_all_channels&JsHttpRequest=1-xml`, {
      headers: stalkerHeaders(session.mac, session.userAgent, session.token),
    }).then((r) => r.json()),
  ]);

  const categories: Category[] = (genresRes?.js || []).map((g: any, idx: number) => ({
    id: `${profile.id}_stk_${g.id}`,
    profileId: profile.id,
    remoteId: String(g.id),
    name: String(g.title || 'MAG Kanal'),
    kind: 'live' as const,
    isHidden: false,
    isLocked: false,
    sortOrder: idx,
  }));

  const streams: StreamItem[] = (channelsRes?.js?.data || []).map((ch: any) => ({
    id: `${profile.id}_stk_ch_${ch.id}`,
    profileId: profile.id,
    categoryId: `${profile.id}_stk_${ch.tv_genre_id}`,
    kind: 'live' as const,
    name: String(ch.name || 'Kanal'),
    streamUrl: String(ch.cmd || '').replace(/^ffmpeg\s+/i, '').trim(),
    logoUrl: ch.logo || undefined,
    containerExt: 'ts',
    remoteId: String(ch.id),
    engineHint: 'VLCKit' as const,
  }));

  return { categories, streams };
}
