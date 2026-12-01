"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function PwaRegistrar() {
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [canInstall, setCanInstall] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch((err) => console.warn("[PWA] Service worker registration failed:", err));
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptGlobal = e as BeforeInstallPromptEvent;
      setCanInstall(true);
      try {
        if (!sessionStorage.getItem("pwa-banner-dismissed")) {
          setBannerDismissed(false);
        }
      } catch {}
      notifyListeners();
    };

    const handleInstalled = () => {
      deferredPromptGlobal = null;
      setCanInstall(false);
      setBannerDismissed(true);
      notifyListeners();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (!canInstall || bannerDismissed) return null;

  const triggerInstall = async () => {
    if (!deferredPromptGlobal) return;
    await deferredPromptGlobal.prompt();
    const choice = await deferredPromptGlobal.userChoice;
    if (choice.outcome === "accepted") {
      deferredPromptGlobal = null;
      setCanInstall(false);
    }
    setBannerDismissed(true);
    notifyListeners();
  };

  return (
    <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-80 z-40 bg-navy text-white rounded-2xl shadow-2xl border border-white/15 p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-coral/20 text-coral flex items-center justify-center shrink-0">
        <Smartphone size={20} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm leading-tight">Install WE Ice Cream App</p>
        <p className="text-xs text-cream/70 mt-0.5">Quick access &amp; instant quotes</p>
      </div>
      <button
        type="button"
        onClick={triggerInstall}
        className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-dark text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
      >
        Install
      </button>
      <button
        type="button"
        onClick={() => {
          setBannerDismissed(true);
          try {
            sessionStorage.setItem("pwa-banner-dismissed", "1");
          } catch {}
        }}
        aria-label="Dismiss install prompt"
        className="text-cream/50 hover:text-white p-1 shrink-0 cursor-pointer"
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function InstallAppButton({ className = "" }: { className?: string }) {
  const [hasPrompt, setHasPrompt] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    const sync = () => setHasPrompt(Boolean(deferredPromptGlobal));
    sync();
    listeners.add(sync);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent;
    setIsIos(/iPad|iPhone|iPod/.test(ua));

    return () => {
      listeners.delete(sync);
    };
  }, []);

  if (isStandalone) return null;
  if (!hasPrompt && !isIos) return null;

  const handleClick = async () => {
    if (deferredPromptGlobal) {
      await deferredPromptGlobal.prompt();
      await deferredPromptGlobal.userChoice;
      deferredPromptGlobal = null;
      notifyListeners();
    } else if (isIos) {
      setShowIosTip((prev) => !prev);
    }
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-coral text-cream hover:text-white text-xs font-bold border border-white/15 transition-colors cursor-pointer"
      >
        <Download size={14} />
        Install Web App
      </button>
      {showIosTip && (
        <p className="mt-2 text-xs text-cream/70 max-w-xs leading-relaxed">
          On iPhone/iPad: tap the Safari <strong>Share</strong> icon, then choose{" "}
          <strong>Add to Home Screen</strong>.
        </p>
      )}
    </div>
  );
}
