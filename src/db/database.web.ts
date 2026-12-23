import {
  Category,
  ContentKind,
  DownloadItem,
  LiveStreamFormat,
  PrismBackupPayload,
  Profile,
  StreamItem,
  TmdbEnrichment,
  WatchProgress,
} from '@/types/iptv';

const WEB_PROFILES: Profile[] = [
  {
    id: 'prof_web_1',
    name: 'Obsidian Ultra IPTV',
    type: 'xtream',
    serverUrl: 'https://stream.prismtv.io:8443',
    userAgent: 'VLC/3.0.20 LibVLC',
    active: true,
    lastSyncedAt: new Date().toISOString(),
    statsLabel: '1.840 Kanal · 4.200 Film · 680 Dizi',
    username: 'titanium_vip',
  },
  {
    id: 'prof_web_2',
    name: 'Ev Fiber M3U8',
    type: 'm3u',
    serverUrl: 'https://cdn.evfiber.local/playlist.m3u8',
    userAgent: 'PrismTV/2.0',
    active: false,
    lastSyncedAt: new Date(Date.now() - 86400000).toISOString(),
    statsLabel: '320 Kanal · 140 Film',
  },
];

const WEB_CATEGORIES: Category[] = [
  { id: 'cat_live_1', profileId: 'prof_web_1', remoteId: '1', name: 'Ulusal & 4K', kind: 'live', isHidden: false, isLocked: false, sortOrder: 1, itemCount: 5 },
  { id: 'cat_live_2', profileId: 'prof_web_1', remoteId: '2', name: 'Spor & Maç', kind: 'live', isHidden: false, isLocked: false, sortOrder: 2, itemCount: 4 },
  { id: 'cat_live_3', profileId: 'prof_web_1', remoteId: '3', name: 'Belgesel & Doğa', kind: 'live', isHidden: false, isLocked: false, sortOrder: 3, itemCount: 3 },
  { id: 'cat_live_4', profileId: 'prof_web_1', remoteId: '4', name: 'Sinema VIP', kind: 'live', isHidden: false, isLocked: true, sortOrder: 4, itemCount: 2 },

  { id: 'cat_mov_1', profileId: 'prof_web_1', remoteId: '10', name: '4K UHD Vitrin', kind: 'movie', isHidden: false, isLocked: false, sortOrder: 1, itemCount: 4 },
  { id: 'cat_mov_2', profileId: 'prof_web_1', remoteId: '11', name: 'Bilim Kurgu & Aksiyon', kind: 'movie', isHidden: false, isLocked: false, sortOrder: 2, itemCount: 4 },
  { id: 'cat_mov_3', profileId: 'prof_web_1', remoteId: '12', name: 'Ödüllü Dramalar', kind: 'movie', isHidden: false, isLocked: false, sortOrder: 3, itemCount: 3 },

  { id: 'cat_ser_1', profileId: 'prof_web_1', remoteId: '20', name: 'Trend Diziler', kind: 'series', isHidden: false, isLocked: false, sortOrder: 1, itemCount: 4 },
  { id: 'cat_ser_2', profileId: 'prof_web_1', remoteId: '21', name: 'Mini Diziler & Suç', kind: 'series', isHidden: false, isLocked: false, sortOrder: 2, itemCount: 3 },
];

