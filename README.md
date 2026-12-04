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

## Gemini modeli

`GEMINI_MODEL` = `gemini-3.5-flash` (2026-12-04'te seçildi).

Seçim gerçek ölçümle yapıldı, aynı Azerice soru dört modele soruldu:

| Model | Sonuç | Süre |
|---|---|---|
| `gemini-3.5-flash` | 200 OK, doğru Azerice cevap | **9,9 sn** |
| `gemini-3.7-flash` | zaman aşımı | >150 sn |
| `gemini-3.8-flash` | zaman aşımı (bir önceki denemede ~2 dk) | >150 sn |
| `gemini-flash-latest` | 503 "high demand" | — |
| `gemini-2.5-flash` | 404 — yeni kullanıcılara kapalı | — |

Akıcılık şartı (Bölüm 6.8) yüzünden en hızlı çalışan stabil Flash modeli seçildi.
Model adı koda gömülü değil; yavaşlarsa veya yenisi çıkarsa `.env.local` ve Vercel
ortam değişkeninde tek satır değiştirmek yeterli.

**Henüz doğrulanmadı:** bu modelin video girişi. Faz 2'de ilk gerçek video
yüklendiğinde test edilecek; çalışmazsa model adı değiştirilir.

**Not:** API anahtarları artık `AIza...` yerine `AQ....` biçiminde geliyor.

## Durum

### Faz 1 — devam ediyor

Bitenler:
- Next.js 16 + TypeScript + Tailwind 4 iskeleti, `src/` yapısı
- Retro tema (Bölüm 7 renkleri), Noto Serif / Noto Sans, `latin-ext` alt kümesi
- Bütün arayüz metinleri `src/lib/i18n/az.ts` içinde
- `(app)` / `(auth)` route grupları, mobil alt menü + masaüstü üst menü
- Her route için `loading.tsx` iskelet ekranı
- Güvenlik başlıkları, `.gitignore`, `.env.example`
- Supabase projesi (Frankfurt, Free), `profiles` + `invites` tabloları + RLS
- `private.is_admin()` yardımcı fonksiyonu; Security Advisor temiz
- Supabase Auth: public sign-up kapalı, e-posta onayı kapalı
- Public GitHub reposu; secret scanning + push protection açık

Kalanlar:
- `/giris` ve `/qeydiyyat` sayfaları şu an sadece görsel; Supabase Auth'a bağlı değil
- `/api/auth/register` (davet kontrolü, Bölüm 6.1) yazılmadı
- Oturum koruması (middleware) yazılmadı
- Vercel'e bağlanıp ilk deploy yapılmadı
- Hız kontrolü (Lighthouse mobil ≥ 90) yapılmadı

### Sonraki fazlar

- [ ] Faz 2 — video yükleme ve analiz
- [ ] Faz 3 — fotoğraf kesme ve soru bankası
- [ ] Faz 4 — tek ders sınavı ve sonuç
- [ ] Faz 5 — açık uçlu sorular, karışık sınav, Səhvlərim
- [ ] Faz 6 — analiz sayfası
- [ ] Faz 7 — davet yönetimi, PWA, cila
