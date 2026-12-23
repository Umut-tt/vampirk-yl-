import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Vampir Köylü",
    short_name: "Vampir Köylü",
    description: "Aynı masada, herkesin kendi telefonunda oynanan Türkçe vampir köylü oyunu.",
    lang: "tr",
    start_url: "/",
    scope: "/",
    categories: ["games", "social"],
    display: "standalone",
    background_color: "#141026",
    theme_color: "#141026",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