const WEB_STREAMS: StreamItem[] = [
  // LIVE
  {
    id: 'live_1',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_1',
    kind: 'live',
    name: 'TRT 1 4K UHD',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1598899134739-24c46f58b8c0?w=240&q=80',
    epgNow: 'Ana Haber Bülteni · Canlı Stüdyo',
    epgNext: '21:00 · Gönül Dağı (Yeni Bölüm)',
    epgProgress: 0.68,
    specs: ['4K', 'HEVC', '50FPS'],
    catchupDays: 7,
  },
  {
    id: 'live_2',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_2',
    kind: 'live',
    name: 'beIN SPORTS 1 HD',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=240&q=80',
    epgNow: 'Süper Lig Özel: Derbi Analiz',
    epgNext: '20:30 · Maç Başlıyor (Canlı)',
    epgProgress: 0.42,
    specs: ['FHD', '60FPS', 'DOLBY'],
    catchupDays: 3,
  },
  {
    id: 'live_3',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_2',
    kind: 'live',
    name: 'S Sport Plus 4K',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1541252260730-0412e8e2108e?w=240&q=80',
    epgNow: 'Formula 1: Grand Prix Sıralama Turları',
    epgNext: '22:00 · Premier League Özet',
    epgProgress: 0.81,
    specs: ['4K', 'HDR', '60FPS'],
  },
  {
    id: 'live_4',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_3',
    kind: 'live',
    name: 'National Geographic HD',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=240&q=80',
    epgNow: 'Kozmos: Bilinmeyen Galaksiler',
    epgNext: '21:45 · Derin Okyanus Sırları',
    epgProgress: 0.34,
    specs: ['FHD', 'AAC'],
  },
  {
    id: 'live_5',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_1',
    kind: 'live',
    name: 'CNN Türk HD',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1495020689067-958852a7765e?w=240&q=80',
    epgNow: 'Gündem Özel: Teknoloji & Ekonomi',
    epgNext: '22:00 · Gece Görüşü',
    epgProgress: 0.55,
    specs: ['HD', '25FPS'],
  },
  {
    id: 'live_6',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_3',
    kind: 'live',
    name: 'TRT Belgesel',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logoUrl: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=240&q=80',
    epgNow: 'Anadolu’nun Zirveleri',
    epgNext: '21:15 · Yaban Hayatı',
    epgProgress: 0.25,
    specs: ['FHD', '50FPS'],
  },
  {
    id: 'live_7',
    profileId: 'prof_web_1',
    categoryId: 'cat_live_4',
    kind: 'live',
    name: 'beIN Movies Premiere',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    epgNow: 'Dune: Çöl Gezegeni Bölüm İki',
    epgNext: '23:10 · Oppenheimer',
    epgProgress: 0.51,
    specs: ['4K', 'ATMOS'],
  },

  // MOVIES
  {
    id: 'mov_1',
    profileId: 'prof_web_1',
    categoryId: 'cat_mov_1',
    kind: 'movie',
    name: 'Dune: Çöl Gezegeni Bölüm İki',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=500&q=80',
    containerExt: 'mkv',
    rating: '8.8',
    year: '2024',
    genre: 'Bilim Kurgu · Epik',
    durationLabel: '2s 46dk',
    plot: 'Paul Atreides, ailesini yok eden komploculara karşı intikam savaşında Chani ve Fremenlerle güçlerini birleştirir.',
    specs: ['4K HDR10', 'DOLBY ATMOS'],
  },
  {
    id: 'mov_2',
    profileId: 'prof_web_1',
    categoryId: 'cat_mov_2',
    kind: 'movie',
    name: 'Blade Runner 2049',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&q=80',
    containerExt: 'mp4',
    rating: '8.5',
    year: '2017',
    genre: 'Neo-Noir · Bilim Kurgu',
    durationLabel: '2s 44dk',
    plot: 'Genç Blade Runner K, toplumun kalıntılarını kaosa sürükleyebilecek uzun zamandır gömülü bir sırrı keşfeder.',
    specs: ['4K UHD', 'DTS-HD'],
  },
  {
    id: 'mov_3',
    profileId: 'prof_web_1',
    categoryId: 'cat_mov_3',
    kind: 'movie',
    name: 'Oppenheimer',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=500&q=80',
    containerExt: 'mkv',
    rating: '8.6',
    year: '2023',
    genre: 'Biyografi · Gerilim',
    durationLabel: '3s 00dk',
    plot: 'Teorik fizikçi J. Robert Oppenheimer’ın Manhattan Projesi’ndeki rolü ve tarihin seyrini değiştiren seçimleri.',
    specs: ['4K IMAX', '5.1'],
  },
  {
    id: 'mov_4',
    profileId: 'prof_web_1',
    categoryId: 'cat_mov_1',
    kind: 'movie',
    name: 'Interstellar',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=500&q=80',
    containerExt: 'mp4',
    rating: '8.9',
    year: '2014',
    genre: 'Uzay · Drama',
    durationLabel: '2s 49dk',
    plot: 'İnsanlığın hayatta kalması için bir grup kaşif, uzaydaki bir solucan deliğinden geçerek yeni bir yuva arar.',
    specs: ['4K HDR', '60FPS'],
  },
  {
    id: 'mov_5',
    profileId: 'prof_web_1',
    categoryId: 'cat_mov_2',
    kind: 'movie',
    name: 'Top Gun: Maverick',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1540962351504-03099e0a754b?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1540962351504-03099e0a754b?w=500&q=80',
    containerExt: 'mp4',
    rating: '8.3',
    year: '2022',
    genre: 'Aksiyon · Havacılık',
    durationLabel: '2s 11dk',
    plot: 'Otuz yılı aşkın hizmetin ardından Maverick, seçkin mezunları imkansız bir göreve hazırlar.',
    specs: ['4K', 'ATMOS'],
  },

  // SERIES
  {
    id: 'ser_1',
    profileId: 'prof_web_1',
    categoryId: 'cat_ser_1',
    kind: 'series',
    name: 'Severance',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=500&q=80',
    rating: '8.7',
    year: '2024',
    genre: 'Gizem · Bilim Kurgu',
    durationLabel: '2 Sezon',
    plot: 'Mark, iş ve özel hayat anıları cerrahi olarak birbirinden ayrılmış bir ekibin liderliğini üstlenir.',
    remoteId: 'ser_1',
    specs: ['4K DOLBY VISION'],
  },
  {
    id: 'ser_2',
    profileId: 'prof_web_1',
    categoryId: 'cat_ser_1',
    kind: 'series',
    name: 'Shōgun',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1528164344705-47542687000d?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1528164344705-47542687000d?w=500&q=80',
    rating: '8.9',
    year: '2024',
    genre: 'Tarihi Drama · Epik',
    durationLabel: '1 Sezon · 10 Bölüm',
    plot: '1600’lü yılların Japonyasında Lord Yoshii Toranaga, siyasi rakiplerine karşı hayatta kalma mücadelesi verir.',
    remoteId: 'ser_2',
    specs: ['4K HDR', '5.1'],
  },
  {
    id: 'ser_3',
    profileId: 'prof_web_1',
    categoryId: 'cat_ser_2',
    kind: 'series',
    name: 'True Detective: Night Country',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=500&q=80',
    rating: '8.2',
    year: '2024',
    genre: 'Suç · Gerilim',
    durationLabel: '4 Sezon',
    plot: 'Alaska’nın Ennis kasabasında uzun kış gecesi çöktüğünde araştırma istasyonundaki sekiz kişi iz bırakmadan kaybolur.',
    remoteId: 'ser_3',
    specs: ['FHD', 'HDR'],
  },
  {
    id: 'ser_4',
    profileId: 'prof_web_1',
    categoryId: 'cat_ser_1',
    kind: 'series',
    name: 'Andor',
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=900&q=80',
    logoUrl: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=500&q=80',
    rating: '8.6',
    year: '2022',
    genre: 'Aksiyon · Macera',
    durationLabel: '2 Sezon',
    plot: 'Cassian Andor’un sıradan bir hırsızdan isyanın kilit kahramanına dönüşümünü anlatan karanlık politik gerilim.',
    remoteId: 'ser_4',
    specs: ['4K', 'ATMOS'],
  },
];

