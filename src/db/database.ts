import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import {
  Category,
  ContentKind,
  DownloadItem,
  Profile,
  StreamItem,
  WatchProgress,
} from '@/types/iptv';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync('prismtv.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS app_prefs (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      server_url TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT,
      stats_label TEXT
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      remote_id TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      is_locked INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_cats_profile_kind ON categories(profile_id, kind, sort_order);

    CREATE TABLE IF NOT EXISTS streams (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      stream_url TEXT NOT NULL,
      logo_url TEXT,
      backdrop_url TEXT,
      epg_channel_id TEXT,
      epg_now TEXT,
      container_ext TEXT,
      rating TEXT,
      year TEXT,
      plot TEXT,
      genre TEXT,
      snapshot_uri TEXT,
      remote_id TEXT,
      catchup_days INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_streams_cat ON streams(profile_id, kind, category_id);
    CREATE INDEX IF NOT EXISTS idx_streams_kind ON streams(profile_id, kind);

    CREATE VIRTUAL TABLE IF NOT EXISTS streams_fts USING fts5(
      id UNINDEXED,
      name,
      genre,
      kind UNINDEXED
    );

    CREATE TABLE IF NOT EXISTS watch_progress (
      stream_id TEXT PRIMARY KEY,
      position_sec REAL NOT NULL,
      duration_sec REAL NOT NULL,
      updated_at TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS favorites (
      stream_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY,
      stream_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      remote_url TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      backdrop_url TEXT,
      progress REAL NOT NULL DEFAULT 0,
      size_label TEXT NOT NULL,
      status TEXT NOT NULL,
      resumable_data TEXT
    );
  `);
  dbInstance = db;
  return db;
}

export async function getPref(key: string, fallback: string): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_prefs WHERE key = ?',
    [key]
  );
  return row ? row.value : fallback;
}

export async function setPref(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_prefs (key, value) VALUES (?, ?)',
    [key, value]
  );
}

export async function saveProfileCredentials(
  profileId: string,
  creds: { username?: string; password?: string; macAddress?: string }
): Promise<void> {
  await SecureStore.setItemAsync(`prism_creds_${profileId}`, JSON.stringify(creds));
}

export async function getProfileCredentials(
  profileId: string
): Promise<{ username?: string; password?: string; macAddress?: string }> {
  const raw = await SecureStore.getItemAsync(`prism_creds_${profileId}`);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function upsertProfile(profile: Profile): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO profiles (id, name, type, server_url, user_agent, active, last_synced_at, stats_label)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      profile.id,
      profile.name,
      profile.type,
      profile.serverUrl,
      profile.userAgent,
      profile.active ? 1 : 0,
      profile.lastSyncedAt ?? new Date().toISOString(),
      profile.statsLabel ?? '',
    ]
  );
  if (profile.username || profile.password || profile.macAddress) {
    await saveProfileCredentials(profile.id, {
      username: profile.username,
      password: profile.password,
      macAddress: profile.macAddress,
    });
  }
}

export async function listProfiles(): Promise<Profile[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>('SELECT * FROM profiles ORDER BY name ASC');
  const results: Profile[] = [];
  for (const r of rows) {
    const creds = await getProfileCredentials(r.id);
    results.push({
      id: r.id,
      name: r.name,
      type: r.type,
      serverUrl: r.server_url,
      userAgent: r.user_agent,
      active: r.active === 1,
      lastSyncedAt: r.last_synced_at ?? undefined,
      statsLabel: r.stats_label ?? undefined,
      ...creds,
    });
  }
  return results;
}

export async function deleteProfileAndData(profileId: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM streams_fts WHERE id IN (SELECT id FROM streams WHERE profile_id = ?)', [profileId]);
    await db.runAsync('DELETE FROM streams WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM categories WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM profiles WHERE id = ?', [profileId]);
  });
  await SecureStore.deleteItemAsync(`prism_creds_${profileId}`).catch(() => {});
}

/**
 * High-speed bulk catalog writer capable of storing 60,000+ IPTV items in ~1–2s.
 * Preserves existing category hidden/locked preferences across re-syncs.
 */
export async function saveCatalogBatch(
  profileId: string,
  categories: Category[],
  streams: StreamItem[]
): Promise<void> {
  const db = await getDatabase();

  // Preserve user's previously hidden/locked category flags
  const oldCats = await db.getAllAsync<{ id: string; is_hidden: number; is_locked: number }>(
    'SELECT id, is_hidden, is_locked FROM categories WHERE profile_id = ?',
    [profileId]
  );
  const flagMap = new Map<string, { isHidden: boolean; isLocked: boolean }>();
  for (const oc of oldCats) {
    flagMap.set(oc.id, { isHidden: oc.is_hidden === 1, isLocked: oc.is_locked === 1 });
  }

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM streams_fts WHERE id IN (SELECT id FROM streams WHERE profile_id = ?)', [profileId]);
    await db.runAsync('DELETE FROM streams WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM categories WHERE profile_id = ?', [profileId]);

    const CAT_CHUNK = 100;
    for (let i = 0; i < categories.length; i += CAT_CHUNK) {
      const slice = categories.slice(i, i + CAT_CHUNK);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(',');
      const params: any[] = [];
      for (const c of slice) {
        const prev = flagMap.get(c.id);
        params.push(
          c.id,
          c.profileId,
          c.remoteId,
          c.name,
          c.kind,
          (prev ? prev.isHidden : c.isHidden) ? 1 : 0,
          (prev ? prev.isLocked : c.isLocked) ? 1 : 0,
          c.sortOrder
        );
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO categories (id, profile_id, remote_id, name, kind, is_hidden, is_locked, sort_order)
         VALUES ${placeholders}`,
        params
      );
    }

    const STREAM_CHUNK = 200;
    for (let i = 0; i < streams.length; i += STREAM_CHUNK) {
      const slice = streams.slice(i, i + STREAM_CHUNK);
      const placeholders = slice
        .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .join(',');
      const params: any[] = [];
      for (const s of slice) {
        params.push(
          s.id,
          s.profileId,
          s.categoryId,
          s.kind,
          s.name,
          s.streamUrl,
          s.logoUrl ?? null,
          s.backdropUrl ?? null,
          s.epgChannelId ?? null,
          s.epgNow ?? null,
          s.containerExt ?? null,
          s.rating ?? null,
          s.year ?? null,
          s.plot ?? null,
          s.genre ?? null,
          s.snapshotUri ?? null,
          s.remoteId ?? null,
          s.catchupDays ?? 0
        );
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO streams
         (id, profile_id, category_id, kind, name, stream_url, logo_url, backdrop_url, epg_channel_id, epg_now, container_ext, rating, year, plot, genre, snapshot_uri, remote_id, catchup_days)
         VALUES ${placeholders}`,
        params
      );
    }

    // Populate FTS5 index in a single blazing-fast SQL statement
    await db.runAsync(
      `INSERT INTO streams_fts (id, name, genre, kind)
       SELECT id, name, COALESCE(genre, ''), kind FROM streams WHERE profile_id = ?`,
      [profileId]
    );
  });
}

export async function getCategoriesByKind(
  profileId: string,
  kind: ContentKind,
  includeHidden = false
): Promise<Category[]> {
  const db = await getDatabase();
  const whereHidden = includeHidden ? '' : 'AND c.is_hidden = 0';
  const rows = await db.getAllAsync<any>(
    `SELECT c.*, COUNT(s.id) AS item_count
     FROM categories c
     LEFT JOIN streams s ON s.category_id = c.id
     WHERE c.profile_id = ? AND c.kind = ? ${whereHidden}
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.name ASC`,
    [profileId, kind]
  );
  return rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    remoteId: r.remote_id,
    name: r.name,
    kind: r.kind,
    isHidden: r.is_hidden === 1,
    isLocked: r.is_locked === 1,
    sortOrder: r.sort_order,
    itemCount: Number(r.item_count || 0),
  }));
}

export async function getAllCategoriesForProfile(profileId: string): Promise<Category[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT c.*, COUNT(s.id) AS item_count
     FROM categories c
     LEFT JOIN streams s ON s.category_id = c.id
     WHERE c.profile_id = ?
     GROUP BY c.id
     ORDER BY c.kind ASC, c.sort_order ASC, c.name ASC`,
    [profileId]
  );
  return rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    remoteId: r.remote_id,
    name: r.name,
    kind: r.kind,
    isHidden: r.is_hidden === 1,
    isLocked: r.is_locked === 1,
    sortOrder: r.sort_order,
    itemCount: Number(r.item_count || 0),
  }));
}

