"use client";

import { useEffect } from "react";

/** Oyunu telefona kurulabilir yapan arka plan betiğini (public/sw.js) kaydeder. Geliştirme sunucusunda kapalıdır. */
export function AppShell() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
      // Kayıt olmazsa oyun yine tarayıcıda çalışır; yalnızca çevrimdışı ekranı olmaz.
    });
  }, []);
  return null;
}