let prefsStore: Record<string, string> = {
  activeProfileId: 'prof_web_1',
  yadif2xEnabled: '0',
  smoothMotionMode: 'smooth60',
  uiAnimationMode: 'subtle',
  liveFormat: 'ts',
  userAgent: 'VLC/3.0.20 LibVLC',
  openSubtitlesApiKey: '',
};

let profilesState = [...WEB_PROFILES];
let categoriesState = [...WEB_CATEGORIES];
let streamsState = [...WEB_STREAMS];
let favoritesState: string[] = ['live_1', 'mov_1', 'ser_1'];
let progressState: WatchProgress[] = [
  {
    streamId: 'mov_1',
    positionSec: 3420,
    durationSec: 9960,
    updatedAt: new Date().toISOString(),
    completed: false,
  },
  {
    streamId: 'mov_4',
    positionSec: 5100,
    durationSec: 10140,
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
    completed: false,
  },
  {
    streamId: 'ser_1',
    positionSec: 1480,
    durationSec: 3100,
    updatedAt: new Date().toISOString(),
    completed: false,
  },
];

let downloadsState: DownloadItem[] = [
  {
    id: 'dl_mov_1',
    streamId: 'mov_1',
    title: 'Dune: Çöl Gezegeni Bölüm İki',
    subtitle: '4K HDR10 · Çevrimdışı Hazır',
    remoteUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    localUri: 'web-offline://mov_1.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=500&q=80',
    progress: 1,
    sizeLabel: '4.28 GB',
    status: 'done',
  },
  {
    id: 'dl_mov_3',
    streamId: 'mov_3',
    title: 'Oppenheimer (IMAX)',
    subtitle: 'MKV · İndiriliyor',
    remoteUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    localUri: 'web-offline://mov_3.mkv',
    backdropUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=500&q=80',
    progress: 0.68,
    sizeLabel: '3.12 GB',
    status: 'downloading',
  },
  {
    id: 'dl_ser_2',
    streamId: 'ser_2',
    title: 'Shōgun · S1B1 Anjin',
    subtitle: 'MP4 · Duraklatıldı',
    remoteUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    localUri: 'web-offline://ser_2.mp4',
    backdropUrl: 'https://images.unsplash.com/photo-1528164344705-47542687000d?w=500&q=80',
    progress: 0.35,
    sizeLabel: '1.14 GB',
    status: 'paused',
  },
];

