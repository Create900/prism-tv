# PrismTV v3.0 Ultimate — Product Requirements Document (PRD_V3)

Bu belge, `PrismTV` projesine mevcut **Stitch + iOS 26 Liquid Glass (Dark Prism & Spectral Crystal)** tasarım dilini hiç bozmadan eklenecek **17 üst düzey özelliği** ve 5 uygulama görevini tanımlar.

---

## Görev Listesi

- [x] **Görev V3-1 (Native Motor: Anti-Freeze Buffer, Zoomsuz Stretch, Yükleniyor Fix, Hız Kontrolü & Nerd Stats):**
  1) **Zoomsuz Stretch ("Tam Doldur") Modu (`PrismVlcView.swift` & `PrismVlcModule.swift` & `player.tsx`):** Görüntüyü hiç kırpmadan iPhone 16 Pro ekranına sıfıra sıfır yayan `stretch` ("Tam Doldur") modunu (`scaleFactor = 0` + dinamik `bounds` `videoAspectRatio` + `layoutSubviews` güncellemesi; `AVPlayer` için `contentFit="fill"`) ekle ve seçimi `usePrismStore`'da kalıcı tut.
  2) **Asılı Kalan "Yükleniyor" Simgesi Kesin Çözümü:** Video oynarken asılı kalan "Yükleniyor" simgesini kesin çöz: VLC `.playing` veya `mediaPlayerTimeChanged` (`currentTime` ilerlediğinde) ya da `AVPlayer` `timeUpdate` geldiğinde `isBuffering` anında `false` olsun; saniye akarken sahte buffering spinner'ı gösterme.
  3) **1080p Donma Önleyici Tampon (Anti-Freeze Buffer):** Varsayılan `network-caching`/`live-caching` değerini `4000ms` yap; `settings.tsx`'e `"Akış Tamponu: Hızlı (1.5sn) / Dengeli (4sn) / Maksimum Kararlılık (7sn)"` seçicisi ekle, `:http-reconnect` aktif et.
  4) **Oynatma Hızı Kontrolü (`playbackRate`):** Oynatma hızı (`0.5x, 1.0x, 1.25x, 1.5x, 2.0x`) desteğini hem `PrismVlcView` (`mediaPlayer.rate`) hem `AVPlayer` (`avPlayer.playbackRate`) için native bağla.
  5) **Gerçek Zamanlı Yayın Teşhis Rozeti (Nerd Stats):** `PrismVlcView` içinden video çözünürlüğü (`videoSize`), aktif motor (`VLCKit` / `AVPlayer`), tahmini bitrate (`media.statistics`), FPS ve düşen kare (`lostPictures`) verisini JS tarafına iletip oynatıcıda isteğe bağlı açılan şık bir Liquid Glass bilgi kartında göster.

- [x] **Görev V3-2 (Kompakt Oynatıcı HUD, Kaydırma Hareketleri, 2x Basılı Tutma, Ekran Kilidi, Uyku Zamanlayıcısı & Oto-Sonraki Bölüm):**
  1) **Kompakt Oynatıcı HUD (`player.tsx`):** Aşırı geniş üst/alt barları daralt: Alt konsolu ortalanmış (`maxWidth: 500` / `%84`, ferah yan boşluklar + Dynamic Island korumalı) incecik bir iOS 26 Liquid Glass kapsül yap, üst butonları `36x36` minimal boyuta çek.
  2) **Dokunmatik Kaydırma & 2x Basılı Tutma Hareketleri (`expo-brightness` + sistem uyumlu parlaklık/ses):** Tam ekranda sol yarıda dikey kaydırma ekran parlaklığını, sağ yarıda dikey kaydırma sesi şık bir cam HUD göstergesiyle ayarlasın; sol çift tık `-10sn`, sağ çift tık `+10sn` sarsın; ekrana uzun basılı tutulduğunda parmak çekilene kadar **`2x Hızda`** oynatsın (üstte küçük `2x >>` cam hapı görünsün).
  3) **Yanlış Dokunma Kilidi (Ekran Kilidi 🔒):** Basıldığında tüm HUD butonlarını ve hareketleri gizleyip sadece tek bir küçük kilit açma kapsülü bıraksın.
  4) **Uyku Zamanlayıcısı (🌙):** `15 dk / 30 dk / 60 dk / Bölüm Sonunda` yayını otomatik durdurup oynatıcıdan güvenli çıkan sayaç ekle.
  5) **Otomatik Sonraki Bölüm Geçişi:** Dizilerde bitime 15 sn kala sağ altta **"Sonraki Bölüm (5..4..3)"** geri sayımlı otomatik geçiş kapsülü ekle (hem online hem çevrimdışı indirilmiş sonraki bölüm için çalışsın).