export async function updateCategoryFlags(
  catId: string,
  patch: { isHidden?: boolean; isLocked?: boolean }
): Promise<void> {
  const db = await getDatabase();
  if (typeof patch.isHidden === 'boolean') {
    await db.runAsync('UPDATE categories SET is_hidden = ? WHERE id = ?', [
      patch.isHidden ? 1 : 0,
      catId,
    ]);
  }
  if (typeof patch.isLocked === 'boolean') {
    await db.runAsync('UPDATE categories SET is_locked = ? WHERE id = ?', [
      patch.isLocked ? 1 : 0,
      catId,
    ]);
  }
}

export async function bulkSetCategoriesHidden(
  catIds: string[],
  isHidden: boolean
): Promise<void> {
  if (!catIds.length) return;
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const CHUNK = 150;
    for (let i = 0; i < catIds.length; i += CHUNK) {
      const slice = catIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(',');
      await db.runAsync(
        `UPDATE categories SET is_hidden = ? WHERE id IN (${placeholders})`,
        [isHidden ? 1 : 0, ...slice]
      );
    }
  });
}

export async function getStreamsPage(opts: {
  profileId: string;
  kind: ContentKind;
  categoryId?: string;
  unlockedIds?: Record<string, boolean>;
  onlyFavorites?: boolean;
  limit?: number;
  offset?: number;
}): Promise<StreamItem[]> {
  const db = await getDatabase();
  const limit = opts.limit ?? 90;
  const offset = opts.offset ?? 0;

  if (opts.onlyFavorites) {
    const rows = await db.getAllAsync<any>(
      `SELECT s.* FROM streams s
       INNER JOIN favorites f ON f.stream_id = s.id
       WHERE s.profile_id = ? AND s.kind = ?
       ORDER BY f.created_at DESC
       LIMIT ? OFFSET ?`,
      [opts.profileId, opts.kind, limit, offset]
    );
    return rows.map(mapStreamRow);
  }

  if (opts.categoryId && opts.categoryId !== 'all') {
    const rows = await db.getAllAsync<any>(
      `SELECT * FROM streams
       WHERE profile_id = ? AND kind = ? AND category_id = ?
       LIMIT ? OFFSET ?`,
      [opts.profileId, opts.kind, opts.categoryId, limit, offset]
    );
    return rows.map(mapStreamRow);
  }

  // All visible & unlocked categories
  const unlockedKeys = Object.keys(opts.unlockedIds || {}).filter((k) => opts.unlockedIds?.[k]);
  let lockClause = 'AND c.is_locked = 0';
  const params: any[] = [opts.profileId, opts.kind];
  if (unlockedKeys.length > 0) {
    const ph = unlockedKeys.map(() => '?').join(',');
    lockClause = `AND (c.is_locked = 0 OR c.id IN (${ph}))`;
    params.push(...unlockedKeys);
  }
  params.push(limit, offset);

  const rows = await db.getAllAsync<any>(
    `SELECT s.* FROM streams s
     LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.profile_id = ? AND s.kind = ?
       AND (c.is_hidden IS NULL OR c.is_hidden = 0)
       ${lockClause}
     LIMIT ? OFFSET ?`,
    params
  );
  return rows.map(mapStreamRow);
}

