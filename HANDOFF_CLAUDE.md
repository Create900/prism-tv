# PrismTV iOS — Claude Handoff Guide

## 1. Repository, Environment & Build Info
- **Local Path:** `C:\Users\karab\.gemini\antigravity\scratch\prism-tv-ios`
- **Git Remote:** `https://github.com/Create900/prism-tv.git` (branch `main`)
- **Latest Commit:** `e92ce3e` (`fix: resolve iOS player, seekbar, database, download, and E2E runtime bugs`)
- **Latest CI Build:** GitHub Actions run `51376721385` (`Build Unsigned PrismTV IPA (Sideloadly)`) succeeded; `.ipa` downloaded to `C:\Users\karab\Desktop\PrismTV-IPA\PrismTV-unsigned-ipa\PrismTV-unsigned.ipa` (`30.9 MB`).
- **Windows Tooling (PowerShell 5.1):**
  - Add to PATH before running Node/Git commands: `$env:Path += ";C:\Program Files\nodejs;C:\Program Files\Git\cmd"`
  - Always use `npx.cmd` / `npm.cmd` (`.ps1` scripts are blocked by Windows ExecutionPolicy).
  - Portable GitHub CLI: `C:\Users\karab\.gemini\antigravity\brain\11f2c938-a68b-4285-adbf-bde43d85ffd9\scratch\tools\gh\bin\gh.exe` (logged in as `Create900`).
- **TypeScript Check:** `npx.cmd tsc --noEmit` (currently `0` errors).

---

## 2. Hard Constraints (Do Not Break)
- **Sideloadly / Free Apple ID Compatibility (`app.config.ts`):**
  - Keep `bundleIdentifier: 'com.karab.prismtv'`, `NSAllowsArbitraryLoads: true`, `CADisableMinimumFrameDurationOnPhone: true`, `UIBackgroundModes: ['audio']`, `UIFileSharingEnabled: true`, `LSSupportsOpeningDocumentsInPlace: true`.
  - **NEVER** add restricted entitlements (`App Groups`, `Push Notifications`, `iCloud/CloudKit`, `Associated Domains`, `CarPlay`).
  - Keep `assets/icon.png` untouched.
- **No Fake/Stub Data & Strict TypeScript:**
  - Zero `TODO`/`FIXME` or demo data (`AGENTS.md` rules).
  - Keep `src/db/database.ts` ↔ `src/db/database.web.ts`, `src/services/downloadManager.ts` ↔ `src/services/downloadManager.web.ts`, `src/services/backupService.ts` ↔ `src/services/backupService.web.ts`, and `modules/prism-vlc/index.tsx` ↔ `modules/prism-vlc/index.web.tsx` export-compatible.
- **Superpowers Skills Installed:** Located under `.agents/skills/` (including `systematic-debugging` and `verification-before-completion`).
- **QA Checklist:** `QA_CHECKLIST.md` tracks the 20 core invariants.

---

## 3. Architecture Overview
- **Stack:** Expo SDK 54 (`expo ~54.0.0`, `react-native 0.81.4`, `expo-router ~6.0.0`), Zustand (`src/store/usePrismStore.ts`), SQLite + FTS5 (`src/db/database.ts`), Native Swift VLCKit + Background Downloader (`modules/prism-vlc/ios/`), `expo-video` (`AVPlayer`), iOS 26 Liquid Glass (`expo-glass-effect` via `src/components/LiquidGlassSurface.tsx`).
- **Note on Expo Go:** App Store Expo Go is SDK 58, while this project is SDK 54 (and uses custom native Swift `PrismVlc` / `MobileVLCKit`). Real iPhone testing must be done via the GitHub Actions `.ipa` + Sideloadly (or `expo prebuild` on macOS).
- **Key Files:**
  - **Native iOS:** `modules/prism-vlc/ios/PrismVlcModule.swift`, `PrismVlcView.swift`, `PrismBgDownloader.swift`, `PrismVlc.podspec`
  - **Player & Multiview:** `app/player.tsx`, `app/multiview.tsx`, `src/services/streamRouter.ts`
  - **Screens:** `app/(tabs)/index.tsx` (Live TV), `movies.tsx`, `series.tsx`, `downloads.tsx`, `settings.tsx`, `app/detail.tsx`, `app/search.tsx`, `app/onboarding.tsx`, `app/_layout.tsx`
  - **Data & Sync:** `src/db/database.ts`, `src/providers/{xtreamAdapter,m3uAdapter,stalkerAdapter,unifiedSync}.ts`
  - **Services:** `src/services/{downloadManager,backupService,tmdbService,streamHealthChecker,openSubtitles}.ts`

