import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Serif } from "next/font/google";
import "./globals.css";
import { az } from "@/lib/i18n/az";

// Azerice herflerin hamisi (e, g, i, o, s, c, u) latin-ext altkumesindedir.
/**
 * `latin-ext` SERTDIR: Azerbaycan elifbasinin `ə` herfi (U+0259) orada
 * yasayir, `latin` altkumesinde yoxdur.
 *
 * `display: "swap"`: srift gelene qeder yazi gorunmez qalmir — fallback
 * ile cizilir, sonra deyisir. Olculdu (05.12.2026): ilk boyanma 1,4 s,
 * srift fayllari ise 417 KB. Ceki siyahisi (`weight: [...]`) vermek bir
 * sey deyismedi — Google bu aileleri deyisken srift kimi verir, Next
 * eyni fayllari yukleyir. 417 KB-i asagi salmaq ucun srift ailesini
 * deyismek lazimdir, bu ise gorunus qerarıdır.
 */
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "latin-ext"],
  style: ["normal"],
  display: "swap",
});

const notoSerif = Noto_Serif({
  variable: "--font-noto-serif",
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
      className={`${notoSans.variable} ${notoSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
