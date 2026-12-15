import type { MetadataRoute } from "next";

/**
 * robots.txt — BUTUN axtaris motorlarina "indeksleme" deyir.
 *
 * NIYE (olculdu 15.12.2026, ilk Lighthouse olcusu):
 *
 * 1. GIZLILIK. Sayt deveте ile isleyen SEXSI imtahan saytidir. Qeydiyyat
 *    baglidir, amma `/giris` sehifesi herkese aciqdir ve hec bir robots
 *    gostərisi yox idi — yeni Google saytı indeksleye bilerdi. Sahibinin
 *    duran qaydasi: ona aid hec ne acıq yerde gorunmesin.
 *
 * 2. Lighthouse SEO 91 verirdi, cunki `/robots.txt` yox idi: sorgu
 *    `proxy`-ye dusub `/giris`-e yonlendirilirdi (HTTP 307), yeni
 *    cavab robots.txt deyil, HTML idi.
 *
 * `matcher`-e de elave olundu ki bu yol `proxy`-ye dusmesin.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
    },
  };
}
