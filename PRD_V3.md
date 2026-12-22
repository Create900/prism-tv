# PrismTV v3.0 Ultimate — Product Requirements Document (15 Yeni Özellik)

> **Tasarım İlkesi:** Mevcut Stitch + iOS 26 Liquid Glass & Dark Prism / Spectral Crystal tasarımı bozulmadan 15 üst düzey özellik sıfır eksikle eklenecektir.

- [x] Görev V3-1 (Native Motor: Anti-Freeze Buffer, Zoomsuz Stretch, Yükleniyor Fix, Hız Kontrolü & Nerd Stats):
  1) `PrismVlcView.swift` & `PrismVlcModule.swift` & `player.tsx`: Görüntüyü hiç kırpmadan iPhone 16 Pro ekranına sıfıra sıfır yayan `stretch` ("Tam Doldur") modunu (`scaleFactor = 0` + dinamik `bounds` `videoAspectRatio` + `layoutSubviews` güncellemesi; `AVPlayer` için `contentFit="fill"`) ekle ve seçimi `usePrismStore`'da kalıcı tut.
  2) Video oynarken asılı kalan "Yükleniyor" simgesini kesin çöz: VLC `.playing` veya `mediaPlayerTimeChanged` (`currentTime` ilerlediğinde) ya da `AVPlayer` `timeUpdate` geldiğinde `isBuffering` anında `false` olsun; saniye akarken sahte buffering spinner'ı gösterme.
  3) 1080p donma önleyici tampon: Varsayılan `network-caching`/`live-caching` değerini `4000ms` yap; `settings.tsx`'e "Akış Tamponu: Hızlı (1.5sn) / Dengeli (4sn) / Maksimum Kararlılık (7sn)" seçicisi ekle, `:http-reconnect` aktif et.
  4) Oynatma hızı (`playbackRate`: `0.5x, 1.0x, 1.25x, 1.5x, 2.0x`) desteğini hem `PrismVlcView` (`mediaPlayer.rate`) hem `AVPlayer` (`avPlayer.playbackRate`) için native bağla.
  5) Gerçek zamanlı Yayın Teşhis Rozeti (**Nerd Stats**): `PrismVlcView` içinden video çözünürlüğü (`videoSize`), aktif motor (`VLCKit` / `AVPlayer`), tahmini bitrate (`media.statistics`), FPS ve düşen kare (`lostPictures`) verisini JS tarafına iletip oynatıcıda isteğe bağlı açılan şık bir Liquid Glass bilgi kartında göster.

- [ ] Görev V3-2 (Kompakt Oynatıcı HUD, Kaydırma Hareketleri, 2x Basılı Tutma, Ekran Kilidi, Uyku Zamanlayıcısı & Oto-Sonraki Bölüm):
  1) `player.tsx` aşırı geniş üst/alt barları daralt: Alt konsolu ortalanmış (`maxWidth: 500` / `%84`, ferah yan boşluklar + Dynamic Island korumalı) incecik bir iOS 26 Liquid Glass kapsül yap, üst butonları `36x36` minimal boyuta çek.
  2) Dokunmatik hareketler (`expo-brightness` kur veya sistem uyumlu parlaklık + ses kontrolü): Tam ekranda sol yarıda dikey kaydırma ekran parlaklığını, sağ yarıda dikey kaydırma sesi şık bir cam HUD göstergesiyle ayarlasın; sol çift tık `-10sn`, sağ çift tık `+10sn` sarsın; ekrana uzun basılı tutulduğunda parmak çekilene kadar **`2x Hızda`** oynatsın (üstte küçük `2x >>` cam hapı görünsün).
  3) Yanlış dokunma kilidi (**Ekran Kilidi 🔒**): Basıldığında tüm HUD butonlarını ve hareketleri gizleyip sadece tek bir küçük kilit açma kapsülü bıraksın.
  4) **Uyku Zamanlayıcısı (🌙):** `15 dk / 30 dk / 60 dk / Bölüm Sonunda` yayını otomatik durdurup oynatıcıdan güvenli çıkan sayaç ekle.
  5) Dizilerde bitime 15 sn kala sağ altta **"Sonraki Bölüm (5..4..3)"** geri sayımlı otomatik geçiş kapsülü ekle (hem online hem çevrimdışı indirilmiş sonraki bölüm için çalışsın).

- [ ] Görev V3-3 (Arşiv Kaldığı Yerden Devam, Sezon Toplu İndirme/Oto-Silme & Otomatik Yerel Yedek):
  1) `downloads.tsx` çevrimdışı kaldığı yerden devam: İndirilen öğelerin `streamId` değerleri için SQLite `watch_progress` kayıtlarını çek; kartlarda izleme çubuğu + kalan dakikayı göster ve tıklanınca `{ seekSec: savedPositionSec }` ile tam kaldığı saniyeden başlat (online yarım bırakılıp indirilen film dahil!).
  2) Toplu indirme & Akıllı temizlik: `detail.tsx` dizi sezon başlığına **"Tüm Sezonu / Sonraki 3 Bölümü İndir"** kuyruk butonu ekle; `settings.tsx` ve `downloadManager.ts` içine **"İzlenen İndirmeleri Otomatik Sil"** (bitirilen `%95+` çevrimdışı bölümleri temizleme) anahtarı ekle.
  3) Sideloadly veri güvencesi (**Otomatik Yerel Yedek**): Hesap, favori veya izleme geçmişi güncellendiğinde (debounced olarak) iOS `Dosyalar > PrismTV` (`documentDirectory/backups/PrismTV-AutoBackup.prismbackup`) içine sessizce güncel yedek yazan özelliği ve `settings.tsx` içine tek tuşla "Son Otomatik Yedekten Geri Yükle" seçeneğini ekle.

- [ ] Görev V3-4 (Yedek Kalite 4K/FHD/HD Hızlı Geçiş, Arka Plan Delta Sync, Catch-Up Geri Sarma & Final .IPA):
  1) **Yedek Kaynaklar (Multi-Quality Switcher):** Kanal adlarını normalize ederek (`TR: beIN 1 4K`, `FHD`, `HD`, `HEVC` vb. aynı kök isimli alternatifleri SQLite'tan anında bulup) oynatıcı içinde **"Yedek Kaynaklar (4K / FHD / HD)"** cam menüsüyle donma anında listeden çıkmadan 1 saniyede alternatif yayına geçiş sağla!
  2) **Akıllı Arka Plan Güncellemesi (Delta Sync):** Uygulama açıldığında aktif profili UI'ı dondurmadan arka planda kontrol edip yeni eklenen kanal/film/dizileri mevcut favori ve geçmişi bozmadan sessizce ekleyen ve üstte zarif `"X yeni içerik eklendi"` bildirimi gösteren mekanizmayı bağla.
  3) **Catch-Up / Timeshift (Geri Sarıp İzleme):** Xtream API'de `tv_archive === 1` olan kanalların geçmiş EPG programlarını çekip (`get_simple_data_table`) kanal/oynatıcı çekmecesinden geçmiş programa tıklayınca Xtream timeshift URL'sini (`/timeshift/user/pass/duration/start/id.ts`) oluşturarak geriye dönük oynatmayı bağla.
  4) Tüm paketleri (`package-lock.json`) senkronize et, `npx.cmd tsc --noEmit` ile **0 hata** doğrula, `git commit` + `git push` yap, GitHub Actions `.ipa` derlemesini `gh.exe` ile takip edip tamamlanınca `$HOME\Desktop\PrismTV-IPA` klasörüne indir!
