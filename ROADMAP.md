# PrismTV v2.0 — Durum & Kalan Yol Haritası

## ✅ Tamamlanan Çekirdek (v2.0)
- **Uygulama İkonu:** İkon 1 (*Optical Prism*, `1024×1024` 24-bit RGB PNG, `assets/icon.png`).
- **Xcode 26 / iOS 26 SDK Derleme Hattı:** GitHub Actions `macos-26` + Xcode 26 ile gerçek donanımsal iOS 26 Liquid Glass desteği.
- **Sıfır Sahte Veri + Gerçek İlk Açılış Sihirbazı (`app/onboarding.tsx`):** Xtream Codes API (`verifyXtreamAccount`), M3U Link / Dosya (`.m3u` DocumentPicker), Stalker MAC + kurulum sonrası **Akıllı TR & Spor Ülke Filtresi**.
- **60.000+ İçerik Yüksek Hızlı SQLite + FTS5 Motoru (`src/db/database.ts`):** 200'lü çoklu satır `INSERT` paketleri ve tek sorguluk `INSERT ... SELECT` FTS5 indeksleme.
- **Gerçek Sayfalı Ekranlar (`@shopify/flash-list`):** Canlı TV (gerçek `get_short_epg` + Favoriler + Face ID kilitli kategori), Filmler (`İzlemeye Devam Et` + 3 sütunlu poster), Diziler (3 sütunlu poster), Arşiv/İndirilenler, FTS5 Arama.
- **Gerçek Detay & Oynatıcı:** Film `get_vod_info`, Dizi `get_series_info` gerçek sezon/bölüm ağacı, izleme pozisyonu kaydı (`watch_progress`), `MobileVLCKit` `Yadif 2x` (50/60 FPS) + gömülü ses/altyazı izi seçimi + OpenSubtitles `.srt`, `AVPlayer` PiP, ve gerçek kanallardan 2'li / 4'lü Multiview.
- **Temiz `LiquidGlassSurface.tsx`:** `BlurView` içindeki `height: '100%'` ezilme hatası giderildi; native `GlassView` üzerindeki yapay kenarlıklar temizlendi.

## 🔜 Sonraki Oturum İçin Opsiyonel Geliştirmeler (v2.1)
- [ ] Expo Router `NativeTabs` (`expo-router/unstable-native-tabs`) tam sistem alt bar geçişi (iOS 26 üzerinde test edilerek).
- [ ] Tam ekran **XMLTV Izgara EPG Zaman Çizelgesi** (tüm gün program rehberi).
- [ ] Dizi bölümü bitince sonraki bölüme otomatik geçiş (countdown toast).
- [ ] Multiview içinde her pencere için ayrı kanal seçici modalı.
- [ ] Oynatıcıda sol/sağ parmak kaydırma ile parlaklık/ses ayarı (`Gesture.Pan()`).
