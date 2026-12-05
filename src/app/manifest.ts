import type { MetadataRoute } from "next";
import { az } from "@/lib/i18n/az";

/**
 * PWA manifesti (plan Faz 7 addim 2).
 *
 * "Ana ekrana əlavə et" ile telefonda tam ekran acilir. Unvan
 * `/manifest.webmanifest` olur; `src/proxy.ts` bu yolu ve `/icons/`
 * qovlugunu giris yoxlanisindan kenarda saxlayir — yoxsa manifest
 * `/giris`-e yonlendirilir ve telefon ikonu tapa bilmir.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: az.app.name,
    short_name: az.app.name,
    description: az.app.tagline,
    lang: "az",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f0e1",
    theme_color: "#f6f0e1",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
