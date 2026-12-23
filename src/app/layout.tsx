import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./room.css";
import "./field.css";
import "@/components/game-fx.css";

// Başlıklar pixel yazı, gövde okunur bir yuvarlak sans. Dosyalar repoda durur; derleme Google Fonts'a bağlı kalmaz.
// Türkçe harflerin bir kısmı (ş, ğ, İ) latin-ext dosyasındadır; aileler globals.css içinde birleştirilir.
const displayLatin = localFont({ src: "./fonts/pixelify-sans-latin.woff2", weight: "400 700", variable: "--font-display-latin", display: "swap", adjustFontFallback: false });
const displayExt = localFont({ src: "./fonts/pixelify-sans-latin-ext.woff2", weight: "400 700", variable: "--font-display-ext", display: "swap", adjustFontFallback: false });
const bodyLatin = localFont({ src: "./fonts/nunito-latin.woff2", weight: "400 800", variable: "--font-body-latin", display: "swap", adjustFontFallback: false });
const bodyExt = localFont({ src: "./fonts/nunito-latin-ext.woff2", weight: "400 800", variable: "--font-body-ext", display: "swap", adjustFontFallback: false });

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
    <html lang="tr" className={`${displayLatin.variable} ${displayExt.variable} ${bodyLatin.variable} ${bodyExt.variable}`}>
      <body>{children}</body>
    </html>
  );
}
