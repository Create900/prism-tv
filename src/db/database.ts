import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import {
  Category,
  ContentKind,
  DownloadItem,
  LiveStreamFormat,
  PrismBackupPayload,
  Profile,
  ProviderType,
  StreamItem,
  TmdbCastMember,
  TmdbEnrichment,
  WatchProgress,
} from '@/types/iptv';
import {
  detectChannelQuality,
  extractChannelRootTokens,
  normalizeChannelRootName,
} from '@/utils/channelQuality';

const SCHEMA_VERSION = 4;

interface ProfileRow {
  id: string;
  name: string;
  type: ProviderType;
  server_url: string;
  user_agent: string;
  active: number;
  last_synced_at: string | null;
  stats_label: string | null;
}

interface CategoryRow {
  id: string;
  profile_id: string;
  remote_id: string;
  name: string;
  kind: ContentKind;
  is_hidden: number;
  is_locked: number;
  sort_order: number;
  item_count?: number;
}

interface StreamRow {
  id: string;
  profile_id: string;
  category_id: string;
  kind: ContentKind;
  name: string;
  stream_url: string;
  logo_url: string | null;
  backdrop_url: string | null;
  epg_channel_id: string | null;
  epg_now: string | null;
  container_ext: string | null;
  rating: string | null;
  year: string | null;
  plot: string | null;
  genre: string | null;
  duration_label: string | null;
  snapshot_uri: string | null;
  remote_id: string | null;
  catchup_days: number | null;
  http_headers: string | null;
}

interface ContinueWatchingRow extends StreamRow {
  position_sec: number;
  duration_sec: number;
}

interface WatchProgressRow {
  stream_id: string;
  position_sec: number;
  duration_sec: number;
  updated_at: string;
  completed: number;
}

interface DownloadRow {
  id: string;
  stream_id: string;
  title: string;
  subtitle: string;
  remote_url: string;
  local_uri: string;
  backdrop_url: string | null;
  progress: number;
  size_label: string;
  status: DownloadItem['status'];
  resumable_data: string | null;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let txQueue: Promise<void> = Promise.resolve();

async function runSerializedTransaction(
  db: SQLite.SQLiteDatabase,
  fn: () => Promise<void>
): Promise<void> {
  const next = txQueue.then(() => db.withTransactionAsync(fn));
  txQueue = next.catch(() => {});
  return next;
}

export function normalizeTurkishForFts(text: string): string {
  return text.replace(/[\u0130\u0131I]/g, 'i').toLowerCase();
}

function buildLockClause(unlockedIds?: Record<string, boolean>): {
  clause: string;
  params: SQLite.SQLiteBindValue[];
} {
  const unlockedKeys = Object.keys(unlockedIds || {}).filter((k) => unlockedIds?.[k]);
  if (unlockedKeys.length === 0) {
    return { clause: 'AND (c.is_locked IS NULL OR c.is_locked = 0)', params: [] };
  }
  const ph = unlockedKeys.map(() => '?').join(',');
  return {
    clause: `AND (c.is_locked IS NULL OR c.is_locked = 0 OR c.id IN (${ph}))`,
    params: unlockedKeys,
  };
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (dbPromise) return dbPromise;

  dbPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('prismtv.db');
    await db.execAsync(`
      PRAGMA busy_timeout = 5000;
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
        duration_label TEXT,
        snapshot_uri TEXT,
        remote_id TEXT,
        catchup_days INTEGER DEFAULT 0,
        http_headers TEXT,
        is_dead INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_streams_cat ON streams(profile_id, kind, category_id);
      CREATE INDEX IF NOT EXISTS idx_streams_kind ON streams(profile_id, kind);
      CREATE INDEX IF NOT EXISTS idx_streams_category_id ON streams(category_id);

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

      CREATE TABLE IF NOT EXISTS tmdb_cache (
        stream_id TEXT PRIMARY KEY,
        tmdb_id INTEGER,
        media_type TEXT NOT NULL,
        title TEXT,
        overview TEXT,
        poster_url TEXT,
        backdrop_url TEXT,
        vote_average TEXT,
        release_year TEXT,
        trailer_key TEXT,
        trailer_url TEXT,
        cast_json TEXT,
        source TEXT NOT NULL DEFAULT 'fallback',
        updated_at TEXT NOT NULL
      );
    `);

    const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    const currentVersion = versionRow?.user_version ?? 0;

    if (currentVersion < 1) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(streams)');
      if (!cols.some((col) => col.name === 'duration_label')) {
        await db.execAsync('ALTER TABLE streams ADD COLUMN duration_label TEXT;');
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_streams_category_id ON streams(category_id);');
    }

    if (currentVersion < 2) {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM streams_fts');
        await db.runAsync(
          `INSERT INTO streams_fts (id, name, genre, kind)
           SELECT
             id,
             REPLACE(REPLACE(REPLACE(COALESCE(name, ''), 'İ', 'i'), 'ı', 'i'), 'I', 'i'),
             REPLACE(REPLACE(REPLACE(COALESCE(genre, ''), 'İ', 'i'), 'ı', 'i'), 'I', 'i'),
             kind
           FROM streams`
        );
      });
    }

    if (currentVersion < 3) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(streams)');
      if (!cols.some((col) => col.name === 'http_headers')) {
        await db.execAsync('ALTER TABLE streams ADD COLUMN http_headers TEXT;');
      }
    }

    if (currentVersion < 4) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(streams)');
      if (!cols.some((col) => col.name === 'is_dead')) {
        await db.execAsync('ALTER TABLE streams ADD COLUMN is_dead INTEGER NOT NULL DEFAULT 0;');
      }
    }

    if (currentVersion < SCHEMA_VERSION) {
      await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
    }

    dbInstance = db;
    return db;
  })().catch((err) => {
    dbPromise = null;
    throw err;
  });

  return dbPromise;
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
  const rows = await db.getAllAsync<ProfileRow>('SELECT * FROM profiles ORDER BY name ASC');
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

