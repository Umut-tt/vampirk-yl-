import type { Metadata, Viewport } from "next";
import { Nunito, Pixelify_Sans } from "next/font/google";
import "./globals.css";
import "@/components/game-fx.css";

// Başlıklar pixel yazı, gövde okunur bir yuvarlak sans. İkisi de Türkçe harfleri (latin-ext) içerir.
const display = Pixelify_Sans({ subsets: ["latin", "latin-ext"], weight: ["500", "700"], variable: "--font-display", display: "swap" });
const body = Nunito({ subsets: ["latin", "latin-ext"], weight: ["400", "600", "700", "800"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: "Vampir Köylü — Gece nöbeti",
  description: "Masada birlikte oynanan, sessiz gece fazlı sosyal çıkarım oyunu.",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "Vampir Köylü", statusBarStyle: "black-translucent" },
  openGraph: {
    title: "Vampir Köylü",
    description: "Köye davetlisin. Telefonunu al, masaya otur.",
    locale: "tr_TR",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#141026",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
