import type { Metadata, Viewport } from "next";
import { Figtree, Bitter } from "next/font/google";
import "./globals.css";
import { az } from "@/lib/i18n/az";

/**
 * SRIFTLER (olculdu 07.12.2026).
 *
 * `latin-ext` SERTDIR: Azerbaycan elifbasinin `ə` herfi (U+0259) orada
 * yasayir, `latin` altkumesinde yoxdur.
 *
 * Evvel `Noto Sans` + `Noto Serif` idi. Olcdum: Noto-nun `latin-ext`
 * faylları nehengdir — 168 KB (sans) + 187 KB (serif). Ailenin ozu
 * genis elifba destekleyir deye boyledir, bize ise yalniz latin lazimdir.
 *
 * Deyisken (variable) fayl olculeri, latin + latin-ext birlikde:
 *
 *   Noto Sans   204 KB   |   Noto Serif        223 KB
 *   Figtree      30 KB   |   Bitter             67 KB
 *   Manrope      40 KB   |   Literata           71 KB
 *   Outfit       47 KB   |   Playfair Display   60 KB
 *
 * Secim: Figtree (ilig, hendesi, telefonda yaxsi oxunur) + Bitter
 * (retro slab serif, krem-xardal paletle uygun, basliqlarda oxunakli).
 * 417 KB -> 97 KB, yeni 320 KB az.
 *
 * `display: "swap"`: srift gelene qeder yazi gorunmez qalmir.
 */
const bodyFont = Figtree({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
  style: ["normal"],
  display: "swap",
});

const headingFont = Bitter({
  variable: "--font-heading",
  subsets: ["latin", "latin-ext"],
  style: ["normal"],
  display: "swap",
});

export const metadata: Metadata = {
  title: az.app.name,
  description: az.app.tagline,
  // Telefonda "Ana ekrana elave et" ucun (plan Faz 7 addim 2).
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: az.app.name,
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#F6F0E1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="az"
      className={`${bodyFont.variable} ${headingFont.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