export function normalizeTurkishForFts(text: string): string {
  return text.toLowerCase().trim();
}

export async function getDatabase(): Promise<never> {
  throw new Error('SQLite is not used on Web preview.');
}

export async function getPref(key: string, fallback: string): Promise<string> {
  return prefsStore[key] ?? fallback;
}

export async function setPref(key: string, value: string): Promise<void> {
  prefsStore[key] = value;
}

export async function saveProfileCredentials(): Promise<void> {}

export async function getProfileCredentials(
  profileId: string
): Promise<{ username?: string; password?: string; macAddress?: string }> {
  const p = profilesState.find((x) => x.id === profileId);
  return { username: p?.username, password: '••••••', macAddress: p?.macAddress };
}

export async function upsertProfile(profile: Profile): Promise<void> {
  const idx = profilesState.findIndex((p) => p.id === profile.id);
  if (idx >= 0) {
    profilesState[idx] = profile;
  } else {
    profilesState.unshift(profile);
  }
}

export async function listProfiles(): Promise<Profile[]> {
  return [...profilesState];
}

export async function deleteProfileAndData(profileId: string): Promise<void> {
  const removedStreamIds = new Set(
    streamsState.filter((s) => s.profileId === profileId).map((s) => s.id)
  );
  const getRootId = (id: string) => {
    const idx = id.indexOf('_ep_');
    return idx > 0 ? id.slice(0, idx) : id;
  };
  favoritesState = favoritesState.filter((id) => !removedStreamIds.has(getRootId(id)));
  progressState = progressState.filter((p) => !removedStreamIds.has(getRootId(p.streamId)));
  downloadsState = downloadsState.filter((d) => !removedStreamIds.has(getRootId(d.streamId)));
  for (const sid of removedStreamIds) {
    delete tmdbCacheWeb[sid];
  }
  profilesState = profilesState.filter((p) => p.id !== profileId);
  categoriesState = categoriesState.filter((c) => c.profileId !== profileId);
  streamsState = streamsState.filter((s) => s.profileId !== profileId);
}

export async function saveCatalogBatch(
  profileId: string,
  categories: Category[],
  streams: StreamItem[]
): Promise<{ addedCount: number }> {
  const existingIds = new Set(
    streamsState.filter((s) => s.profileId === profileId).map((s) => s.id)
  );
  let addedCount = 0;
  if (existingIds.size > 0) {
    for (const s of streams) {
      if (!existingIds.has(s.id)) addedCount++;
    }
  }
  categoriesState = [
    ...categoriesState.filter((c) => c.profileId !== profileId),
    ...categories,
  ];
  streamsState = [...streamsState.filter((s) => s.profileId !== profileId), ...streams];
  return { addedCount };
}