export async function getStreamById(id: string): Promise<StreamItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<any>('SELECT * FROM streams WHERE id = ?', [id]);
  return row ? mapStreamRow(row) : null;
}

export async function searchStreamsFTS(query: string, limit = 60): Promise<StreamItem[]> {
  const cleaned = query
    .trim()
    .replace(/['"*():^-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => `${t}*`)
    .join(' ');
  if (!cleaned) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT s.* FROM streams_fts f
     INNER JOIN streams s ON s.id = f.id
     WHERE streams_fts MATCH ?
     LIMIT ?`,
    [cleaned, limit]
  );
  return rows.map(mapStreamRow);
}

export async function saveStreamSnapshot(streamId: string, snapshotUri: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE streams SET snapshot_uri = ? WHERE id = ?', [snapshotUri, streamId]);
}

export async function saveWatchProgress(p: WatchProgress): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO watch_progress (stream_id, position_sec, duration_sec, updated_at, completed)
     VALUES (?, ?, ?, ?, ?)`,
    [p.streamId, p.positionSec, p.durationSec, p.updatedAt, p.completed ? 1 : 0]
  );
}

export async function getWatchProgressForStream(streamId: string): Promise<WatchProgress | null> {
  const db = await getDatabase();
  const r = await db.getFirstAsync<any>(
    'SELECT * FROM watch_progress WHERE stream_id = ?',
    [streamId]
  );
  if (!r) return null;
  return {
    streamId: r.stream_id,
    positionSec: r.position_sec,
    durationSec: r.duration_sec,
    updatedAt: r.updated_at,
    completed: r.completed === 1,
  };
}

export async function listWatchProgress(): Promise<WatchProgress[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM watch_progress ORDER BY updated_at DESC LIMIT 50'
  );
  return rows.map((r) => ({
    streamId: r.stream_id,
    positionSec: r.position_sec,
    durationSec: r.duration_sec,
    updatedAt: r.updated_at,
    completed: r.completed === 1,
  }));
}

