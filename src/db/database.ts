import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { Category, DownloadItem, Profile, StreamItem, WatchProgress } from '@/types/iptv';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync('prismtv.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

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

    CREATE INDEX IF NOT EXISTS idx_streams_cat ON streams(category_id, kind);
    CREATE INDEX IF NOT EXISTS idx_streams_profile ON streams(profile_id, kind);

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
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    serverUrl: r.server_url,
    userAgent: r.user_agent,
    active: r.active === 1,
    lastSyncedAt: r.last_synced_at ?? undefined,
    statsLabel: r.stats_label ?? undefined,
  }));
}

export async function saveCatalogBatch(
  profileId: string,
  categories: Category[],
  streams: StreamItem[]
): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM streams WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM categories WHERE profile_id = ?', [profileId]);
    await db.runAsync('DELETE FROM streams_fts');

    for (const c of categories) {
      await db.runAsync(
        `INSERT OR REPLACE INTO categories (id, profile_id, remote_id, name, kind, is_hidden, is_locked, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          c.profileId,
          c.remoteId,
          c.name,
          c.kind,
          c.isHidden ? 1 : 0,
          c.isLocked ? 1 : 0,
          c.sortOrder,
        ]
      );
    }

    for (const s of streams) {
      await db.runAsync(
        `INSERT OR REPLACE INTO streams
         (id, profile_id, category_id, kind, name, stream_url, logo_url, backdrop_url, epg_channel_id, epg_now, container_ext, rating, year, plot, genre, snapshot_uri, remote_id, catchup_days)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          s.catchupDays ?? 0,
        ]
      );
      await db.runAsync(
        'INSERT INTO streams_fts (id, name, genre, kind) VALUES (?, ?, ?, ?)',
        [s.id, s.name, s.genre ?? '', s.kind]
      );
    }
  });
}

export async function searchStreamsFTS(query: string, limit = 40): Promise<StreamItem[]> {
  const cleaned = query.trim().replace(/['"*]/g, '');
  if (!cleaned) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    `SELECT s.* FROM streams_fts f
     INNER JOIN streams s ON s.id = f.id
     WHERE streams_fts MATCH ?
     LIMIT ?`,
    [`${cleaned}*`, limit]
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
  };
}