function resolveLocalFileUriForCleanup(uri: string, folderMarker: string): string {
  if (!uri || !FileSystem.documentDirectory) return uri;
  const idx = uri.indexOf(folderMarker);
  if (idx >= 0) {
    return `${FileSystem.documentDirectory}${uri.slice(idx)}`;
  }
  return uri;
}

export async function deleteProfileAndData(profileId: string): Promise<void> {
  const db = await getDatabase();
  const epRootExpr =
    "(CASE WHEN instr(stream_id, '_ep_') > 0 THEN substr(stream_id, 1, instr(stream_id, '_ep_') - 1) ELSE stream_id END)";
  const dlRows = await db.getAllAsync<{ local_uri: string }>(
    `SELECT local_uri FROM downloads WHERE ${epRootExpr} IN (SELECT id FROM streams WHERE profile_id = ?)`,
    [profileId]
  );
  const profileRow = await db.getFirstAsync<{ server_url: string }>(
    'SELECT server_url FROM profiles WHERE id = ?',
    [profileId]
  );

  await runSerializedTransaction(db, async () => {
    await db.runAsync(
      `DELETE FROM favorites WHERE ${epRootExpr} IN (SELECT id FROM streams WHERE profile_id = ?)`,
      [profileId]
    );
    await db.runAsync(
      `DELETE FROM watch_progress WHERE ${epRootExpr} IN (SELECT id FROM streams WHERE profile_id = ?)`,
      [profileId]
    );
    await db.runAsync(
      `DELETE FROM downloads WHERE ${epRootExpr} IN (SELECT id FROM streams WHERE profile_id = ?)`,
      [profileId]
    );
    await db.runAsync(
      'DELETE FROM tmdb_cache WHERE stream_id IN (SELECT id FROM streams WHERE profile_id = ?)',
      [profileId]
    );
    await db.runAsync('DELETE FROM streams_fts WHERE id IN (SELECT id FROM streams WHERE profile_id = ?)', [profileId]);
    await db.runAsync('DELETE FROM streams WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM categories WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM profiles WHERE id = ?', [profileId]);
  });

  await SecureStore.deleteItemAsync(`prism_creds_${profileId}`).catch(() => {});
  for (const row of dlRows) {
    if (row.local_uri) {
      const target = resolveLocalFileUriForCleanup(row.local_uri, 'prism_downloads/');
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    }
  }
  const srv = profileRow?.server_url || '';
  if (srv.startsWith('file://') && srv.includes('playlists/')) {
    const playlistTarget = resolveLocalFileUriForCleanup(srv, 'playlists/');
    await FileSystem.deleteAsync(playlistTarget, { idempotent: true }).catch(() => {});
  }
}

/**
 * High-speed bulk catalog writer capable of storing 60,000+ IPTV items in ~1–2s.
 * Preserves existing category hidden/locked preferences across re-syncs.
 */
