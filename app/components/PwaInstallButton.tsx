"use client";

import { useEffect, useRef, useState } from "react";

type InstallChoice = {
  outcome: "accepted" | "dismissed";
  platform?: string;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

function isAppInstalled() {
  const navigatorWithStandalone = navigator as Navigator & {
    standalone?: boolean;
  };

  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    navigatorWithStandalone.standalone === true
  );
}

function getInstallInstructions() {
  const userAgent = navigator.userAgent;
  const isAppleMobile =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isAppleMobile) {
    return "Open this page in Safari, tap Share, then choose Add to Home Screen.";
  }

  if (/Android/i.test(userAgent)) {
    return "Open your browser menu (⋮) and choose Install app or Add to Home screen.";
  }

  return "Open your browser menu and choose Install SIGON AI or Add to Home Screen.";
}

export default function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [showInstalled, setShowInstalled] = useState(false);
  const installedMessageTimerRef = useRef<number | null>(null);

  function showInstalledTemporarily() {
    if (installedMessageTimerRef.current !== null) {
      window.clearTimeout(installedMessageTimerRef.current);
    }

    setShowInstalled(true);
    installedMessageTimerRef.current = window.setTimeout(() => {
      setShowInstalled(false);
      installedMessageTimerRef.current = null;
    }, 2500);
  }

  useEffect(() => {
    const updateInstalledState = () => setInstalled(isAppInstalled());
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (!isAppInstalled()) {
        setInstallPrompt(event as InstallPromptEvent);
      }
    };
    const handleAppInstalled = () => {
      setInstalled(true);
      setInstalling(false);
      setInstallPrompt(null);
      setHelpOpen(false);
      showInstalledTemporarily();
    };
    const displayMode = window.matchMedia("(display-mode: standalone)");

    updateInstalledState();
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    displayMode.addEventListener("change", updateInstalledState);

    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch((error: unknown) => {
          console.error("SIGON AI service worker registration failed.", error);
        });
    }

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      displayMode.removeEventListener("change", updateInstalledState);
      if (installedMessageTimerRef.current !== null) {
        window.clearTimeout(installedMessageTimerRef.current);
        installedMessageTimerRef.current = null;
      }
    };
  }, []);

  async function handleInstallClick() {
    if (installed || installing) return;

    if (!installPrompt) {
      setInstructions(getInstallInstructions());
      setHelpOpen(true);
      return;
    }

    setInstalling(true);
    setInstallPrompt(null);
    setHelpOpen(false);

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
        showInstalledTemporarily();
      }
    } catch (error) {
      console.error("SIGON AI installation prompt failed.", error);
      setInstructions(getInstallInstructions());
      setHelpOpen(true);
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div className="pwa-install-control">
      {showInstalled ? (
        <span className="pwa-installed" role="status">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 12 4 4L19 6" />
          </svg>
          <span>Installed</span>
        </span>
      ) : (
        <button
          type="button"
          className="pwa-install-button"
          onClick={handleInstallClick}
          disabled={installing}
          aria-disabled={installed}
          aria-expanded={helpOpen}
          aria-controls="pwa-install-help"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v12m0 0 4-4m-4 4-4-4" />
            <path d="M5 17v3h14v-3" />
          </svg>
          <span>{installing ? "Installing…" : "Install SIGON AI"}</span>
        </button>
      )}
      {helpOpen && !installed && (
        <div
          className="pwa-install-help"
          id="pwa-install-help"
          role="dialog"
          aria-label="Install SIGON AI instructions"
        >
          <div className="pwa-install-help-heading">
            <strong>Install SIGON AI</strong>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              aria-label="Close installation instructions"
            >
              ×
            </button>
          </div>
          <p>{instructions}</p>
        </div>
      )}
    </div>
  );
}