---

## 4. What Was Just Fixed in `e92ce3e`
- **Player / Seekbar / Swift (`player.tsx`, `PrismVlcView.swift`, `responsive.ts`, `multiview.tsx`):**
  - Interactive `Gesture.Pan()` + `Gesture.Tap()` seekbar (`40pt` hit area), `lastSeekGuardRef` against VLCKit `0.45s` throttle jump, Catch-Up (`/timeshift/`) seekability, `60 FPS` pill cycling `smoothMotionMode`.
  - `onEnded` and `onPausedBySystem` (headphone disconnect) events from Swift `PrismVlcView` to JS; VLCKit periodic watch progress saving; `isHold2xRef` fix; `autoNextCountdown` pausing when paused; `isTabletDimensions` fixed for iPhone landscape exit; Multiview landscape scroll/height & `safeAudioIdx` clamping.
  - Expo Go `AVPlayer` fallback in `streamRouter.ts` when `isNativeVlcAvailable` is false.
- **UI & Navigation (`settings.tsx`, `detail.tsx`, `movies.tsx`, `series.tsx`, `index.tsx`, `downloads.tsx`, `search.tsx`, `onboarding.tsx`, `BentoBottomSheet.tsx`):**
  - Removed duplicate `pingBanner` from category rows and backup panel; added Face ID check before unlocking locked categories; refreshed categories after backup restore.
  - Fixed `${item.id}_ep_${ep.id}` key mismatch in `detail.tsx`; added `İzlemeye Devam Et` + `Baştan Başla` buttons; fixed duplicate movie downloads; prevented detail reload on background delta sync.
  - Fixed `31%` 3-col poster wrap on 375pt iPhones, `paddingBottom: 150` mini-player clearance, `movies.tsx` infinite scroll, `downloads.tsx` `useFocusEffect` loop & `pauseOfflineDownload` web crash, `onboarding.tsx` M3U web `fetch` + auto-activating newly added profile.
- **DB & Services (`database.ts`, `m3uAdapter.ts`, `downloadManager.ts`, `backupService.ts`, `usePrismStore.ts`):**
  - Serialized SQLite transactions (`runSerializedTransaction`); preserved `snapshot_uri` & `is_dead` on delta sync; cleared pending backup flags after first apply; persisted `tmdbApiKey` in backups.
  - Fixed 512 KB UTF-8 boundary split in `m3uAdapter.ts` via Base64 + `splitCompleteUtf8`; added iOS `<UUID>` path remapping (`resolveLocalDownloadUri`, `resolveLocalDocumentUri`); fixed `pauseOfflineDownload` `pendingResolvers` deadlock.

---

## 5. Recommended Next Steps for Claude
1. **Verify on Real iPhone (Sideloadly `.ipa`):** Ask the user which specific bugs they are still hitting on the physical iPhone after installing `PrismTV-unsigned.ipa` (from `e92ce3e`) via Sideloadly.
2. **Real-Device Focus Areas:**
   - Test `PrismVlcView` seekbar drag, `2x` hold, brightness/volume vertical swipes, `aspectRatio` modes (`stretch` / `contain` / `fill` / `16:9`), and Catch-Up `/timeshift/` playback on real Xtream/M3U streams.
   - Test native `PrismBgDownloader` background downloads (lock screen / backgrounded app) and resume after app restart.
   - Test `Dead Channel Scanner` (`streamHealthChecker.ts`) and `TMDB` enrichment (`tmdbService.ts`) with real IPTV credentials.
3. **Commit `HANDOFF_CLAUDE.md`:** Note that `HANDOFF_CLAUDE.md` is currently untracked in the working tree if you want to keep or remove it before the next commit.