export async function saveCatalogBatch(
  profileId: string,
  categories: Category[],
  streams: StreamItem[]
): Promise<{ addedCount: number }> {
  if (!Array.isArray(categories) || !Array.isArray(streams)) {
    throw new Error('Geçersiz katalog verisi alındı.');
  }

  const db = await getDatabase();

  // Preserve user's previously hidden/locked category flags
  const oldCats = await db.getAllAsync<{ id: string; is_hidden: number; is_locked: number }>(
    'SELECT id, is_hidden, is_locked FROM categories WHERE profile_id = ?',
    [profileId]
  );
  const existingRows = await db.getAllAsync<{
    id: string;
    snapshot_uri: string | null;
    is_dead: number | null;
  }>('SELECT id, snapshot_uri, is_dead FROM streams WHERE profile_id = ?', [profileId]);
  if (existingRows.length > 0 && streams.length === 0) {
    throw new Error('Sunucudan boş liste döndü; mevcut kütüphane silinmedi.');
  }
  const existingIdSet = new Set(existingRows.map((r) => r.id));
  const preservedMetaMap = new Map<string, { snapshotUri: string | null; isDead: number }>();
  for (const r of existingRows) {
    if (r.snapshot_uri || r.is_dead === 1) {
      preservedMetaMap.set(r.id, { snapshotUri: r.snapshot_uri, isDead: r.is_dead ?? 0 });
    }
  }
  let addedCount = 0;
  if (existingIdSet.size > 0) {
    for (const s of streams) {
      if (!existingIdSet.has(s.id)) addedCount++;
    }
  }
  const flagMap = new Map<string, { isHidden: boolean; isLocked: boolean }>();
  for (const oc of oldCats) {
    flagMap.set(oc.id, { isHidden: oc.is_hidden === 1, isLocked: oc.is_locked === 1 });
  }
  let pendingHidden: string[] = [];
  let pendingLocked: string[] = [];
  try {
    const pendingHiddenRaw = await getPref('pendingBackupHiddenCatIds', '[]');
    const pendingLockedRaw = await getPref('pendingBackupLockedCatIds', '[]');
    const parsedHidden = JSON.parse(pendingHiddenRaw);
    const parsedLocked = JSON.parse(pendingLockedRaw);
    pendingHidden = Array.isArray(parsedHidden) ? parsedHidden : [];
    pendingLocked = Array.isArray(parsedLocked) ? parsedLocked : [];
    for (const id of pendingHidden) {
      const cur = flagMap.get(id) ?? { isHidden: false, isLocked: false };
      flagMap.set(id, { ...cur, isHidden: true });
    }
    for (const id of pendingLocked) {
      const cur = flagMap.get(id) ?? { isHidden: false, isLocked: false };
      flagMap.set(id, { ...cur, isLocked: true });
    }
  } catch {
    // ignore malformed pending backup category flags
  }
  const syncedCatIds = new Set(categories.map((c) => c.id));
  const profileCatPrefix = `${profileId}_`;
  const remainingHidden = pendingHidden.filter(
    (id) => !syncedCatIds.has(id) && !id.startsWith(profileCatPrefix)
  );
  const remainingLocked = pendingLocked.filter(
    (id) => !syncedCatIds.has(id) && !id.startsWith(profileCatPrefix)
  );

  await runSerializedTransaction(db, async () => {
    await db.runAsync('DELETE FROM streams_fts WHERE id IN (SELECT id FROM streams WHERE profile_id = ?)', [profileId]);
    await db.runAsync('DELETE FROM streams WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM categories WHERE profile_id = ?', [profileId]);

    const CAT_CHUNK = 100;
    for (let i = 0; i < categories.length; i += CAT_CHUNK) {
      const slice = categories.slice(i, i + CAT_CHUNK);
      const placeholders = slice.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(',');
      const params: SQLite.SQLiteBindValue[] = [];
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
        .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .join(',');
      const params: SQLite.SQLiteBindValue[] = [];
      for (const s of slice) {
        const preserved = preservedMetaMap.get(s.id);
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
          s.durationLabel ?? null,
          s.snapshotUri ?? preserved?.snapshotUri ?? null,
          s.remoteId ?? null,
          s.catchupDays ?? 0,
          s.httpHeaders ? JSON.stringify(s.httpHeaders) : null,
          preserved?.isDead ?? 0
        );
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO streams
         (id, profile_id, category_id, kind, name, stream_url, logo_url, backdrop_url, epg_channel_id, epg_now, container_ext, rating, year, plot, genre, duration_label, snapshot_uri, remote_id, catchup_days, http_headers, is_dead)
         VALUES ${placeholders}`,
        params
      );
    }

    if (pendingHidden.length > 0) {
      if (remainingHidden.length > 0) {
        await db.runAsync('INSERT OR REPLACE INTO app_prefs (key, value) VALUES (?, ?)', [
          'pendingBackupHiddenCatIds',
          JSON.stringify(remainingHidden),
        ]);
      } else {
        await db.runAsync("DELETE FROM app_prefs WHERE key = 'pendingBackupHiddenCatIds'");
      }
    }
    if (pendingLocked.length > 0) {
      if (remainingLocked.length > 0) {
        await db.runAsync('INSERT OR REPLACE INTO app_prefs (key, value) VALUES (?, ?)', [
          'pendingBackupLockedCatIds',
          JSON.stringify(remainingLocked),
        ]);
      } else {
        await db.runAsync("DELETE FROM app_prefs WHERE key = 'pendingBackupLockedCatIds'");
      }
    }

    // Populate FTS5 index in a single blazing-fast SQL statement with Turkish İ/ı normalization
    await db.runAsync(
      `INSERT INTO streams_fts (id, name, genre, kind)
       SELECT
         id,
         REPLACE(REPLACE(REPLACE(COALESCE(name, ''), 'İ', 'i'), 'ı', 'i'), 'I', 'i'),
         REPLACE(REPLACE(REPLACE(COALESCE(genre, ''), 'İ', 'i'), 'ı', 'i'), 'I', 'i'),
         kind
       FROM streams WHERE profile_id = ?`,
      [profileId]
    );
  });

  return { addedCount };
}

export async function getCategoriesByKind(
  profileId: string,
  kind: ContentKind,
  includeHidden = false
): Promise<Category[]> {
  const db = await getDatabase();
  const whereHidden = includeHidden ? '' : 'AND c.is_hidden = 0';
  const rows = await db.getAllAsync<CategoryRow>(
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
  const rows = await db.getAllAsync<CategoryRow>(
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
  await runSerializedTransaction(db, async () => {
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

const SPOR_KEYWORDS = ['spor', 'sport', 'bein', 'tivibu', 'nba', 'f1', 'euro', 'exxen', 'tabii'];
const SINEMA_KEYWORDS = ['sinema', 'film', 'movie', 'cinema', 'dizi', 'fx', 'hbo', 'belgesel', 'tv1000'];

function buildKeywordFilterClause(keywordFilter?: 'spor' | 'sinema'): {
  clause: string;
  params: SQLite.SQLiteBindValue[];
} {
  if (!keywordFilter) return { clause: '', params: [] };
  const keywords = keywordFilter === 'spor' ? SPOR_KEYWORDS : SINEMA_KEYWORDS;
  const normCol = (col: string) =>
    `REPLACE(REPLACE(REPLACE(LOWER(COALESCE(${col}, '')), 'İ', 'i'), 'ı', 'i'), 'I', 'i')`;
  const parts: string[] = [];
  const params: SQLite.SQLiteBindValue[] = [];
  for (const kw of keywords) {
    const pattern = `%${kw}%`;
    parts.push(`${normCol('s.name')} LIKE ? OR ${normCol('c.name')} LIKE ? OR ${normCol('s.genre')} LIKE ?`);
    params.push(pattern, pattern, pattern);
  }
  return { clause: `AND (${parts.join(' OR ')})`, params };
}

export async function getStreamsPage(opts: {
  profileId: string;
  kind: ContentKind;
  categoryId?: string;
  unlockedIds?: Record<string, boolean>;
  onlyFavorites?: boolean;
  keywordFilter?: 'spor' | 'sinema';
  limit?: number;
  offset?: number;
}): Promise<StreamItem[]> {
  const db = await getDatabase();
  const limit = opts.limit ?? 90;
  const offset = opts.offset ?? 0;
  const lock = buildLockClause(opts.unlockedIds);
  const kw = buildKeywordFilterClause(opts.keywordFilter);

  if (opts.onlyFavorites) {
    const rows = await db.getAllAsync<StreamRow>(
      `SELECT s.* FROM streams s
       INNER JOIN favorites f ON f.stream_id = s.id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.profile_id = ? AND s.kind = ?
         AND (s.is_dead IS NULL OR s.is_dead = 0)
         AND (c.is_hidden IS NULL OR c.is_hidden = 0)
         ${lock.clause}
         ${kw.clause}
       ORDER BY f.created_at DESC, s.rowid ASC
       LIMIT ? OFFSET ?`,
      [opts.profileId, opts.kind, ...lock.params, ...kw.params, limit, offset]
    );
    return rows.map(mapStreamRow);
  }

  if (opts.categoryId && opts.categoryId !== 'all') {
    const rows = await db.getAllAsync<StreamRow>(
      `SELECT s.* FROM streams s
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.profile_id = ? AND s.kind = ? AND s.category_id = ?
         AND (s.is_dead IS NULL OR s.is_dead = 0)
         AND (c.is_hidden IS NULL OR c.is_hidden = 0)
         ${lock.clause}
         ${kw.clause}
       ORDER BY s.rowid ASC
       LIMIT ? OFFSET ?`,
      [opts.profileId, opts.kind, opts.categoryId, ...lock.params, ...kw.params, limit, offset]
    );
    return rows.map(mapStreamRow);
  }

  // All visible & unlocked categories
  const rows = await db.getAllAsync<StreamRow>(
    `SELECT s.* FROM streams s
     LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.profile_id = ? AND s.kind = ?
       AND (s.is_dead IS NULL OR s.is_dead = 0)
       AND (c.is_hidden IS NULL OR c.is_hidden = 0)
       ${lock.clause}
       ${kw.clause}
     ORDER BY s.rowid ASC
     LIMIT ? OFFSET ?`,
    [opts.profileId, opts.kind, ...lock.params, ...kw.params, limit, offset]
  );
  return rows.map(mapStreamRow);
}

export async function getStreamById(id: string): Promise<StreamItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<StreamRow>('SELECT * FROM streams WHERE id = ?', [id]);
  return row ? mapStreamRow(row) : null;
}

export async function searchStreamsFTS(
  query: string,
  opts: {
    profileId: string;
    unlockedIds?: Record<string, boolean>;
    limit?: number;
  }
): Promise<StreamItem[]> {
  if (!opts.profileId) return [];
  const normalized = normalizeTurkishForFts(query.trim());
  const tokens = normalized.match(/[\p{L}\p{N}]+/gu);
  if (!tokens || tokens.length === 0) return [];

  const ftsQuery = tokens.map((t) => `"${t}"*`).join(' ');
  const limit = opts.limit ?? 60;
  const lock = buildLockClause(opts.unlockedIds);

  const db = await getDatabase();
  try {
    const rows = await db.getAllAsync<StreamRow>(
      `SELECT s.* FROM streams_fts f
       INNER JOIN streams s ON s.id = f.id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE streams_fts MATCH ?
         AND s.profile_id = ?
         AND (s.is_dead IS NULL OR s.is_dead = 0)
         AND (c.is_hidden IS NULL OR c.is_hidden = 0)
         ${lock.clause}
       ORDER BY s.rowid ASC
       LIMIT ?`,
      [ftsQuery, opts.profileId, ...lock.params, limit]
    );
    return rows.map(mapStreamRow);
  } catch {
    return [];
  }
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
  const r = await db.getFirstAsync<WatchProgressRow>(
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

export async function getWatchProgressForSeries(
  seriesId: string
): Promise<Record<string, WatchProgress>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<WatchProgressRow>(
    'SELECT * FROM watch_progress WHERE stream_id LIKE ? ORDER BY updated_at DESC',
    [`${seriesId}_ep_%`]
  );
  const out: Record<string, WatchProgress> = {};
  for (const r of rows) {
    out[r.stream_id] = {
      streamId: r.stream_id,
      positionSec: r.position_sec,
      durationSec: r.duration_sec,
      updatedAt: r.updated_at,
      completed: r.completed === 1,
    };
  }
  return out;
}

export async function listWatchProgress(limit?: number): Promise<WatchProgress[]> {
  const db = await getDatabase();
  const rows =
    typeof limit === 'number' && limit > 0
      ? await db.getAllAsync<WatchProgressRow>(
          'SELECT * FROM watch_progress ORDER BY updated_at DESC LIMIT ?',
          [limit]
        )
      : await db.getAllAsync<WatchProgressRow>(
          'SELECT * FROM watch_progress ORDER BY updated_at DESC'
        );
  return rows.map((r) => ({
    streamId: r.stream_id,
    positionSec: r.position_sec,
    durationSec: r.duration_sec,
    updatedAt: r.updated_at,
    completed: r.completed === 1,
  }));
}

export async function listCategoryFlagsForBackup(): Promise<{
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
}> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; is_hidden: number; is_locked: number }>(
    'SELECT id, is_hidden, is_locked FROM categories WHERE is_hidden = 1 OR is_locked = 1'
  );
  const hiddenCategoryIds: string[] = [];
  const lockedCategoryIds: string[] = [];
  for (const r of rows) {
    if (r.is_hidden === 1) hiddenCategoryIds.push(r.id);
    if (r.is_locked === 1) lockedCategoryIds.push(r.id);
  }
  return { hiddenCategoryIds, lockedCategoryIds };
}

export async function restoreBackupCollections(data: {
  favorites: string[];
  watchProgress: WatchProgress[];
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
  activeProfileId?: string;
  preferences: PrismBackupPayload['preferences'];
}): Promise<void> {
  const db = await getDatabase();
  const nowIso = new Date().toISOString();

  await runSerializedTransaction(db, async () => {
    await db.runAsync('DELETE FROM favorites');
    for (const streamId of data.favorites) {
      if (typeof streamId === 'string' && streamId.trim()) {
        await db.runAsync(
          'INSERT OR IGNORE INTO favorites (stream_id, created_at) VALUES (?, ?)',
          [streamId, nowIso]
        );
      }
    }

    for (const wp of data.watchProgress) {
      if (!wp || typeof wp.streamId !== 'string') continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO watch_progress (stream_id, position_sec, duration_sec, updated_at, completed)
         VALUES (?, ?, ?, ?, ?)`,
        [
          wp.streamId,
          Number(wp.positionSec || 0),
          Number(wp.durationSec || 0),
          wp.updatedAt || nowIso,
          wp.completed ? 1 : 0,
        ]
      );
    }

    await db.runAsync('UPDATE categories SET is_hidden = 0, is_locked = 0');
    const CHUNK = 200;
    for (let i = 0; i < data.hiddenCategoryIds.length; i += CHUNK) {
      const slice = data.hiddenCategoryIds.slice(i, i + CHUNK);
      const ph = slice.map(() => '?').join(',');
      await db.runAsync(`UPDATE categories SET is_hidden = 1 WHERE id IN (${ph})`, slice);
    }
    for (let i = 0; i < data.lockedCategoryIds.length; i += CHUNK) {
      const slice = data.lockedCategoryIds.slice(i, i + CHUNK);
      const ph = slice.map(() => '?').join(',');
      await db.runAsync(`UPDATE categories SET is_locked = 1 WHERE id IN (${ph})`, slice);
    }

    const prefPairs: Array<[string, string]> = [
      ['pendingBackupHiddenCatIds', JSON.stringify(data.hiddenCategoryIds)],
      ['pendingBackupLockedCatIds', JSON.stringify(data.lockedCategoryIds)],
      ['userAgent', data.preferences.userAgent || 'VLC/3.0.20 LibVLC'],
      ['yadif2xEnabled', data.preferences.yadif2xEnabled ? '1' : '0'],
      ['smoothMotionMode', data.preferences.smoothMotionMode || 'smooth60'],
      ['uiAnimationMode', data.preferences.uiAnimationMode || 'subtle'],
      ['liveFormat', data.preferences.liveFormat || 'ts'],
      ['openSubtitlesApiKey', data.preferences.openSubtitlesApiKey || ''],
      ['tmdbApiKey', data.preferences.tmdbApiKey || ''],
      ['autoDeleteWatchedDownloads', data.preferences.autoDeleteWatchedDownloads ? '1' : '0'],
    ];
    if (
      typeof data.preferences.networkCachingMs === 'number' &&
      Number.isFinite(data.preferences.networkCachingMs)
    ) {
      prefPairs.push(['networkCachingMs', String(data.preferences.networkCachingMs)]);
    }
    if (data.preferences.aspectRatioMode) {
      prefPairs.push(['aspectRatioMode', data.preferences.aspectRatioMode]);
    }
    if (data.activeProfileId) {
      prefPairs.push(['activeProfileId', data.activeProfileId]);
    }
    for (const [k, v] of prefPairs) {
      await db.runAsync('INSERT OR REPLACE INTO app_prefs (key, value) VALUES (?, ?)', [k, v]);
    }
  });
}