export async function getCategoriesByKind(
  profileId: string,
  kind: ContentKind,
  includeHidden = false
): Promise<Category[]> {
  return categoriesState
    .filter((c) => c.profileId === profileId && c.kind === kind && (includeHidden || !c.isHidden))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function getAllCategoriesForProfile(profileId: string): Promise<Category[]> {
  return categoriesState.filter((c) => c.profileId === profileId);
}

export async function updateCategoryFlags(
  categoryId: string,
  flags: { isHidden?: boolean; isLocked?: boolean }
): Promise<void> {
  categoriesState = categoriesState.map((c) =>
    c.id === categoryId
      ? {
          ...c,
          isHidden: flags.isHidden ?? c.isHidden,
          isLocked: flags.isLocked ?? c.isLocked,
        }
      : c
  );
}

export async function bulkSetCategoriesHidden(
  categoryIds: string[],
  isHidden: boolean
): Promise<void> {
  const idSet = new Set(categoryIds);
  categoriesState = categoriesState.map((c) => (idSet.has(c.id) ? { ...c, isHidden } : c));
}

export async function getStreamsPage(opts: {
  profileId: string;
  kind: ContentKind;
  categoryId?: string | null;
  onlyFavorites?: boolean;
  unlockedIds?: Record<string, boolean>;
  keywordFilter?: 'spor' | 'sinema';
  limit?: number;
  offset?: number;
}): Promise<StreamItem[]> {
  const { profileId, kind, categoryId, onlyFavorites, keywordFilter, limit = 80, offset = 0 } = opts;
  let items = streamsState.filter((s) => s.profileId === profileId && s.kind === kind);
  if (categoryId && categoryId !== 'all') {
    items = items.filter((s) => s.categoryId === categoryId);
  }
  if (onlyFavorites) {
    items = items.filter((s) => favoritesState.includes(s.id));
  }
  if (keywordFilter) {
    const rx =
      keywordFilter === 'spor'
        ? /\b(spor|sport|bein|tivibu|nba|f1|euro|exxen|tabii)\b/i
        : /\b(sinema|film|movie|cinema|dizi|fx|hbo|belgesel|tv1000)\b/i;
    const catMap = new Map(categoriesState.map((c) => [c.id, c.name]));
    items = items.filter(
      (s) => rx.test(s.name) || rx.test(catMap.get(s.categoryId) || '') || rx.test(s.genre || '')
    );
  }
  return items.slice(offset, offset + limit);
}

export async function getStreamById(id: string): Promise<StreamItem | null> {
  return streamsState.find((s) => s.id === id) ?? null;
}

export async function searchStreamsFTS(
  query: string,
  opts: {
    profileId: string;
    unlockedIds?: Record<string, boolean>;
    kind?: ContentKind;
    limit?: number;
  }
): Promise<StreamItem[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const limit = opts.limit ?? 60;
  return streamsState
    .filter(
      (s) =>
        s.profileId === opts.profileId &&
        (!opts.kind || s.kind === opts.kind) &&
        (s.name.toLowerCase().includes(q) ||
          (s.genre ?? '').toLowerCase().includes(q) ||
          (s.epgNow ?? '').toLowerCase().includes(q))
    )
    .slice(0, limit);
}

export async function saveStreamSnapshot(streamId: string, snapshotUri: string): Promise<void> {
  streamsState = streamsState.map((s) => (s.id === streamId ? { ...s, snapshotUri } : s));
}

export async function saveWatchProgress(p: WatchProgress): Promise<void> {
  const idx = progressState.findIndex((x) => x.streamId === p.streamId);
  if (idx >= 0) progressState[idx] = p;
  else progressState.unshift(p);
}

export async function getWatchProgressForStream(streamId: string): Promise<WatchProgress | null> {
  return progressState.find((x) => x.streamId === streamId) ?? null;
}

export async function getWatchProgressForSeries(
  episodeIds: string[]
): Promise<Record<string, WatchProgress>> {
  const out: Record<string, WatchProgress> = {};
  for (const p of progressState) {
    if (episodeIds.includes(p.streamId)) out[p.streamId] = p;
  }
  return out;
}

export async function listWatchProgress(limit = 300): Promise<WatchProgress[]> {
  return progressState.slice(0, limit);
}

export async function listCategoryFlagsForBackup(): Promise<{
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
}> {
  return {
    hiddenCategoryIds: categoriesState.filter((c) => c.isHidden).map((c) => c.id),
    lockedCategoryIds: categoriesState.filter((c) => c.isLocked).map((c) => c.id),
  };
}

export async function restoreBackupCollections(data: {
  profiles?: PrismBackupPayload['profiles'];
  credentials?: PrismBackupPayload['credentials'];
  hiddenCategoryIds: string[];
  lockedCategoryIds: string[];
  favorites: string[];
  watchProgress: WatchProgress[];
  activeProfileId?: string;
  preferences?: PrismBackupPayload['preferences'];
}): Promise<void> {
  favoritesState = [...data.favorites];
  progressState = [...data.watchProgress];
  if (data.preferences) {
    if (
      typeof data.preferences.networkCachingMs === 'number' &&
      Number.isFinite(data.preferences.networkCachingMs)
    ) {
      prefsStore.networkCachingMs = String(data.preferences.networkCachingMs);
    }
    if (data.preferences.aspectRatioMode) {
      prefsStore.aspectRatioMode = data.preferences.aspectRatioMode;
    }
  }
}

export async function getContinueWatchingStreams(opts: {
  profileId: string;
  kind: ContentKind;
  unlockedIds?: Record<string, boolean>;
  limit?: number;
}): Promise<Array<StreamItem & { progressRatio: number; positionSec: number; durationSec: number }>> {
  const items = streamsState.filter((s) => s.profileId === opts.profileId && s.kind === opts.kind);
  const result: Array<
    StreamItem & { progressRatio: number; positionSec: number; durationSec: number }
  > = [];
  for (const item of items) {
    const p = progressState.find((x) => x.streamId === item.id);
    if (p && !p.completed && p.durationSec > 0) {
      result.push({
        ...item,
        progressRatio: Math.min(1, p.positionSec / p.durationSec),
        positionSec: p.positionSec,
        durationSec: p.durationSec,
      });
    }
  }
  return result.slice(0, opts.limit ?? 15);
}

export async function listFavoriteIds(): Promise<string[]> {
  return [...favoritesState];
}

export async function toggleFavoriteDb(streamId: string): Promise<boolean> {
  if (favoritesState.includes(streamId)) {
    favoritesState = favoritesState.filter((id) => id !== streamId);
    return false;
  }
  favoritesState = [streamId, ...favoritesState];
  return true;
}

export async function listDownloads(): Promise<DownloadItem[]> {
  return [...downloadsState];
}

export async function upsertDownload(item: DownloadItem): Promise<void> {
  const idx = downloadsState.findIndex((d) => d.id === item.id);
  if (idx >= 0) downloadsState[idx] = item;
  else downloadsState.unshift(item);
}

export async function recoverInterruptedDownloads(): Promise<void> {}

export async function deleteDownloadRow(id: string): Promise<void> {
  downloadsState = downloadsState.filter((d) => d.id !== id);
}

export async function updateXtreamLiveFormat(liveFormat: LiveStreamFormat): Promise<void> {
  prefsStore.liveFormat = liveFormat;
}

export async function findAlternativeQualityStreams(
  stream: StreamItem,
  unlockedIds?: Record<string, boolean>
): Promise<StreamItem[]> {
  void stream;
  void unlockedIds;
  return [];
}

const tmdbCacheWeb: Record<string, TmdbEnrichment> = {};
const deadStreamIdsWeb = new Set<string>();

export async function getCachedTmdbMeta(streamId: string): Promise<TmdbEnrichment | null> {
  return tmdbCacheWeb[streamId] ?? null;
}

export async function saveCachedTmdbMeta(meta: TmdbEnrichment): Promise<void> {
  tmdbCacheWeb[meta.streamId] = meta;
}

export async function getLiveStreamsForHealthCheck(
  profileId: string,
  categoryId?: string,
  limit = 80
): Promise<StreamItem[]> {
  return streamsState
    .filter(
      (s) =>
        s.profileId === profileId &&
        s.kind === 'live' &&
        (!categoryId || categoryId === 'all' || s.categoryId === categoryId) &&
        !deadStreamIdsWeb.has(s.id)
    )
    .slice(0, limit);
}

export async function markStreamsDead(streamIds: string[], isDead: boolean): Promise<void> {
  for (const id of streamIds) {
    if (isDead) deadStreamIdsWeb.add(id);
    else deadStreamIdsWeb.delete(id);
  }
}

export async function unhideAllDeadStreams(_profileId: string): Promise<void> {
  deadStreamIdsWeb.clear();
}

export async function countDeadStreams(_profileId: string): Promise<number> {
  return deadStreamIdsWeb.size;
}
