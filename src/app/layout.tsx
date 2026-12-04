import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Serif } from "next/font/google";
import "./globals.css";
import { az } from "@/lib/i18n/az";

// Azerice herflerin hamisi (e, g, i, o, s, c, u) latin-ext altkumesindedir.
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
