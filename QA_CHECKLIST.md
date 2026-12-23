# PrismTV v3.0 — 20 Maddelik Uygulama Türüne Özel QA Hata Denetim Listesi

**Uygulama Türü:** iOS Native IPTV & Medya Oynatıcı (Expo React Native + Swift VLCKit/AVPlayer + SQLite FTS5 + Xtream/M3U/Stalker + Sideloadly)  
**Denetim Standardı:** Superpowers `verification-before-completion` (Her madde canlı komut/kod/konfigürasyon doğrulaması ile kanıtlanmıştır).

---

## QA Denetim Maddeleri

- [x] **QA-01 | TypeScript Strict Derleme Güvenliği:** `npx.cmd tsc --noEmit` çalıştırıldı; `TSC_EXIT=0` (0 hata).
- [x] **QA-02 | Sideloadly & Ücretsiz Apple ID Entitlement Koruması:** `app.config.ts` doğrulandı (`bundleIdentifier: 'com.karab.prismtv'`, `NSAllowsArbitraryLoads: true`, `CADisableMinimumFrameDurationOnPhone: true`, `UIBackgroundModes: ['audio']`, `UIFileSharingEnabled: true`, `LSSupportsOpeningDocumentsInPlace: true`; kısıtlı entitlement yok).
- [x] **QA-03 | Native Swift Modülü & Swift 6.0 Uyumu:** `PrismVlcModule.swift` (L52-115) ve `PrismVlcView.swift` (L43-597) içinde `AVAudioSession`, `playbackRate`, `volume`, `onStats`, `aspectRatio` (`scaleFactor = 0`), `networkCachingMs` ve `:http-reconnect` doğrulandı; `PrismVlc.podspec` `SWIFT_STRICT_CONCURRENCY = minimal`.
- [x] **QA-04 | CI/CD Sideloadly IPA Pipeline Bütünlüğü:** `.github/workflows/build-sideloadly-ipa.yml` (L30-79) içinde `npm ci --legacy-peer-deps`, `npx tsc --noEmit`, `CODE_SIGNING_ALLOWED=NO`, `CODE_SIGNING_REQUIRED=NO`, `CODE_SIGNING_IDENTITY=""` doğrulandı.
- [x] **QA-05 | SQLite Şema, WAL & Migrasyon Bütünlüğü:** `src/db/database.ts` (L98-291) içinde `dbPromise` kilidi, `PRAGMA busy_timeout = 5000`, `PRAGMA journal_mode = WAL` ve `PRAGMA user_version` (`SCHEMA_VERSION`) doğrulandı.
- [x] **QA-06 | SQLite FTS5 Türkçe İ/ı Normalizasyonu:** `src/db/database.ts` (L100, L687-696) içinde `normalizeTurkishForFts` ve `searchStreamsFTS` doğrulandı.
- [x] **QA-07 | Native & Web Veritabanı Paritesi:** `database.ts` ve `database.web.ts` dışa aktarılan fonksiyon sayıları karşılaştırıldı: `DB_EXPORTS_COUNT=38`, `WEB_EXPORTS_COUNT=38`, `MISSING_IN_WEB=` (tam parite).
- [x] **QA-08 | Sıfır TODO / FIXME / Sahte Demo Veri:** `src/` ve `app/` altında `TODO`, `FIXME` ve `%99 Uyumlu (Demo)` taraması çalıştırıldı: `NONE_FOUND`.
- [x] **QA-09 | Xtream API Güvenliği & Boş Katalog Koruması:** `src/providers/xtreamAdapter.ts` (L13-71) içinde `AbortController`, `normalizeBaseUrl`, `decodeMaybeBase64`; `src/db/database.ts` (L415) içinde boş katalog koruma hatası doğrulandı.
- [x] **QA-10 | Stalker Portal Playback & 401 Token Yenileme:** `src/providers/stalkerAdapter.ts` (L77, L141, L154) ve `app/player.tsx` (L311) içinde `resolveStalkerPlayback` doğrulandı.
- [x] **QA-11 | M3U Chunked Parser & Deterministik ID:** `src/providers/m3uAdapter.ts` (L4-105) içinde `fnv1aHashHex`, `splitExtInfLine`, `#EXTINF`/`#EXTGRP` ayrıştırıcı doğrulandı.
- [x] **QA-12 | Çift Motor Yönlendirme & Otomatik Fallback:** `src/services/streamRouter.ts` (L11, L34) ve `app/player.tsx` (L31, L584) içinde `selectInitialEngine` / `getFallbackEngine` doğrulandı.
- [x] **QA-13 | Oynatıcı V3-1/V3-2 HUD, Jestler & Zamanlayıcılar:** `app/player.tsx` (L122-1266) içinde `isHold2x`, `screenLocked`, `sleepTarget`, `autoNextCountdown`, `nerdStatsOpen` ve `setIsBuffering(false)` temizliği doğrulandı.
- [x] **QA-14 | Çoklu Kalite Geçişi (Yedek Kaynaklar 4K/FHD/HD):** `src/utils/channelQuality.ts`, `database.ts` (`findAlternativeQualityStreams`) ve `app/player.tsx` (L263) içinde doğrulandı.
- [x] **QA-15 | Akıllı Arka Plan Delta Sync:** `src/providers/unifiedSync.ts` (L75), `src/store/usePrismStore.ts` (L228-254) ve `app/_layout.tsx` (L13-158 `DeltaSyncToast`) doğrulandı.
- [x] **QA-16 | Catch-Up / Timeshift (Geri Sarıp İzleme):** `src/providers/xtreamAdapter.ts` (L195-465 `tv_archive === 1`, `fetchXtreamCatchupEpg`, `buildXtreamCatchupUrl`) ve `app/player.tsx` (L289, L1697) doğrulandı.
- [x] **QA-17 | Çevrimdışı İndirme Kuyruğu & Akıllı Temizlik:** `src/services/downloadManager.ts` (L45-756) ve `app/detail.tsx` (L24-358) içinde `.m3u8` engeli, disk alanı kontrolü, `savable()`, `recoverInterruptedDownloads`, sezon toplu indirme ve `cleanupWatchedOfflineDownload` doğrulandı.
- [x] **QA-18 | Sideloadly Otomatik Yerel Yedek & Geri Yükleme:** `src/services/backupService.ts` (L12-139) içinde `PrismTV-AutoBackup.prismbackup`, `scheduleAutoLocalBackup` ve `restoreBackupCollections` doğrulandı.
- [x] **QA-19 | iOS 26 Liquid Glass & Erişilebilirlik:** `src/components/LiquidGlassSurface.tsx` (L4-65) ve `src/store/usePrismStore.ts` (L64-201) içinde `GlassView`, `GlassContainer` ve `reduceTransparency` senkronu doğrulandı.
- [x] **QA-20 | Kimlik Bilgisi & Profil İzolasyonu:** `src/db/database.ts` (L315, L321, L376, L387) içinde `prism_creds_<id>` SecureStore anahtarı ve `deleteProfileAndData` temizliği doğrulandı.
