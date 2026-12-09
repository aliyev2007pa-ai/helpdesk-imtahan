import type { NextConfig } from "next";

// Guvenlik basliklari (Bolum 6.9).
// CSP: Supabase (veritabani/storage) ve Gemini Files API'ye baglanti gerekli.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" +
    (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' blob: https://*.supabase.co https://generativelanguage.googleapis.com",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Dev rozeti alt menyunu ortduyu ucun bagliyiq.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Brauzer kesi (Client Cache).
    //
    // Olculdu 09.12.2026: `dynamic` susmaya gore 0-dir, yani istifadeci
    // bir deqiqe evvel acdigi sehifeye qayitsa bele butun melumat
    // serverden yeniden getirilir. Telefonda her toxunus ~400-900 ms
    // gozleme demek idi — istifadecinin "sehife kecidlerinde surekli
    // gozleyirem" sikayetinin esas sebebi budur.
    //
    // 120 saniye: menyu arasinda geden-gelen kecidler DERHAL olur.
    // Melumat bu muddete qeder kohne ola biler; deyisiklik eden her yer
    // (imtahanin bitmesi, ders adini deyismek, silmek, emal izleyicisi)
    // `router.refresh()` cagirir — o cagiris butun brauzer kesini
    // sifirlayir, yani deyisen melumat gozlemir.
    //
    // 30 saniye idi. Istifadeci (09.12.2026) "sehife kecidlerinde hele
    // yavasliq var" dedi: 30 saniyeden sonra eyni sehifeye qayitmaq
    // yeniden serverden getirme demek idi. Imtahanin bitmesine
    // `router.refresh()` elave olundu, ona gore muddeti uzatmaq
    // artiq tehlukesizdir.
    staleTimes: {
      dynamic: 120,
      static: 300,
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