- [x] **Görev V3-3 (Arşiv Kaldığı Yerden Devam, Sezon Toplu İndirme/Oto-Silme & Otomatik Yerel Yedek):**
  1) **Arşiv Kaldığı Yerden Devam (`downloads.tsx`):** İndirilen öğelerin `streamId` değerleri için SQLite `watch_progress` kayıtlarını çek; kartlarda izleme çubuğu + kalan dakikayı göster ve tıklanınca `{ seekSec: savedPositionSec }` ile tam kaldığı saniyeden başlat (online yarım bırakılıp indirilen film dahil!).
  2) **Toplu İndirme & Akıllı Temizlik (`detail.tsx`, `settings.tsx`, `downloadManager.ts`):** `detail.tsx` dizi sezon başlığına **"Tüm Sezonu / Sonraki 3 Bölümü İndir"** kuyruk butonu ekle; `settings.tsx` ve `downloadManager.ts` içine **"İzlenen İndirmeleri Otomatik Sil"** (bitirilen `%95+` çevrimdışı bölümleri temizleme) anahtarı ekle.
  3) **Sideloadly Veri Güvencesi (Otomatik Yerel Yedek):** Hesap, favori veya izleme geçmişi güncellendiğinde (debounced olarak) iOS `Dosyalar > PrismTV` (`documentDirectory/backups/PrismTV-AutoBackup.prismbackup`) içine sessizce güncel yedek yazan özelliği ve `settings.tsx` içine tek tuşla **"Son Otomatik Yedekten Geri Yükle"** seçeneğini ekle.
  4) **Gerçek iOS Arka Plan İndirme (Ekran Kilitliyken / Başka Uygulamadayken İndirme):** Sideloadly ücretsiz Apple ID uyumluluğunu hiç bozmadan (kısıtlı entitlement eklemeden), mevcut `modules/prism-vlc/ios/` içine (veya `@kesha-antonov/react-native-background-downloader` / özel Swift `URLSessionConfiguration.background(withIdentifier:)` köprüsüyle) native iOS arka plan dosya indirme desteği ekle ki kullanıcı ekranı kilitlediğinde veya uygulamayı alta attığında film/dizi indirmeleri kesilmeden arka planda tamamlanabilsin.

- [x] **Görev V3-4 (Yedek Kalite 4K/FHD/HD Hızlı Geçiş, Arka Plan Delta Sync & Catch-Up Geri Sarma):**
  1) **Yedek Kaynaklar (Multi-Quality Switcher):** Kanal adlarını normalize ederek (`TR: beIN 1 4K`, `FHD`, `HD`, `HEVC` vb. aynı kök isimli alternatifleri SQLite'tan anında bulup) oynatıcı içinde **"Yedek Kaynaklar (4K / FHD / HD)"** cam menüsüyle donma anında listeden çıkmadan 1 saniyede alternatif yayına geçiş sağla!
  2) **Akıllı Arka Plan Güncellemesi (Delta Sync):** Uygulama açıldığında aktif profili UI'ı dondurmadan arka planda kontrol edip yeni eklenen kanal/film/dizileri mevcut favori ve geçmişi bozmadan sessizce ekleyen ve üstte zarif `"X yeni içerik eklendi"` bildirimi gösteren mekanizmayı bağla.
  3) **Catch-Up / Timeshift (Geri Sarıp İzleme):** Xtream API'de `tv_archive === 1` olan kanalların geçmiş EPG programlarını çekip (`get_simple_data_table`) kanal/oynatıcı çekmecesinden geçmiş programa tıklayınca Xtream timeshift URL'sini (`/timeshift/user/pass/duration/start/id.ts`) oluşturarak geriye dönük oynatmayı bağla.

- [x] **Görev V3-5 (TMDB Afiş/Özet/Fragman Zenginleştirme, Ölü Kanal Temizleyici & Sunucu Ping Testi + Final .IPA):**
  1) **TMDB Otomatik İçerik Zenginleştirme (`src/services/tmdbService.ts` & `detail.tsx` & `settings.tsx`):** `settings.tsx` içine isteğe bağlı TMDB API anahtarı alanı ekle (anahtar giriliyse veya ücretsiz açık fallback ile) `detail.tsx` açıldığında film/dizi başlığını (`TR:`, yıl, `4K/FHD` etiketlerinden temizleyip) `tr-TR` dilinde TMDB'de aratarak eksik yüksek çözünürlüklü 4K poster/backdrop, Türkçe özet, IMDb/TMDB puanı, oyuncu kadrosu (cast) ve tek tuşla açılan **YouTube Fragman (`Fragmanı İzle`)** butonunu SQLite önbellekli olarak otomatik tamamla!
  2) **Canlı Sunucu Ping & Hız Teşhisi (`settings.tsx`):** Ayarlar ekranındaki aktif IPTV hesap kartına sunucu gecikmesini ölçen canlı **`Ping Testi`** rozeti (`Örn: 42 ms • Mükemmel` / `180 ms • Orta` / `Erişilemiyor`) ekle.
  3) **Ölü Kanal Tarayıcı & Gizleyici (`src/services/streamHealthChecker.ts` & `settings.tsx` / `index.tsx`):** Seçili kategorideki veya M3U listesindeki kanallara kontrollü paralel `HEAD` / kısa `Range` isteği (`AbortController` timeout ile) atarak çalışmayan (404/bağlantı hatası veren) ölü yayınları tespit edip tek tuşla gizleme/geri açma aracını ekle.
  4) **Senkronizasyon, Doğrulama & Final `.ipa` Derlemesi:** Tüm paketleri (`package-lock.json` dahil `npm.cmd install --legacy-peer-deps`) senkronize et, `npx.cmd tsc --noEmit` ile **0 hata** doğrula, `git commit` + `git push` yap, GitHub Actions `.ipa` derlemesini portable `gh.exe` ile takip edip (`gh run watch`) tamamlanınca `$HOME\Desktop\PrismTV-IPA` klasörüne indir!
