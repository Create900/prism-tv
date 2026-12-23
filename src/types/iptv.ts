export type ProviderType = 'xtream' | 'm3u' | 'stalker';
export type ContentKind = 'live' | 'movie' | 'series';
export type PlaybackEngine = 'AVPlayer' | 'VLCKit';
export type SmoothMotionMode = 'off' | 'cinema120' | 'smooth60';
export type AspectRatioMode = 'stretch' | 'contain' | 'fill' | '16:9';
export type UiAnimationMode = 'off' | 'subtle' | 'dynamic';
export type LiveStreamFormat = 'ts' | 'm3u8';

export interface XtreamAccountInfo {
  username: string;
  status: string;
  expDateLabel: string;
  activeCons: number;
  maxConnections: number;
  isTrial: boolean;
}

export interface Profile {
  id: string;
  name: string;
  type: ProviderType;
  serverUrl: string;
  userAgent: string;
  active: boolean;
  lastSyncedAt?: string;
  statsLabel?: string;
  /** Stored securely in expo-secure-store under key `prism_creds_<id>` */
  username?: string;
  password?: string;
  macAddress?: string;
}

export interface Category {
  id: string;
  profileId: string;
  remoteId: string;
  name: string;
  kind: ContentKind;
  isHidden: boolean;
  isLocked: boolean;
  sortOrder: number;
  itemCount?: number;
}

export interface StreamItem {
  id: string;
  profileId: string;
  categoryId: string;
  kind: ContentKind;
  name: string;
  streamUrl: string;
  logoUrl?: string;
  backdropUrl?: string;
  epgChannelId?: string;
  epgNow?: string;
  epgNext?: string;
  epgProgress?: number;
  containerExt?: string;
  rating?: string;
  year?: string;
  plot?: string;
  genre?: string;
  durationLabel?: string;
  snapshotUri?: string;
  engineHint?: PlaybackEngine;
  specs?: string[];
  remoteId?: string;
  catchupDays?: number;
  httpHeaders?: Record<string, string>;
}

export interface SeriesEpisode {
  id: string;
  seasonNum: number;
  episodeNum: number;
  title: string;
  durationLabel: string;
  plot: string;
  streamUrl: string;
  containerExt?: string;
  stillUrl?: string;
}

export interface VodDetailInfo {
  plot?: string;
  rating?: string;
  year?: string;
  genre?: string;
  durationLabel?: string;
  backdropUrl?: string;
  videoCodec?: string;
  audioCodec?: string;
}

export interface ShortEpgInfo {
  nowTitle?: string;
  nextTitle?: string;
  progress: number;
}

export interface CatchupProgram {
  id: string;
  title: string;
  description?: string;
  startTimestamp: number;
  stopTimestamp: number;
  rawStart?: string;
  durationMin: number;
  startLabel: string;
  endLabel: string;
  dateLabel: string;
  hasArchive: boolean;
}

export interface WatchProgress {
  streamId: string;
  positionSec: number;
  durationSec: number;
  updatedAt: string;
  completed: boolean;
}

export interface DownloadItem {
  id: string;
  streamId: string;
  title: string;
  subtitle: string;
  remoteUrl: string;
  localUri: string;
  backdropUrl?: string;
  progress: number;
  sizeLabel: string;
  status: 'downloading' | 'paused' | 'done' | 'error';
  resumableData?: string;
}

export interface OpenSubtitleResult {
  id: string;
  fileId: number;
  language: string;
  release: string;
  downloadCount: number;
  matchScore: string;
}

export interface PrismBackupPayload {
  app: 'PrismTV';
  version: '2.0.0';
  exportedAt: string;
  profiles: Array<Omit<Profile, 'password' | 'username' | 'macAddress'>>;
  credentials: Record<string, { username?: string; password?: string; macAddress?: string }>;
  activeProfileId?: string;
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
  favorites: string[];
  watchProgress: WatchProgress[];
  preferences: {
    userAgent: string;
    yadif2xEnabled: boolean;
    smoothMotionMode: SmoothMotionMode;
    uiAnimationMode?: UiAnimationMode;
    liveFormat?: LiveStreamFormat;
    openSubtitlesApiKey: string;
    tmdbApiKey?: string;
    autoDeleteWatchedDownloads?: boolean;
    networkCachingMs?: number;
    aspectRatioMode?: AspectRatioMode;
  };
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string;
  profileUrl?: string;
}

export interface TmdbEnrichment {
  streamId: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
  title?: string;
  overview?: string;
  posterUrl?: string;
  backdropUrl?: string;
  voteAverage?: string;
  releaseYear?: string;
  trailerKey?: string;
  trailerUrl?: string;
  cast: TmdbCastMember[];
  source: 'tmdb' | 'fallback';
  updatedAt: string;
}