export async function getContinueWatchingStreams(opts: {
  profileId: string;
  kind?: ContentKind;
  unlockedIds?: Record<string, boolean>;
  limit?: number;
}): Promise<Array<StreamItem & { positionSec: number; durationSec: number }>> {
  if (!opts.profileId) return [];
  const db = await getDatabase();
  const lock = buildLockClause(opts.unlockedIds);
  const whereKind = opts.kind ? 'AND s.kind = ?' : '';
  const limit = opts.limit ?? 15;
  const params: SQLite.SQLiteBindValue[] = [
    opts.profileId,
    ...(opts.kind ? [opts.kind] : []),
    ...lock.params,
    limit,
  ];
  const rows = await db.getAllAsync<ContinueWatchingRow>(
    `SELECT s.*, w.position_sec, w.duration_sec, MAX(w.updated_at) AS latest_updated_at
     FROM watch_progress w
     INNER JOIN streams s ON s.id = (
       CASE WHEN instr(w.stream_id, '_ep_') > 0
            THEN substr(w.stream_id, 1, instr(w.stream_id, '_ep_') - 1)
            ELSE w.stream_id
       END
     )
     LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.profile_id = ?
       AND w.completed = 0
       AND w.position_sec > 15
       AND (s.is_dead IS NULL OR s.is_dead = 0)
       AND (c.is_hidden IS NULL OR c.is_hidden = 0)
       ${whereKind}
       ${lock.clause}
     GROUP BY s.id
     ORDER BY latest_updated_at DESC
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
  const rows = await db.getAllAsync<DownloadRow>('SELECT * FROM downloads');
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

export async function recoverInterruptedDownloads(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE downloads SET status = 'paused', size_label = 'Duraklatıldı' WHERE status = 'downloading'"
  );
}

export async function deleteDownloadRow(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM downloads WHERE id = ?', [id]);
}

export async function updateXtreamLiveFormat(liveFormat: LiveStreamFormat): Promise<void> {
  const db = await getDatabase();
  const fromExt = liveFormat === 'ts' ? '.m3u8' : '.ts';
  const toExt = `.${liveFormat}`;
  await db.runAsync(
    `UPDATE streams
     SET stream_url = SUBSTR(stream_url, 1, LENGTH(stream_url) - ?) || ?,
         container_ext = ?
     WHERE kind = 'live'
       AND profile_id IN (SELECT id FROM profiles WHERE type = 'xtream')
       AND stream_url LIKE ?`,
    [fromExt.length, toExt, liveFormat, `%${fromExt}`]
  );
}

/**
 * Finds alternative quality streams (4K, FHD, HD, HEVC, etc.) for a live channel
 * by normalizing its root name and matching via FTS5 within the same profile.
 */
export async function findAlternativeQualityStreams(
  stream: StreamItem,
  unlockedIds?: Record<string, boolean>
): Promise<StreamItem[]> {
  if (stream.kind !== 'live' || !stream.profileId || stream.profileId === 'offline') {
    return [];
  }
  const targetRoot = normalizeChannelRootName(stream.name);
  const tokens = extractChannelRootTokens(stream.name);
  if (!targetRoot || tokens.length === 0) return [];

  const ftsQuery = tokens.map((t) => `"${t}"*`).join(' ');
  const lock = buildLockClause(unlockedIds);
  const db = await getDatabase();
  try {
    const rows = await db.getAllAsync<StreamRow>(
      `SELECT s.* FROM streams_fts f
       INNER JOIN streams s ON s.id = f.id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE streams_fts MATCH ?
         AND s.profile_id = ?
         AND s.kind = 'live'
         AND (s.is_dead IS NULL OR s.is_dead = 0)
         AND (c.is_hidden IS NULL OR c.is_hidden = 0)
         ${lock.clause}
       LIMIT 60`,
      [ftsQuery, stream.profileId, ...lock.params]
    );
    const matched = rows
      .map(mapStreamRow)
      .filter((item) => normalizeChannelRootName(item.name) === targetRoot);

    if (matched.length < 2) return [];

    return matched.sort((a, b) => {
      const rankDiff = detectChannelQuality(b.name).rank - detectChannelQuality(a.name).rank;
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name, 'tr');
    });
  } catch {
    return [];
  }
}

function mapStreamRow(r: StreamRow): StreamItem {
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
    durationLabel: r.duration_label ?? undefined,
    snapshotUri: r.snapshot_uri ?? undefined,
    remoteId: r.remote_id ?? undefined,
    catchupDays: r.catchup_days ?? 0,
    httpHeaders: parseHttpHeaders(r.http_headers),
  };
}

function parseHttpHeaders(raw: string | null): Record<string, string> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : undefined;
  } catch {
    return undefined;
  }
}

export async function getCachedTmdbMeta(streamId: string): Promise<TmdbEnrichment | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    stream_id: string;
    tmdb_id: number | null;
    media_type: 'movie' | 'tv';
    title: string | null;
    overview: string | null;
    poster_url: string | null;
    backdrop_url: string | null;
    vote_average: string | null;
    release_year: string | null;
    trailer_key: string | null;
    trailer_url: string | null;
    cast_json: string | null;
    source: 'tmdb' | 'fallback';
    updated_at: string;
  }>('SELECT * FROM tmdb_cache WHERE stream_id = ?', [streamId]);
  if (!row) return null;
  let cast: TmdbCastMember[] = [];
  if (row.cast_json) {
    try {
      const parsed = JSON.parse(row.cast_json);
      if (Array.isArray(parsed)) cast = parsed;
    } catch {
      cast = [];
    }
  }
  return {
    streamId: row.stream_id,
    tmdbId: row.tmdb_id ?? undefined,
    mediaType: row.media_type,
    title: row.title ?? undefined,
    overview: row.overview ?? undefined,
    posterUrl: row.poster_url ?? undefined,
    backdropUrl: row.backdrop_url ?? undefined,
    voteAverage: row.vote_average ?? undefined,
    releaseYear: row.release_year ?? undefined,
    trailerKey: row.trailer_key ?? undefined,
    trailerUrl: row.trailer_url ?? undefined,
    cast,
    source: row.source === 'tmdb' ? 'tmdb' : 'fallback',
    updatedAt: row.updated_at,
  };
}

export async function saveCachedTmdbMeta(meta: TmdbEnrichment): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO tmdb_cache
     (stream_id, tmdb_id, media_type, title, overview, poster_url, backdrop_url, vote_average, release_year, trailer_key, trailer_url, cast_json, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      meta.streamId,
      meta.tmdbId ?? null,
      meta.mediaType,
      meta.title ?? null,
      meta.overview ?? null,
      meta.posterUrl ?? null,
      meta.backdropUrl ?? null,
      meta.voteAverage ?? null,
      meta.releaseYear ?? null,
      meta.trailerKey ?? null,
      meta.trailerUrl ?? null,
      JSON.stringify(meta.cast ?? []),
      meta.source,
      meta.updatedAt,
    ]
  );
}

export async function getLiveStreamsForHealthCheck(
  profileId: string,
  categoryId?: string,
  limit = 80
): Promise<StreamItem[]> {
  const db = await getDatabase();
  if (categoryId && categoryId !== 'all') {
    const rows = await db.getAllAsync<StreamRow>(
      `SELECT * FROM streams
       WHERE profile_id = ? AND kind = 'live' AND category_id = ?
         AND (is_dead IS NULL OR is_dead = 0)
       ORDER BY rowid ASC LIMIT ?`,
      [profileId, categoryId, limit]
    );
    return rows.map(mapStreamRow);
  }
  const rows = await db.getAllAsync<StreamRow>(
    `SELECT * FROM streams
     WHERE profile_id = ? AND kind = 'live'
       AND (is_dead IS NULL OR is_dead = 0)
     ORDER BY rowid ASC LIMIT ?`,
    [profileId, limit]
  );
  return rows.map(mapStreamRow);
}

export async function markStreamsDead(streamIds: string[], isDead: boolean): Promise<void> {
  if (!streamIds.length) return;
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    const CHUNK = 150;
    for (let i = 0; i < streamIds.length; i += CHUNK) {
      const slice = streamIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(',');
      await db.runAsync(
        `UPDATE streams SET is_dead = ? WHERE id IN (${placeholders})`,
        [isDead ? 1 : 0, ...slice]
      );
    }
  });
}

export async function unhideAllDeadStreams(profileId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE streams SET is_dead = 0 WHERE profile_id = ? AND is_dead = 1',
    [profileId]
  );
}

export async function countDeadStreams(profileId: string): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM streams WHERE profile_id = ? AND is_dead = 1',
    [profileId]
  );
  return Number(row?.cnt ?? 0);
}
