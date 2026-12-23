"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Tarayıcı kurulum olayını sayfa açılır açılmaz bir kez gönderir; düğme çizilmeden önce gelse de kaybolmasın.
let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  const announce = () => listeners.forEach((listener) => listener());
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pending = event as InstallPromptEvent;
    announce();
  });
  window.addEventListener("appinstalled", () => {
    pending = null;
    announce();
  });
}

type Platform = "installed" | "ios" | "android" | "other";

function detectPlatform(): Platform {
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(navigator.userAgent) ? "android" : "other";
}

const STEPS = {
  ios: [
    "Bu sayfayı Safari'de aç. WhatsApp ya da Instagram içinden açıldıysa önce Safari'ye geç.",
    "Paylaş simgesine dokun (yukarı oklu kare). Göremiyorsan önce üç noktaya dokun.",
    "Listede aşağı in, Ana Ekrana Ekle'yi seç ve Ekle'ye dokun.",
  ],
  android: [
    "Bu sayfayı Chrome'da aç.",
    "Sağ üstteki üç noktaya dokun.",
    "Ana ekrana ekle'yi, ardından Yükle'yi seç.",
  ],
} as const;

/** "Telefona ekle" düğmesi. Android'de sistemin kurulum penceresini, iPhone'da adımları açar; kuruluysa görünmez. */
export function InstallApp() {
  const [platform, setPlatform] = useState<Platform>("installed");
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setPlatform(detectPlatform());
    const update = () => setReady(pending !== null);
    update();
    listeners.add(update);
    return () => { listeners.delete(update); };
  }, []);

  if (platform === "installed" || (platform === "other" && !ready)) return null;

  async function install() {
    if (!pending) {
      setOpen(true);
      return;
    }
    const event = pending;
    pending = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setReady(false);
    if (outcome === "accepted") setPlatform("installed");
  }

  return <>
    <button className="button button-secondary button-small" type="button" onClick={() => void install()}>Telefona ekle</button>
    {open && platform !== "other" && createPortal(
      <div className="modal-backdrop install-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
        <section className="how-to panel" role="dialog" aria-modal="true" aria-labelledby="install-title">
          <div className="panel-heading"><h2 id="install-title">Telefona ekle</h2><button type="button" className="button button-secondary button-small" onClick={() => setOpen(false)}>Kapat</button></div>
          <ol>{STEPS[platform].map((step) => <li key={step}>{step}</li>)}</ol>
          <p className="note">Oyun ana ekrandan tam ekran açılır. Uygulamaya odanın koduyla girersin, o yüzden oyun başlamadan ekle.</p>
        </section>
      </div>, document.body)}
  </>;
}
