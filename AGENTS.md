# AGENTS.md — PrismTV v2.1 Kota ve Kalite Anayasası

## 1. Kota Koruması (Token Disiplini)
- `AUDIT_REPORT.md` içinde 42 hatanın tamamının dosya yolu ve satır numarası zaten yazılıdır.
- Tüm projeyi baştan sona tarayıp token yakma; **yalnızca** `PRD.md`'deki sıradaki göreve ait hedef dosya ve satırlara nokta atışı müdahale et.
- Her Ralph Loop iterasyonunda **tek bir görevi** tamamla, `PRD.md`'de `[ ]` → `[x]` işaretle, `progress.txt`'ye en fazla 2-3 satır kısa kayıt düş ve uzun açıklama yazmadan çık.
- `dist/` ve `node_modules/` klasörlerini okuma veya değiştirme.

## 2. Sahte / Yarım Çözüm Yasaktır
- `// TODO`, `FIXME`, yer tutucu stub veya yarım bırakılmış mantık **kesinlikle yasaktır**.
- Demo/sahte veri üretimi (**`src/services/openSubtitles.ts` içindeki sahte `"%99 Uyumlu (Demo)"` sonuçları dahil**) **kesinlikle yasaktır**.
- Çekirdek ağ/API çağrılarında `.catch(() => [])` ile sessiz hata yutma ve boş katalog üzerine yazma **kesinlikle yasaktır**.
- Her yeni TypeScript kodu `strict: true` ile uyumlu olmalı; gereksiz `any` ekleme.

## 3. Native iOS & Sideloadly Koruması
- `app.config.ts` içinde `NSAllowsArbitraryLoads: true` (düz `http://` IPTV yayınları için), `CADisableMinimumFrameDurationOnPhone: true` (ProMotion 120Hz) ve `bundleIdentifier: 'com.karab.prismtv'` **kesinlikle korunacak**.
- Ücretsiz Apple ID / Sideloadly imzalamasını bozan kısıtlı entitlement'lar (**App Groups, Push Notifications, iCloud/CloudKit, Associated Domains, CarPlay**) **ASLA** eklenmeyecek.
- `assets/icon.png` (seçili Icon 1) değiştirilmeyecek.
- Şu an görsel tema/tasarım giydirmesi (Dark Prism & Spectral Crystal — Faz 2) yapılmayacak; yalnızca `PRD.md`'deki teknik, performans, HIG ve kararlılık düzeltmeleri uygulanacak.

## 4. Windows Ortam & Araç Bilgisi
- Portable Git: `C:\Users\karab\.gemini\antigravity\brain\11f2c938-a68b-4285-adbf-bde43d85ffd9\scratch\tools\mingit\cmd\git.exe`
- Portable GitHub CLI: `C:\Users\karab\.gemini\antigravity\brain\11f2c938-a68b-4285-adbf-bde43d85ffd9\scratch\tools\gh\bin\gh.exe`
- Sistemde `node`/`npm`/`tsc` PATH'te yoksa lokal `tsc` çalıştırılamaz; TypeScript doğrulaması GitHub Actions (`macos-26` + Xcode 26) CI aşamasında yapılacak ve `package-lock.json` orada/node mevcutken üretilecek.
- Her görev sonunda değişen dosyalarda import/sözdizimi hatası bırakmadığını kontrol et.