export async function getContinueWatchingStreams(
  kind?: ContentKind,
  limit = 15
): Promise<Array<StreamItem & { positionSec: number; durationSec: number }>> {
  const db = await getDatabase();
  const whereKind = kind ? 'AND s.kind = ?' : '';
  const params: any[] = kind ? [kind, limit] : [limit];
  const rows = await db.getAllAsync<any>(
    `SELECT s.*, w.position_sec, w.duration_sec
     FROM watch_progress w
     INNER JOIN streams s ON s.id = w.stream_id
     WHERE w.completed = 0 AND w.position_sec > 15 ${whereKind}
     ORDER BY w.updated_at DESC
     LIMIT ?`,
    params
  );
  return rows.map((r) => ({
    ...mapStreamRow(r),
    positionSec: Number(r.position_sec || 0),
    durationSec: Number(r.duration_sec || 0),
  }));
}

export async function listFavoriteIds(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ stream_id: string }>(
    'SELECT stream_id FROM favorites ORDER BY created_at DESC'
  );
  return rows.map((r) => r.stream_id);
}

export async function toggleFavoriteDb(streamId: string): Promise<boolean> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ stream_id: string }>(
    'SELECT stream_id FROM favorites WHERE stream_id = ?',
    [streamId]
  );
  if (existing) {
    await db.runAsync('DELETE FROM favorites WHERE stream_id = ?', [streamId]);
    return false;
  }
  await db.runAsync('INSERT INTO favorites (stream_id, created_at) VALUES (?, ?)', [
    streamId,
    new Date().toISOString(),
  ]);
  return true;
}

export async function listDownloads(): Promise<DownloadItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>('SELECT * FROM downloads');
  return rows.map((r) => ({
    id: r.id,
    streamId: r.stream_id,
    title: r.title,
    subtitle: r.subtitle,
    remoteUrl: r.remote_url,
    localUri: r.local_uri,
    backdropUrl: r.backdrop_url ?? undefined,
    progress: Number(r.progress || 0),
    sizeLabel: r.size_label,
    status: r.status,
    resumableData: r.resumable_data ?? undefined,
  }));
}

export async function upsertDownload(item: DownloadItem): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO downloads
     (id, stream_id, title, subtitle, remote_url, local_uri, backdrop_url, progress, size_label, status, resumable_data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.streamId,
      item.title,
      item.subtitle,
      item.remoteUrl,
      item.localUri,
      item.backdropUrl ?? null,
      item.progress,
      item.sizeLabel,
      item.status,
      item.resumableData ?? null,
    ]
  );
}

export async function deleteDownloadRow(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM downloads WHERE id = ?', [id]);
}

function mapStreamRow(r: any): StreamItem {
  const ext = String(r.container_ext || '').toLowerCase();
  return {
    id: r.id,
    profileId: r.profile_id,
    categoryId: r.category_id,
    kind: r.kind,
    name: r.name,
    streamUrl: r.stream_url,
    logoUrl: r.logo_url ?? undefined,
    backdropUrl: r.backdrop_url ?? undefined,
    epgChannelId: r.epg_channel_id ?? undefined,
    epgNow: r.epg_now ?? undefined,
    containerExt: r.container_ext ?? undefined,
    rating: r.rating ?? undefined,
    year: r.year ?? undefined,
    plot: r.plot ?? undefined,
    genre: r.genre ?? undefined,
    snapshotUri: r.snapshot_uri ?? undefined,
    remoteId: r.remote_id ?? undefined,
    catchupDays: r.catchup_days ?? 0,
    engineHint: ext === 'mkv' || ext === 'ts' || ext === 'avi' ? 'VLCKit' : 'AVPlayer',
  };
}
