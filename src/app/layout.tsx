import type { Metadata } from "next";
import "./globals.css";
import "@/components/game-fx.css";

export const metadata: Metadata = {
  title: "Vampir Köylü — Gece nöbeti",
  description: "Masada birlikte oynanan, sessiz gece fazlı sosyal çıkarım oyunu.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
