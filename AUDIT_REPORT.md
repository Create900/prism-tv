# PrismTV v2.0 — Kapsamlı Teknik Hata, UX/UI, Native iOS 26 ve Mimari Denetim Raporu

**Denetim Tarihi:** 21 Aralık 2026  
**Hedef Kod Tabanı:** `C:\Users\karab\.gemini\antigravity\scratch\prism-tv-ios` (Commit `240fc50`, üretilen imzasız paket: `dist/PrismTV-v2-unsigned-ipa.zip -> PrismTV-unsigned.ipa`)  
**Hedef Cihaz Ortamı:** iPhone 16 Pro · iOS 26 (Sideloadly ile imzasız `.ipa` kurulumu)  
**Denetim Türü:** Salt-okunur (Read-Only) statik kod + `.ipa`/`Info.plist` ikili incelemesi (hiçbir kaynak dosya değiştirilmemiştir)

---

## 1. Yönetici Özeti (Executive Summary)

PrismTV v2.0; Expo SDK 54 (RN `0.81.4` + New Architecture/Fabric), `expo-sqlite` + FTS5, `@shopify/flash-list` v2, `expo-glass-effect`, `expo-video` (`AVPlayer`) ve özel Swift modülü `modules/prism-vlc` (`MobileVLCKit` 3.6) ile güçlü bir temel mimari kurmuştur. Ancak kod tabanı ve `PrismTV-unsigned.ipa` incelendiğinde, gerçek iPhone 16 Pro (iOS 26) deneyiminde karşılaşılan "tonla eksik ve kırık akış" hissini doğrudan açıklayan **42 tekil doğrulanmış bulgu** tespit edilmiştir:

| Önem Derecesi | Adet | Öne Çıkan Gerçek Cihaz Etkisi |
|---|---:|---|
| **Kritik (Critical)** | **12** | Stalker kanalları oynatılamıyor; geçici Xtream ağ hatası tüm SQLite kataloğunu siliyor; sessiz mod/kilit ekranında VLC sesi kesiliyor; VOD devam et sarma döngüsüne giriyor; `AVPlayer` sessizce siyah ekranda kalıp ilerleme kaydetmiyor; büyük M3U dosyaları RAM'i şişirip uygulamayı çöktürüyor; `Player -> Multiview` geçişinde çift ses/5 bağlantı çakışması yaşanıyor; Mini-player ölü UI; Face ID kilidi Film/Dizi/Arama'da atlanabiliyor; indirmeler HTTP hata sayfasını "bitti" sayıp restart sonrası takılı kalıyor; `.prismbackup` geri yükleme favori/geçmiş/kilitleri siliyor. |
| **Yüksek (High)** | **14** | Dynamic Island landscape HUD butonlarını örtüyor, portre HUD taşıyor; `FlashList` render içinde 18 EPG ağ isteği atarak 120Hz kaydırmayı takıyor ve sayfalama yarışı üretiyor; `User-Agent` Fabric prop sırası yüzünden yoksayılıyor; `VLCMediaPlayer.stop()` ana thread'i kilitleyebiliyor; `expo-keep-awake` yok (izlerken ekran kilitleniyor); FTS5 arama `AND/OR/NOT` ve Türkçe `İ/ı` karakterlerinde çöküyor/bulamıyor; `database.ts:636` `streamRouter.ts`'i eziyor; `Settings -> Onboarding` çift sekme yığını açıyor; profil değiştirince eski kategori ID'si yüzünden boş ekran çıkıyor. |
| **Orta (Medium)** | **14** | 60/80 kategori kesmesi yüzünden Film/Dizi kategorileri hiç görünmüyor; soğuk başlangıçta portre kilidi yok; `Multiview` sabit ilk 4 kanalı açıp 4x CPU `yadif2x` çalıştırıyor; Player'da VOD timeline/süre çubuğu ve sonraki bölüm otomatik oynatma yok; `smoothMotion` (`--clock-jitter=0`) A/V takılması yaratıyor; Türkçe Windows-1254 altyazılar bozuk çıkıyor; Files uygulaması entegrasyonu (`UIFileSharingEnabled`) ve `package-lock.json` eksik. |
| **Düşük (Low)** | **2** | Offline `.mp4` indirmelerde gereksiz `VLCKit` zorlaması; erişilebilirlik (`accessibilityLabel`) / `<11pt` font / yaygın `any` tipleri. |

### Doğrulanmış Olumlu Altyapı Noktaları (`PrismTV-unsigned.ipa` İncelemesi)
- **ATS (`NSAllowsArbitraryLoads = true`):** Hem `app.config.ts:22-24` hem de `.ipa` içindeki `Payload/PrismTV.app/Info.plist` dosyasında mevcut; düz `http://` IPTV yayınları iOS tarafından engellenmiyor.
- **Sideloadly Ücretsiz Apple ID Uyumu:** `.ipa` içinde App Groups, iCloud, Push, Associated Domains veya CarPlay gibi ücretsiz sertifikada sorun çıkaran kısıtlı entitlement'lar yok; `MobileVLCKit.framework` (35,355,832 bayt) `Frameworks/` altında doğru paketlenmiş.
- **ProMotion & İzin Metinleri:** `CADisableMinimumFrameDurationOnPhone = true`, `NSLocalNetworkUsageDescription` ve `NSFaceIDUsageDescription` `Info.plist` içinde mevcut.
- **Ortam Notu (`tsc --noEmit`):** Windows denetim ortamında `node_modules`, `node`, `tsc` ve `git` kurulu olmadığı için `npx tsc --noEmit` lokal olarak çalıştırılamamıştır; bulgular tüm `.ts`/`.tsx`/`.swift`/`.yml`/`.plist` dosyalarının satır satır doğrudan incelenmesiyle doğrulanmıştır.

---

## 2. Kritik Bulgular (Critical — 12 Bulgu)

