# PrismTV — iPhone 16 Pro (iOS 26 Spatial Aurora Liquid Glass IPTV)

Kişisel kullanıma özel, reklamsız, **Spatial Aurora (iOS 26 Liquid Glass)** tasarımlı ve **Çift Motorlu (`AVPlayer` + `MobileVLCKit` `Yadif 2x` 50/60 FPS)** IPTV oynatıcısı.

## Özellikler
- **Evrensel Kaynak Desteği:** Xtream Codes API, M3U/M3U8 (URL/Dosya) ve Stalker Portal (MAC)
- **Çift Motorlu 60 FPS Oynatıcı:**
  - `AVPlayer` (`expo-video`): HLS/MP4 için düşük pil tüketimi, iOS Picture-in-Picture ve AirPlay
  - `MobileVLCKit` (Yerel Swift Modülü): `.mkv`, `.ts`, `AC3/DTS` çözme ve **`Yadif 2x` 50/60 FPS** donanımsal tarama + Dizi/Film için **Akıcı 60 FPS / Sinema 120Hz** modu
- **Spatial Aurora Arayüzü:** WWDC25 iOS 26 ayrık kapsül + arama küresi, canlı EPG kartları, 2'li / 4'lü (2x2) Multiview
- **SQLite FTS5 Arama & Gizlilik:** Yabancı ülke kategorisi gizleme, Face ID kategori kilidi, çevrimdışı indirme, OpenSubtitles Türkçe altyazı ve `.prismbackup` iCloud Drive yedekleme
- **Sideloadly Uyumlu Otomatik `.ipa` Üretimi:** GitHub Actions üzerinden ücretsiz `macos-15` derleyicisiyle imzasız `PrismTV-unsigned.ipa` çıktısı (sabit `com.karab.prismtv` Bundle ID sayesinde haftalık yenilemede veriler silinmez).

## Derleme (.ipa)
1. GitHub'da **Actions** sekmesine girin.
2. **Build Unsigned PrismTV IPA (Sideloadly)** iş akışını çalıştırın (veya `main` dalına push yapın).
3. Derleme bittiğinde **Artifacts** altından `PrismTV-unsigned-ipa` arşivini indirip içindeki `.ipa` dosyasını **Sideloadly** ile iPhone 16 Pro cihazınıza kurun.
