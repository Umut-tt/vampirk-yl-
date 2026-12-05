import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@/components/game-fx.css";

export const metadata: Metadata = {
  title: "Vampir Köylü — Gece nöbeti",
  description: "Masada birlikte oynanan, sessiz gece fazlı sosyal çıkarım oyunu.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
