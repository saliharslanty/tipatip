# Tıpatıp

[English](README.md)

Türkçe blok bulmaca oyunu. Parçaları yerleştir, satır ve sütunları doldur; Göbeklitepe'den Galata'ya, el sanatlarından tatlılara 112 temadan geç. Tarayıcıda ve Android uygulaması olarak çalışır; çevrimiçi odalar dışında internet gerektirmez.

![Tıpatıp](docs/screenshot.png)

## Özellikler

- İnternetsiz tek oyunculu oyun ve herkes için aynı olan günlük bulmaca
- 2–4 kişilik çevrimiçi odalar: aynı tahtada takım ya da ayrı tahtada veya aynı tahtada rekabet
- Birkaç tahta biçimi, üç zorluk, joker, geri alma ve parça çevirme
- Kısa öğretici ve paylaşılabilir skor kartı
- Oyun kuralları (`src/core/`) saf ve belirlenimci; sunucu ve testler oyunla aynı kodu kullanır

## Çalıştırma

Node.js 24 ve üstü:

```sh
npm install
npm run dev        # oyun: http://localhost:5173
npm run oda        # ikinci terminalde, çevrimiçi oyun için oda sunucusu (8787)
npm test
```

## Kendi çevrimiçi sunucun

Odalar Cloudflare Workers ve Durable Objects üzerinde çalışır. `server/` klasörünü kendi Cloudflare hesabına yükle: `npx wrangler deploy --var SITE:https://oyunun-adresi`. Sonra `.env.example` dosyasını `.env.production` adıyla kopyala, `VITE_ODA_URL` satırına sunucunun adresini yaz ve `npm run build` çalıştır. Adres boşsa oyun çevrimiçi mod olmadan derlenir.

## Kökeni

Tıpatıp, Aralık 2026'da Salih Arslan tarafından, yapay zekâ kodlama yardımcıları Claude ve Antigravity ile birlikte yapıldı. Her özelliği biri yaptı, öbürü denetledi.

## Lisans

Kod [MIT Lisansı](LICENSE) ile açıktır. Tema görselleri yapay zekâ ile üretildi; ayrıntı: [ASSETS.md](ASSETS.md).