### [C-01] `AVAudioSession` Yapılandırması Eksik — Sessiz Modda Ses Yok & Kilit Ekranında Yayın Duruyor
- **Dosya / Sembol:** `modules/prism-vlc/ios/PrismVlcView.swift:1-243` (`PrismVlcView`), `modules/prism-vlc/ios/PrismVlcModule.swift:1-59`
- **Kök Neden:** `modules/prism-vlc` içinde `AVFoundation` import edilmemiş; `AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)` ve `setActive(true)` hiç çağrılmıyor. Ayrıca `interruptionNotification` (arama gelmesi) ve `routeChangeNotification` (AirPods/kulaklık çıkması) dinleyicileri tanımlı değil.
- **iPhone 16 Pro / iOS 26 Etkisi:** Varsayılan `.soloAmbient` oturumu aktif kaldığı için Eylem Düğmesi / Sessiz Mod açıkken tüm `VLCKit` canlı kanalları ve `.mkv` filmleri tamamen sessiz oynar. `app.config.ts:29`'daki `UIBackgroundModes: ['audio', 'fetch']` iznine rağmen ekran kilitlendiğinde veya uygulama arka plana atıldığında `VLCKit` sesi anında kesilir.
- **Çözüm Yönü:** Oynatma başlarken `AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback, options: [.allowAirPlay])` ve `setActive(true)` çağırın; `[weak self]` ile kesinti/kulaklık çıkışı observer'ları ekleyin.

### [C-02] `PrismVlcView` `onLoad` Olayını Her `.playing` Geçişinde Fırlatıyor — VOD "Devam Et" Geri Sarma Döngüsü
- **Dosya / Sembol:** `modules/prism-vlc/ios/PrismVlcView.swift:185-194` (`mediaPlayerStateChanged`), `app/player.tsx:174-178` (`onLoad`)
- **Kök Neden:** `PrismVlcView.swift:188-189` içindeki `case .playing:` bloğu her `.playing` geçişinde (ilk başlangıç, pause->play, buffer sonrası toparlanma, her seek sonrası) koşulsuz olarak `onLoad(["engine": "VLCKit", ...])` fırlatıyor. `app/player.tsx:174-178` ise `onLoad` içinde ilk-seek kilidi (`hasSeekedInitialRef`) olmadan `if (resumeSeekSec > 10) vlcRef.current?.seekTo(resumeSeekSec)` çalıştırıyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Kaldığı yerden (`resumeSeekSec > 10`) başlatılan bir film/dizi ileri sarıldığında veya ağ takılıp tekrar `.playing` olduğunda kullanıcıyı sürekli başlangıçtaki `resumeSeekSec` saniyesine geri fırlatan sonsuz bir seek-back döngüsü oluşur.
- **Çözüm Yönü:** `PrismVlcView` içinde `startPlayback()`'te sıfırlanan `hasEmittedLoad: Bool` bayrağı tutun ve `player.tsx`'te `nowPlaying.id` başına tek seferlik `didInitialSeekRef` kontrolü ekleyin.

### [C-03] React Native Fabric Prop Sırası Yarışı — Özel `User-Agent` ve `subtitleDelayMs` İlk Açılışta Yoksayılıyor
- **Dosya / Sembol:** `modules/prism-vlc/ios/PrismVlcModule.swift:10-16` (`Prop("sourceUrl")`, `Prop("userAgent")`), `modules/prism-vlc/ios/PrismVlcView.swift:43-55` (`setSource`, `setUserAgent`)
- **Kök Neden:** `RCTNewArchEnabled=true` aktifken JS prop nesnesi alfabetik anahtar sırasıyla işlenir (`'sourceUrl' < 'subtitleDelayMs' < 'userAgent'`). `Prop("sourceUrl")` anında `startPlayback()` başlatır; `Prop("userAgent")` ise yalnızca `currentUserAgent = ua` atar ve aktif player'ı güncellemez/yeniden başlatmaz.
- **iPhone 16 Pro / iOS 26 Etkisi:** Ayarlar veya Onboarding'de seçilen `IPTVSmartersPlayer/4.0`, `MAG254/Stalker` veya `AppleCoreMedia` `User-Agent` değeri ilk akış açılışında gönderilmez; varsayılan `"VLC/3.0.20 LibVLC"` gider. User-Agent doğrulayan IPTV sunucuları HTTP `403`/`451` ile yayını reddeder.
- **Çözüm Yönü:** `ExpoModulesCore` içinde `OnViewDidUpdateProps` kullanarak tüm prop'lar (`sourceUrl`, `userAgent`, `httpHeaders`, `paused`, `muted`, `deinterlaceYadif2x`) uygulandıktan sonra `startPlayback()` tetikleyin.

