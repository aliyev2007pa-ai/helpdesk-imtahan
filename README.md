# Helpdesk İmtahan

Azerice helpdesk kursunun videolarından otomatik soru bankası üreten ve sınav
çözdüren web uygulaması. Projenin tam tarifi: [PROJE-PLANI.md](./PROJE-PLANI.md).

Arayüz tamamen Azericedir; kod içi isimler İngilizcedir.

## Teknoloji

- Next.js (App Router, TypeScript) + Tailwind CSS
- Supabase (Postgres, Auth, Storage) — bölge Frankfurt (`eu-central-1`)
- Gemini API (ücretsiz katman) — video analizi ve soru üretimi
- Vercel Hobby — bölge `fra1`

## Kurulum

```bash
npm install
cp .env.example .env.local   # değerleri doldur
npm run dev
```

## Ortam değişkenleri

`.env.example` dosyasına bak. Hiçbir değer repoya girmez; değerler sadece
`.env.local` (bilgisayarda) ve Vercel ortam değişkenlerinde durur.

| Değişken | Nerede kullanılır |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | tarayıcı + sunucu |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | tarayıcı + sunucu |
| `SUPABASE_SERVICE_ROLE_KEY` | **sadece sunucu** |
| `GEMINI_API_KEY` | **sadece sunucu** |
| `GEMINI_MODEL` | sunucu (model adı koda gömülmez) |
| `ADMIN_EMAIL` | sunucu (ilk admin hesabı) |

## Notlar

- **Supabase Free:** proje 1 hafta hiç kullanılmazsa duraklatılır; dashboard'dan
  tekrar açılır.
- **Gemini ücretsiz katman:** dakikalık ve günlük istek sınırları vardır ve
  gönderilen içerik Google tarafından ürün geliştirme için kullanılabilir.
- **Video saklanmaz:** videolar doğrudan Gemini Files API'ye gider ve ~48 saat
  sonra silinir. Sitede video oynatılmaz.
- Koyu tema yoktur.

## Durum

- [x] Faz 1 — iskelet, tasarım (devam ediyor: Supabase + giriş)
- [ ] Faz 2 — video yükleme ve analiz
- [ ] Faz 3 — fotoğraf kesme ve soru bankası
- [ ] Faz 4 — tek ders sınavı ve sonuç
- [ ] Faz 5 — açık uçlu sorular, karışık sınav, Səhvlərim
- [ ] Faz 6 — analiz sayfası
- [ ] Faz 7 — davet yönetimi, PWA, cila