### [C-04] `AVPlayer` (`expo-video`) Sıfır Event Dinleyicisi — Sessiz Hatalar, Çalışmayan Fallback & Kaybolan İzleme Geçmişi
- **Dosya / Sembol:** `app/player.tsx:63-72, 78-88, 92-97, 152-160, 183-201`, `app/detail.tsx:136-152`, `src/db/database.ts:522-543`, `src/services/streamRouter.ts:34-36`
- **Kök Neden:**
  1. `avPlayer = useVideoPlayer(...)` için `statusChange`, `timeUpdate` ve `playToEnd` dinleyicileri hiç bağlanmamış (`VLCKit`'teki `onError={() => handleEngineFallback()}` karşılığı yok).
  2. `progressRef.current` yalnızca `PrismVlcView.onProgress` içinde güncelleniyor; bu yüzden `.mp4`/`.m3u8` içerik `AVPlayer`'da oynarken `progressRef` hep `{ currentTime: 0, duration: 0 }` kalıyor ve çıkışta `saveWatchProgress` (`currentTime > 15`) hiç çalışmıyor.
  3. `avPlayer` düz URL string'i alıyor (`userAgent` header geçilmiyor) ve `p.currentTime = resumeSeekSec` medya `readyToPlay` olmadan atandığı için iOS tarafından düşürülüyor.
  4. Dizi bölümleri `detail.tsx:138`'de sentetik `${item.id}_ep_${ep.id}` ID'siyle kaydediliyor; ancak `getContinueWatchingStreams` (`database.ts:532`) `INNER JOIN streams s ON s.id = w.stream_id` yaptığı için `streams` tablosunda olmayan dizi bölümleri "İzlemeye Devam Et" listesinde asla görünmüyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** AC3/EAC3 sesli veya uyumsuz `.mp4`/`.m3u8` akışlar `AVPlayer`'da siyah ekranda takılıp `VLCKit`'e düşmez; `.mp4`/HLS filmler ve hiçbir dizi bölümü "İzlemeye Devam Et" listesine girmez.
- **Çözüm Yönü:** `useEventListener(avPlayer, 'statusChange' | 'timeUpdate' | 'playToEnd', ...)` ekleyin, `avPlayer.replaceAsync({ uri, headers })` kullanın ve dizi bölüm ilerlemelerini `detail.tsx` + `series.tsx` ile eşleşecek şekilde saklayın.

### [C-05] `SpatialSplitDock` Mini-Player Play/Pause ve "Oynatılıyor" Durumu Ölü UI
- **Dosya / Sembol:** `src/components/SpatialSplitDock.tsx:22-26, 32-68`, `app/player.tsx:152-203, 237`, `modules/prism-vlc/ios/PrismVlcView.swift:38-41`, `src/store/usePrismStore.ts:154-164`
- **Kök Neden:** Video motorları yalnızca `PlayerScreen` içinde mount ediliyor; kullanıcı `router.back()` ile oynatıcıdan çıktığında `AVPlayer` ve `PrismVlcView` (`removeFromSuperview -> stopPlayer()`) tamamen yok ediliyor. Ancak `nowPlaying` store'da temizlenmediği için alt barda sürekli `"Oynatılıyor"` yazan bir mini-player görünür kalıyor. Buradaki Play/Pause butonu (`setIsPlaying(!isPlaying)`) yalnızca Zustand boolean'ını çeviriyor; mini-player'a basınca da güncellenmemiş eski `resumeSeekSec` ile en baştan açıyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Kullanıcı oynatıcıyı kapattıktan sonra alt çubukta sahte bir `"Oynatılıyor"` barı görür, Play/Pause ikonu değişir ama hiçbir ses/video kontrolü çalışmaz.
- **Çözüm Yönü:** `PlayerScreen` kapatılırken `nowPlaying` temizlenmeli (veya gerçek arka plan/PiP oynatıcı root seviyeye taşınmalı).

### [C-06] `Player -> Multiview` Geçişinde Arka Planda Ses/Video Sızıntısı, 5 Eşzamanlı Bağlantı ve Yön Kilidi Yarışı
- **Dosya / Sembol:** `app/player.tsx:74-90, 297`, `app/multiview.tsx:29-45, 119-127`, `app/_layout.tsx:42-49`
- **Kök Neden:**
  1. `player.tsx:297` içinde `2x2` butonuna basıldığında `router.push('/multiview')` çağrılıyor; `PlayerScreen` durdurulmuyor veya unmount edilmiyor. İki ekran da `fullScreenModal` olduğundan önceki yayın altta sesli çalmaya devam ederken `Multiview` 4 yeni `PrismVlcView` açarak toplam **5 eşzamanlı IPTV bağlantısı** oluşturuyor.
  2. `multiview.tsx:121-124` içindeki büyütme butonu `router.replace('/player')` çağırarak ilk `PlayerScreen`'in üzerine **ikinci bir `PlayerScreen`** koyuyor ve `multiview` unmount `lockAsync(PORTRAIT_UP)` ile yeni `player` mount `unlockAsync()` birbiriyle yarışıyor.
  3. `player.tsx:74-90` yön efektini `[nowPlaying]` bağımlılığına bağladığı için her kanal zapping'inde cleanup çalışıp telefonu anlık portreye kilitliyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Çift ses çakışması, 1–2 bağlantılı IPTV hatlarında HTTP `403`/`509` yüzünden siyah kareler ve kanal değiştirirken/büyütürken ekranın şiddetle portreye dönmesi.
- **Çözüm Yönü:** `2x2` açılırken `PlayerScreen` oynatıcısını durdurun (`router.replace('/multiview')` veya focus bazlı unmount); yön kilidi efektini `[]` bağımlılığına ayırın.

### [C-07] Stalker Portal `resolveStalkerPlayLink` (`create_link`) Ölü Kod — Stalker Kanalları Oynatılamıyor
- **Dosya / Sembol:** `src/providers/stalkerAdapter.ts:17-29, 50-61, 88-99` (`resolveStalkerPlayLink`, `syncStalkerProvider`), `app/player.tsx:63-72, 162-167`
- **Kök Neden:** `resolveStalkerPlayLink(session, cmd)` tanımlanıp export edilmiş olmasına rağmen **proje genelinde hiçbir yerden import edilip çağrılmıyor** (0 referans). `syncStalkerProvider` ham `ch.cmd` değerini (genelde `ffmpeg http://localhost/...` veya geçici token gerektiren komut) doğrudan `streams.stream_url` içine yazıyor. Ayrıca Stalker `Cookie`, `X-User-Agent` ve `Authorization: Bearer` header'ları ne `PrismVlcView`'a ne de `AVPlayer`'a iletiliyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Stalker MAC portallarından kanal listesi çekilse bile kanala dokununca akış başlamaz veya token süresi dolunca kesilir.
- **Çözüm Yönü:** Oynatma anında aktif `StalkerSession` üzerinden `create_link` çözümlemesi yapın ve HTTP header'larını (`httpHeaders` prop / `VideoSource.headers`) her iki oynatıcıya geçirin.

### [C-08] Xtream Senkronizasyonunda Geçici Ağ/API Hataları Tüm Yerel Kataloğu Siliyor
- **Dosya / Sembol:** `src/providers/xtreamAdapter.ts:97-104` (`syncXtreamProvider`), `src/providers/unifiedSync.ts:31, 54`, `src/db/database.ts:227-230` (`saveCatalogBatch`)
- **Kök Neden:** `syncXtreamProvider` 6 endpoint'i (`get_live_categories`, `get_live_streams`, `get_vod_categories`, `get_vod_streams`, `get_series_categories`, `get_series`) `Promise.all` ile aynı anda ateşliyor ve hepsine `.catch(() => [])` ekliyor. Sunucu rate-limit (`429`) veya `502` döndürdüğünde fonksiyon hatasız olarak `[]` dönüyor; `saveCatalogBatch` ise `DELETE FROM streams WHERE profile_id = ?` çalıştırıp kullanıcının tüm mevcut kanallarını, filmlerini ve dizilerini siliyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Yoğun bir IPTV sunucusunda `"Listeyi Şimdi Yenile"` butonuna basıldığında kütüphane sessizce `0 Kanal · 0 Film · 0 Dizi` durumuna düşer.
- **Çözüm Yönü:** Çekirdek liste endpoint'lerinde `.catch(() => [])` yutmasını kaldırın; `saveCatalogBatch` silme işleminden önce verinin eksiksiz geldiğini doğrulayın ve istek eşzamanlılığını sınırlayın.

### [C-09] Büyük M3U Dosyalarında Tüm İçeriği RAM'e Alma & `split(/\r?\n/)` — UI Donması ve iOS Jetsam OOM
- **Dosya / Sembol:** `src/providers/m3uAdapter.ts:18-22, 93-102` (`parseM3uPlaylist`, `syncM3uProvider`), `app/onboarding.tsx:73-77` (`handleImportM3uFile`)
- **Kök Neden:** Hem URL (`await res.text()`) hem yerel dosya (`FileSystem.readAsStringAsync`) 50–150+ MB'lık M3U içeriğini tek seferde Hermes belleğine UTF-16 string olarak yüklüyor, ardından `rawText.split(/\r?\n/)` ile 200k–400k+ string'lik dev bir dizi ayırıp senkron RegExp döngüsüne sokuyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Büyük M3U listeleri içe aktarılırken JS thread tamamen donar ve iOS Jetsam bellek limiti aşılarak uygulama kapanır.
- **Çözüm Yönü:** `FileSystem.downloadAsync` ile diske indirip akışkan/parçalı (chunked) satır okuyucu ile parse edin ve 500–1.000'lik gruplar halinde SQLite'a yazın.

### [C-10] Face ID Kategori Kilitleri Filmler, Diziler ve Aramada Tamamen Atlatılıyor + Çoklu Profil Veri Sızıntısı
- **Dosya / Sembol:** `app/(tabs)/movies.tsx:37, 83-100`, `app/(tabs)/series.tsx:36, 81-98`, `src/db/database.ts:195-204, 407-427, 458-476, 522-543`, `src/providers/m3uAdapter.ts:69`
- **Kök Neden:**
  1. **Face ID Bypass:** Kilit kontrolü yalnızca `LiveTabScreen` (`index.tsx:103-121`) UI'ında var. `MoviesTabScreen`, `SeriesTabScreen`, `getStreamsPage` (`categoryId !== 'all'` ve `onlyFavorites` dalları) ve `searchStreamsFTS` ne `is_locked` ne de `is_hidden` kontrolü yapıyor.
  2. **Çapraz Profil Sızıntısı:** `searchStreamsFTS` (`database.ts:458-476`) ve `getContinueWatchingStreams` (`database.ts:522-543`) `profile_id` filtresi koymuyor; başka hesapların içerikleri görünüyor.
  3. **M3U ID Kayması:** M3U ID'leri sıralı sayaçla (`${profileId}_m3u_${counter++}`) üretiliyor; liste güncellenip 1 kanal eklendiğinde tüm eski favoriler ve izleme geçmişi başka kanallara kayıyor.
  4. **Yetim Satırlar:** `deleteProfileAndData` (`database.ts:195-204`) `favorites`, `watch_progress` ve `downloads` tablolarını temizlemiyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Kullanıcının Face ID ile kilitlediği/gizlediği yetişkin veya özel kategoriler Film/Dizi sekmelerinde ve Arama'da kilitsiz açılıyor; M3U yenilemesinde favoriler bozuluyor.
- **Çözüm Yönü:** SQLite sorgularına `profile_id`, `is_hidden = 0` ve kilidi açılmamış `is_locked = 0` filtrelerini zorunlu ekleyin; M3U için URL/tvg-id tabanlı deterministik hash ID kullanın.

### [C-11] Çevrimdışı İndirme Yöneticisi: HTTP Hatalarını `'done'` Sayıyor, Kapanınca Kalıcı Takılıyor & Pause/Resume UI Yok
- **Dosya / Sembol:** `src/services/downloadManager.ts:15-87`, `app/(tabs)/downloads.tsx:27-99`, `app/detail.tsx:118-134, 222`, `src/store/usePrismStore.ts:108, 221-224`
- **Kök Neden:**
  1. `startOfflineDownload` (`40-50`) `result?.status` HTTP durum kodunu kontrol etmiyor; `403`/`404`/`503` HTML hata sayfasını `.mp4` olarak kaydedip `status: 'done', progress: 1` işaretliyor.
  2. `activeTasks` yalnızca RAM'de; `resumableData` ve ara ilerleme SQLite'a yazılmıyor. iOS uygulamayı kapattığında SQLite'taki `status: 'downloading'` satırları bir sonraki açılışta sonsuza dek `"İndiriliyor %0"` olarak kalıyor (`downloads.tsx:82-84` `'paused'` ve `'error'` durumlarını bile `"İndiriliyor"` gösteriyor).
  3. `pauseOfflineDownload` ölü kod, `sizeLabel` indirme bitince güncellenmiyor, `getFreeDiskStorageAsync()` kontrolü yok, çift dokunmada aynı dosyaya paralel indirme başlıyor ve `.m3u8` akışlar sadece metin manifesti indiriyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Arka planda kesilen film indirmeleri kalıcı olarak bozulur, devam ettirme/yeniden deneme butonu yoktur ve hatalı linkler "indirildi" görünür.
- **Çözüm Yönü:** HTTP `200..299` doğrulaması yapın, `savable()` + ilerlemeyi SQLite'a yazın, açılışta yarım kalan işleri `'paused'`'a çekip Devam Et / Yeniden Dene aksiyonları sunun ve `.m3u8` için uyarı/engelleme ekleyin.

### [C-12] `.prismbackup` Geri Yükleme Favorileri, Geçmişi, Kategori Bayraklarını ve `yadif2xEnabled`'ı Siliyor
- **Dosya / Sembol:** `src/services/backupService.ts:7-69`, `app/settings.tsx:124-153`, `src/db/database.ts:508-520`
- **Kök Neden:**
  1. `importPrismBackup` (`backupService.ts:63-68`) yalnızca `parsed.profiles` + kimlik bilgilerini kaydediyor; dosyada yer alan `favorites`, `watchProgress`, `hiddenCategoryIds` ve `lockedCategoryIds` dizilerini **tamamen yoksayıyor**. `settings.tsx:144-146` ayrıca `yadif2xEnabled` tercihini geri yüklemeyi unutuyor (`liveFormat` ise yedekte hiç yok).
  2. Dışa aktarmada `listWatchProgress()` (`database.ts:511`) `LIMIT 50` ile kesiliyor ve kategori bayrakları yalnızca aktif profilin React state'inden (`cats`) okunuyor.
  3. Tüm IPTV kullanıcı adı, şifre, MAC adresi ve OpenSubtitles API anahtarı şifresiz düz JSON olarak `cacheDirectory`'ye yazılıp paylaşım sonrası silinmiyor.
- **iPhone 16 Pro / iOS 26 Etkisi:** Sideloadly 7 günlük yeniden imzalama veya cihaz değişimi sonrası `.prismbackup` geri yükleyen kullanıcı yalnızca hesap bilgilerini alır; tüm favorileri, izleme geçmişi ve Face ID kilitleri kaybolur.
- **Çözüm Yönü:** Tüm koleksiyonları tek bir SQLite transaction içinde şema doğrulamasıyla geri yükleyin, `LIMIT 50` sınırını kaldırın, profil seçip otomatik senkronizasyon önerin ve geçici önbellek dosyasını paylaşım sonrası temizleyin.

---

## 3. Yüksek Önemli Bulgular (High — 14 Bulgu)

### [H-01] Landscape Modda Dynamic Island Çakışması & 393/402pt Portre HUD Taşması
- **Dosya / Sembol:** `app/player.tsx:217, 228-235, 273-308, 329, 399, 412-422`
- **Kök Neden:** `styles.hudOverlay` yalnızca `insets.top` ve `insets.bottom` alıyor; yatayda sabit `paddingHorizontal: 14` kullanıp `insets.left` ve `insets.right` (~59–62pt Dynamic Island) değerlerini yoksayıyor. `lockedPillWrap` (`left: 16`) ve sağ çekmeceler (`right: 12`) de safe-area dışında kalıyor. Portrede ise `bottomCapsule` içindeki ~352px kontrol grubu 393/402pt ekranda dar kapsül alanına sığmayıp sıkışıyor/taşıyor.
- **Etki:** iPhone 16 Pro yatayda Geri, `60 FPS`, `2x2` ve çekmece kapatma butonları Dynamic Island / yuvarlatılmış köşe altında kalıyor.

### [H-02] `VLCMediaPlayer.stop()` Ana Thread'i Bloke Ediyor & `AsyncFunction` / Delegate Thread Yarışları
- **Dosya / Sembol:** `modules/prism-vlc/ios/PrismVlcView.swift:38-41, 110-120, 176-242`, `modules/prism-vlc/ios/PrismVlcModule.swift:50-56`
- **Kök Neden:** `stopPlayer()` (`lines 176-183`) `p.stop()` çağrısını UI main thread üzerinde senkron yapıyor; takılan bir IPTV TCP soketinde LibVLC thread'i kapanana kadar UI 5–20 saniye donabilir (`0x8badf00d` watchdog crash riski). `AsyncFunction("seekTo")` ve `takeSnapshot` `.runOnQueue(.main)` kullanmıyor; `Int32(max(0, seconds * 1000.0))` `NaN`/`Infinity` gelirse fatal crash atar; `deinit` yok. Ayrıca `emitTracksIfReady()` ses veya altyazıdan ilki gelince `hasReportedTracks = true` yapıp sonraki izleri (harici `.srt` dahil) JS'e göndermiyor ve `player.tsx:54-56` zapping sırasında eski `audioIdx`/`subIdx` durumunu sıfırlamıyor.

### [H-03] `expo-keep-awake` Eksik — Video İzlerken iPhone Ekranı Kararıp Kilitleniyor
- **Dosya / Sembol:** `package.json:12-40`, `app/player.tsx`, `app/multiview.tsx`, `modules/prism-vlc/ios/PrismVlcView.swift`
- **Kök Neden:** Ne `expo-keep-awake` paketi kurulu ne de `UIApplication.shared.isIdleTimerDisabled` yönetiliyor. Canlı TV veya `VLCKit` filmi izlerken sistem Otomatik Kilit süresi dolunca ekran kapanır.

### [H-04] `database.ts:636` `engineHint` Ezmesi `streamRouter.ts`'i Bozuyor & `liveFormat` Ayarı Etkisiz
- **Dosya / Sembol:** `src/db/database.ts:636`, `src/services/streamRouter.ts:11-32`, `app/settings.tsx:206-223`, `src/providers/xtreamAdapter.ts:134`
- **Kök Neden:** `mapStreamRow` `.mkv`/`.ts`/`.avi` dışındaki tüm SQLite kayıtlarına `engineHint: 'AVPlayer'` atıyor; `streamRouter.ts:14` bunu ilk sırada döndürdüğü için `rtsp://`, `rtmp://`, `.flv`, `.m2ts` ve Stalker kuralları hiç çalışmıyor. Ayrıca Ayarlar'daki `MPEG-TS <-> HLS .m3u8` seçimi mevcut SQLite `stream_url` kayıtlarını güncellemediği için yeniden senkronizasyon yapılmadıkça etkisiz kalıyor.

### [H-05] `PrismVlcView`'da Picture-in-Picture (PiP), En-Boy Oranı (`aspectRatio`/`crop`) ve AirPlay Eksik
- **Dosya / Sembol:** `modules/prism-vlc/ios/PrismVlcView.swift:1-243`, `app/player.tsx:152-203`
- **Kök Neden:** Varsayılan `liveFormat: 'ts'`, tüm `.mkv`/`.avi` VOD, Stalker ve offline indirmeler `VLCKit` üzerinde açılır ve `PrismVlcView` düz bir `UIView` kullandığı için PiP, `videoAspectRatio`/`videoCropGeometry` (19.5:9 ekranda 4:3 veya 21:9 kırpma/doldurma) ve `AVRoutePickerView` (AirPlay) desteklemez.

### [H-06] `PlayerScreen` Eksik VOD Seekbar/Süre, Sıkışmış Boş Ekran, Stale `activePlaylist` & `activeEpisodeQueue` Kullanılmıyor
- **Dosya / Sembol:** `app/player.tsx:56-59, 99-109, 125-138, 245, 258, 273-325`, `src/store/usePrismStore.ts:33, 154-164`
- **Kök Neden:** Oynatıcıda ilerleme kaydırıcısı (scrubber), `geçen/toplam` süre metni, buffering göstergesi ve HUD otomatik gizleme süresi yok; canlı yayında `-10s/+10s` butonları gösteriliyor; `!nowPlaying` ekranında geri/kapat butonu yok (fullScreenModal içinde kilitlenme); `setNowPlaying` içinde `opts?.playlist ?? s.activePlaylist` yapıldığı için Canlı TV'den sonra Film açılınca eski canlı kanal listesi Film zapping çekmecesine sızıyor (ve 80 kanalla kesiliyor); `detail.tsx`'in doldurduğu `activeEpisodeQueue` hiç okunmuyor; motor değiştirirken oynatma zamanı `0:00`'a sıfırlanıyor.

### [H-07] `MultiviewScreen`: `multiviewIds` Ölü State, Ses Susturma Yarışı, 4x CPU `yadif2x` ve Bağlantı Limiti Riski
- **Dosya / Sembol:** `app/multiview.tsx:16-47, 90-133, 148-152`, `modules/prism-vlc/ios/PrismVlcView.swift:83-86, 162`, `src/store/usePrismStore.ts:39, 231`
- **Kök Neden:** `multiviewIds` store'da var ama `multiview.tsx` bunu yoksayıp her zaman SQLite'taki ilk 4 kanalı açıyor (kanal seçici yok). `PrismVlcView` `isMuted`'ı `play()` öncesinde atadığı için LibVLC ses birimi hazır olmadan susturma tutmayabiliyor. 4 karede birden `yadif2x` CPU filtresi çalıştırmak iPhone 16 Pro'yu ısıtır ve hesap `maxConnections` sınırını aşar. Her karede `onLoad`/`onError` göstergesi olmadığı için hata alan yayın sessiz siyah kutu olarak kalır.

### [H-08] 120Hz Scroll Takılması & Ağ Fırtınası: `FlashList` `renderItem` İçinde EPG Fetch + Sayfalama Yarışı
- **Dosya / Sembol:** `app/(tabs)/index.tsx:58-101, 123-128, 267-279`, `app/(tabs)/movies.tsx:41-69`, `app/(tabs)/series.tsx:39-67`, `src/providers/xtreamAdapter.ts:215-249`
- **Kök Neden:** `renderChannel` render sırasında ilk 18 kanal için paralel `fetchXtreamShortEpg` ateşleyip her yanıtla `setEpgCache` tetikliyor (`renderChannel` yeniden oluşuyor, $O(N)$ `channels.indexOf` ve $O(F)$ `favorites.includes` çalışıyor); `epgInFlight` hata durumunda temizlenmediğinden başarısız kanallar oturum boyunca EPG alamıyor, 18. sıradan sonraki kanallar ise hiç EPG almıyor. Ayrıca tüm `FlashList` ekranlarında `onEndReached` ref kilidi ve `requestSeqRef` olmadığı için 120Hz hızlı kaydırmada aynı `offset` iki kez çekilip yinelenen satırlar/anahtar çakışmaları oluşuyor.

### [H-09] Kırık Navigasyon Yığını (`router.replace` Geçmişi Siliyor & `Settings -> Onboarding` Çift `(tabs)` Açıyor)
- **Dosya / Sembol:** `app/_layout.tsx:40-61`, `app/detail.tsx:151, 209`, `app/search.tsx:78-80`, `app/settings.tsx:195`, `app/onboarding.tsx:56-60`
- **Kök Neden:** `detail` ve `search` oynatıcıya geçerken `router.replace('/player')` kullandığından dizi bölüm listesi veya arama sonuçları geçmişten silinir; geri tuşu kullanıcıyı en başa atar. `settings.tsx` içinden `router.push('/onboarding')` açılıp tamamlanınca `router.replace('/(tabs)')` çalıştığı için `(tabs) -> settings [modal] -> (tabs)` şeklinde çift sekme yığını oluşur.

### [H-10] iOS 26 Liquid Glass (`expo-glass-effect`) HIG ve Render Kusurları
- **Dosya / Sembol:** `src/components/LiquidGlassSurface.tsx:25-75`, `src/components/SpatialSplitDock.tsx:33-109`, `src/components/SpatialBackdrop.tsx:5-25`, `app/(tabs)/*.tsx`, `app/player.tsx:254, 273, 307, 329, 410`, `app/detail.tsx:165`
- **Kök Neden:** (1) `SpatialBackdrop` ana sekmelerde (`index`, `movies`, `series`) yok; `#05060B` düz siyah üstünde cam kapsüller donuk gri kalıyor. (2) `player.tsx:307, 329` `GlassView` içine doğrudan `<ScrollView>` koyuyor (HIG ve `expo-liquid-glass` tarafından compositor/okunabilirlik nedeniyle yasaklı). (3) `fpsPillOn` `GlassView`'a `tintColor` yerine `backgroundColor` veriyor. (4) `SpatialSplitDock` çoklu butonları tek `interactive` `GlassView` içine alıyor, `GlassContainer` hiç kullanılmıyor. (5) `LiquidGlassSurface` her montajda `ReduceTransparency`'yi asenkron sorguladığı için ekranda kısa cam->katı flaş oluşuyor. (6) Parlak video/poster üstünde adaptif scrim yok.

### [H-11] `getDatabase()` Cold-Start Eşzamanlılık Yarışı (`SQLITE_BUSY` Riski)
- **Dosya / Sembol:** `src/db/database.ts:12-16, 109-110`, `src/store/usePrismStore.ts:104-115, 134-136`
- **Kök Neden:** `dbInstance` `openDatabaseAsync` ve `execAsync` bittikten *sonra* atanıyor. Açılışta `hydrate()` 9 SQLite fonksiyonunu `Promise.all` ile aynı anda çağırdığı için 9 paralel `openDatabaseAsync` + DDL `execAsync` yarışıyor (`busy_timeout` da ayarlı değil). Hata yakalanıp yutulursa `profiles: []` kalır ve mevcut kullanıcı Onboarding ekranına atılır.

### [H-12] FTS5 Arama `AND`/`OR`/`NOT` ve Noktalama İşaretlerinde Çöküyor, Türkçe `İ/ı` Eşleşmiyor
- **Dosya / Sembol:** `src/db/database.ts:75-80, 458-476` (`streams_fts`, `searchStreamsFTS`), `app/search.tsx:30-38`
- **Kök Neden:** `searchStreamsFTS` yalnızca `/['"*():^-]/g` temizleyip kelimelere `*` ekliyor. `"Law AND Order"`, `"OR"`, `"C++"`, `"S.W.A.T."`, `"AT&T"`, `"%99"` gibi aramalar FTS5 syntax hatası fırlatıyor ve `search.tsx:33`'te `catch` bloğu olmadığı için yakalanmamış Promise hatası oluşuyor. Ayrıca `unicode61` tokenizer Türkçe `İ` (`U+0130` -> `i\u0307`) ve `ı` (`U+0131`) normalizasyonu yapmıyor.

### [H-13] Xtream & Stalker İstemci Eksikleri: Timeout Yok, 6 Payload RAM Zirvesi, Base64 Başlık Bozulması & Stalker VOD/Sayfalama Eksikliği
- **Dosya / Sembol:** `src/providers/xtreamAdapter.ts:12-46, 97-212, 233-245`, `src/providers/stalkerAdapter.ts:10-49, 63-102`
- **Kök Neden:**
  1. **Xtream:** `fetchJson` (`AbortController` timeout/retry/iptal yok), 6 büyük JSON aynı anda bellekte tutuluyor (`OOM` riski), `normalizeBaseUrl` yapıştırılan `/player_api.php` veya `/get.php` yollarını temizlemiyor, `decodeMaybeBase64` `"UEFA"` -> `"PA@"` veya `"News"` -> `"5,"` gibi 4/8 karakterli boşluksuz düz ASCII başlıkları Base64 sanıp bozuyor (`fatal: false`), dizi `streamUrl` alanı sahte/oynatılamaz URL tutuyor.
  2. **Stalker:** Yalnızca `type=itv` (`get_all_channels`) çekiliyor; VOD ve Series sekmeleri tamamen boş kalıyor, `get_ordered_list` sayfalaması yok, HTTP status / string `js` hata kontrolü yok, token yenileme (`401`) yok, MAC format doğrulaması yok.

### [H-14] M3U `#EXTINF` Virgül Kesmesi, `#EXTVLCOPT` Kaybı, Sızan Grup Adı & Profil Değişimi Stale State
- **Dosya / Sembol:** `src/providers/m3uAdapter.ts:3-7, 27, 36-49, 81-84`, `app/(tabs)/index.tsx:43, 48-49`, `movies.tsx:28`, `series.tsx:28`, `app/detail.tsx:41, 58-75`
- **Kök Neden:**
  1. `m3uAdapter.ts:40` `lastIndexOf(',')` kullandığı için virgül içeren isimler (`Once Upon a Time, in Hollywood`) kesiliyor; tek tırnaklı/tırnaksız attribute'lar okunmuyor; `#EXTVLCOPT:http-user-agent`/`http-referrer`, `#KODIPROP` ve `#EXTGRP` atılıyor; `currentGroup` ve atlanan akışların metadata'sı sıfırlanmadığından sonraki kanala sızıyor.
  2. Profil değiştirildiğinde sekmelerdeki `selectedCat` ve `epgCache` sıfırlanmıyor; eski profilin kategori ID'si ile yeni profil sorgulanıp boş ekran üretiliyor.

---

## 4. Orta ve Düşük Önemli Bulgular (Medium — 14, Low — 2)

| ID | Önem | Başlık & Kök Neden | Dosya / Satır |
|---|---|---|---|
| **M-01** | **Orta** | **Kategori Listesi 60/80 Kesmesi:** `getAllCategoriesForProfile` `kind ASC` (`live < movie < series`) sıraladığı ve UI `.slice(0, 60/80)` yaptığı için >60 canlı kategorili listelerde **hiçbir Film/Dizi kategorisi** seçilemiyor/gizlenemiyor/kilitlenemiyor. | `app/onboarding.tsx:357`, `app/settings.tsx:252`, `src/db/database.ts:340` |
| **M-02** | **Orta** | **Soğuk Başlangıçta Portre Kilidi Yok:** `app.config.ts:8` `orientation: 'default'` olduğu ve kilit ilk kez Player kapanışında konduğu için uygulama açılışta yan yatabiliyor. | `app.config.ts:8`, `app/player.tsx:74-77`, `app/multiview.tsx:29-45` |
| **M-03** | **Orta** | **Hatalı `smoothMotion` & Zorunlu CPU `yadif2x`:** `--clock-jitter=0` A/V takılması yaratıyor; `cinema120` ile `smooth60` aynı boolean'a indirgenmiş; `yadif2xEnabled` varsayılan `true` olduğu için progressive 24fps filmler bile CPU'da deinterlace ediliyor. | `PrismVlcView.swift:57-71, 140-160`, `app/player.tsx:168-169`, `usePrismStore.ts:96-97` |
| **M-04** | **Orta** | **Türkçe Altyazı Kodlaması & OpenSubtitles Tuzakları:** `--subsdec-encoding` ayarlı değil (Windows-1254 `.srt` bozuk çıkar); API anahtarı yokken sahte "%99 Uyumlu (Demo)" sonuçları gösterilip tıklayınca hata veriliyor; dizi sorgusu `"Adı · S1 B2"` formatı yüzünden eşleşmiyor. | `PrismVlcView.swift:131-150`, `src/services/openSubtitles.ts:11-30`, `app/player.tsx:111-138` |
| **M-05** | **Orta** | **M3U Sınıflandırma & Yerel Dosya Yenileme Hatası:** `detectKind` `"vod"` alt dizesiyle canlı kanalı film sanıyor (`SxxExx` kontrolü yok); içe aktarılan yerel `.m3u` `serverUrl: asset.name` kaydettiği için Settings'te "Yenile" deyince `fetch` patlıyor. | `src/providers/m3uAdapter.ts:9-16`, `app/onboarding.tsx:85-94`, `app/settings.tsx:78` |
| **M-06** | **Orta** | **SQLite Migrasyon & İndeks Eksikleri:** `PRAGMA user_version` yok; `getStreamsPage` `ORDER BY` olmadan `OFFSET` kullandığından sayfa sınırlarında öğe atlıyor/tekrarlıyor; `category_id` tekil indeksi yok. | `src/db/database.ts:17-108, 313, 419-448` |
| **M-07** | **Orta** | **Movies Empty State, Film/Dizi Favori Sekmesi & Odak Yenilemesi Yok:** `movies.tsx` boş liste mesajı göstermiyor, Film/Dizi "Favoriler" filtresi yok ve "İzlemeye Devam Et" `useFocusEffect` ile güncellenmiyor. | `app/(tabs)/movies.tsx:35-39, 82-170`, `app/(tabs)/series.tsx:80-147` |
| **M-08** | **Orta** | **Settings / Search / Detail SafeArea & Klavye Çakışması:** `useSafeAreaInsets()` kullanılmamış; `Settings` altındaki OpenSubtitles input'u klavye altında kalıyor; `height: 34` segmented buton etiketleri kesiliyor. | `app/settings.tsx:155-327`, `app/search.tsx:42-108`, `app/detail.tsx:164, 286` |
| **M-09** | **Orta** | **`SpatialSplitDock` `router.replace` & `Downloads` Ayarlar Erişimi:** Tab geçişi `router.replace` ile scroll state'ini sıfırlayabiliyor; `downloads.tsx` başlığında Ayarlar ikonu yok. | `src/components/SpatialSplitDock.tsx:73-83`, `app/(tabs)/downloads.tsx:27` |
| **M-10** | **Orta** | **Files Uygulaması Entegrasyonu Yok:** `.ipa` `Info.plist`'te `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace` ve `.prismbackup`/`.m3u` için `CFBundleDocumentTypes` eksik. | `app.config.ts:21-31`, `src/services/backupService.ts:30-42` |
| **M-11** | **Orta** | **CI Tekrarlanabilirliği & Swift 6 Riski:** `package-lock.json` yok + CI `expo install --fix` çalıştırıyor; `xcodebuild` çelişkili signing flag'leri geçiriyor; `PrismVlc.podspec` Swift 5.9'da sabit (Swift 6 `@MainActor` hatalarını gizliyor); kullanılmayan `'fetch'` arka plan modu açık. | `.github/workflows/build-sideloadly-ipa.yml:31-62`, `PrismVlc.podspec:9`, `app.config.ts:29` |
| **M-12** | **Orta** | **`takeSnapshot` Ölü Kod & Her Zaman `false`:** `saveVideoSnapshot` asenkron dosya yazar, aynı satırda `fileExists` senkron kontrol edildiği için her zaman `false` döner. | `PrismVlcView.swift:116-120`, `src/db/database.ts:478-481` |
| **M-13** | **Orta** | **İndirmeler Depolama Çubuğu & Sahte Etiket:** `downloads.tsx:39` disk boyutunu değil `downloads.length * 10%` değerini gösteriyor; `sizeLabel` indirme bitince güncellenmiyor. | `app/(tabs)/downloads.tsx:39`, `app/detail.tsx:128` |
| **M-14** | **Orta** | **Multiview Grid Yuvarlama & Durum Geri Bildirimi Yok:** `width: '49%'` + `height: '48.5%'` + `gap: 8` 314pt yatay yükseklikte taşma sınırında; karelerde yükleniyor/hata overlay'i yok. | `app/multiview.tsx:90-152` |
| **L-01** | **Düşük** | **Offline `.mp4` İçin Gereksiz `VLCKit` & Erişilebilirlik/Tipografi:** İndirilen `.mp4`/`.m4v` dosyaları PiP ve pil tasarruflu `AVPlayer` yerine `VLCKit`'e zorlanıyor; ikon butonlarında `accessibilityLabel` yok; `10px–10.5px` etiketler Apple HIG `11pt` altında ve `LIVE`/`VOD` İngilizce terimleri Türkçe arayüze karışıyor. | `app/(tabs)/downloads.tsx:68`, `SpatialSplitDock.tsx:131`, `movies.tsx:206`, `player.tsx:408, 425`, `detail.tsx:197, 291`, `settings.tsx:257` |
| **L-02** | **Düşük** | **`strict: true` Altında Yaygın `any` & Tip Sapması:** SQLite ve adapter sorguları `any` dönüyor; `StreamItem.durationLabel` (`detail.tsx:116`) DB'de hiç olmadığı için hep `undefined`. | `src/db/database.ts`, `src/providers/*.ts`, `src/types/iptv.ts:43-67` |

---

## 5. Önceliklendirilmiş İyileştirme Yol Haritası (v2.1 Remediation Roadmap)

### Faz 1 — Oynatma ve Veri Kaybı Engelleyicileri (Hemen Yapılmalı)
1. **Native `PrismVlc` Düzeltmeleri:** `AVAudioSession (.playback)` + kesinti/kulaklık observer'ları (`C-01`), `hasEmittedLoad` + `didInitialSeekRef` (`C-02`), `OnViewDidUpdateProps` ile prop sırası yarışının çözümü (`C-03`), `stop()`'un arka plan seri kuyruğuna alınması + `AsyncFunction` `.runOnQueue(.main)` + `isFinite` koruması (`H-02`), `expo-keep-awake` (`H-03`).
2. **Stalker & `AVPlayer` Tamiratı:** `resolveStalkerPlayLink` + session/token yöneticisi ve `httpHeaders` aktarımını bağlayın (`C-07`); `avPlayer` `statusChange`/`timeUpdate`/`playToEnd` dinleyicilerini ve gerçek `AVPlayer <-> VLCKit` fallback'ini ekleyin (`C-04`); `database.ts:636` `engineHint` ezmesini kaldırıp dinamik `liveFormat` uygulayın (`H-04`).
3. **Veri Güvenliği & Senkronizasyon:** `xtreamAdapter` `.catch(() => [])` yutmasını ve timeout eksikliğini giderin (`C-08`, `H-13`); M3U'yu chunked stream parser + deterministik hash ID'ye geçirin (`C-09`, `C-10`); `getDatabase()` tekil Promise kilidi (`H-11`) ve FTS5 token tırnaklama + Türkçe `İ/ı` normalizasyonu ekleyin (`H-12`).
4. **Gizlilik, Yedekleme & İndirme:** Face ID kilidini ve `profile_id` izolasyonunu `Movies`/`Series`/`Search`/`ContinueWatching` SQLite sorgularına ekleyin (`C-10`); `.prismbackup` import'una favori/geçmiş/kategori/pref geri yüklemesini ekleyin (`C-12`); `downloadManager` HTTP 2xx doğrulaması ve kalıcı durum kurtarma ekleyin (`C-11`).

### Faz 2 — iPhone 16 Pro / iOS 26 UX, Navigasyon ve Performans
5. **Ekran & Navigasyon Temizliği:** `SpatialSplitDock` hayalet mini-player'ı kapatırken temizleyin (`C-05`); `Player -> Multiview` çift oynatıcı/yön yarışını çözün (`C-06`); `player.tsx`'e `insets.left`/`insets.right`, portre responsive HUD, VOD seekbar/süre ve `activeEpisodeQueue` sonraki bölüm desteği ekleyin (`H-01`, `H-06`); `router.replace` stack kırılmalarını düzeltin (`H-09`).
6. **120Hz & Liquid Glass Cila:** `LiveTabScreen` EPG çağrısını `renderItem`'dan çıkarıp `onViewableItemsChanged` içine taşıyın ve ref tabanlı sayfalama ekleyin (`H-08`); ana sekmelere `SpatialBackdrop` koyup `ScrollView`-in-`GlassView` ve `ReduceTransparency` flaşını düzeltin (`H-10`); kategori listelerindeki 60/80 kesmesini kaldırıp soğuk başlangıçta portre kilitleyin (`M-01`, `M-02`).

### Faz 3 — Sağlamlaştırma ve Sideloadly Paketleme
7. **Paketleme & Kalite:** `Multiview` için kanal seçici (`multiviewIds`) + `maxConnections` uyarısı + `yadif2x` kapatma (`H-07`), `--clock-jitter=0` kaldırma (`M-03`), Türkçe Windows-1254 altyazı düzeltmesi (`M-04`), `UIFileSharingEnabled`/`CFBundleDocumentTypes` ekleme (`M-10`) ve `package-lock.json` ile deterministik CI kurulumu (`M-11`).
