import { useEffect, useState, useCallback } from "react";
import { useAtom, useSetAtom } from "jotai";
import {
  pwaInstallPromptAtom,
  isPwaInstalledAtom,
  isInstallAppDialogOpenAtom,
} from "@/atoms/mobileAtoms";
import {
  isStandaloneApp,
  isIosDevice,
  registerPwaServiceWorker,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";
import { isDesktopApp } from "@/lib/isDesktopApp";

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useAtom(pwaInstallPromptAtom);
  const [isInstalledConfirmed, setIsInstalledConfirmed] =
    useAtom(isPwaInstalledAtom);
  const setIsDialogOpen = useSetAtom(isInstallAppDialogOpenAtom);

  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    isStandaloneApp(),
  );
  const isDesktop = isDesktopApp();
  const isIos = isIosDevice();

  useEffect(() => {
    if (typeof window === "undefined" || isDesktop) return;

    // Register service worker for PWA support
    registerPwaServiceWorker();

    // Check standalone mode initially and on media query change
    setIsStandalone(isStandaloneApp());

    const mql = window.matchMedia?.("(display-mode: standalone)");
    const handleMqlChange = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
      if (e.matches) {
        setIsInstalledConfirmed(true);
      }
    };

    if (mql) {
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", handleMqlChange);
      } else if (
        typeof (mql as unknown as { addListener?: (fn: unknown) => void })
          .addListener === "function"
      ) {
        (mql as unknown as { addListener: (fn: unknown) => void }).addListener(
          handleMqlChange,
        );
      }
    }

    // Capture Chrome/Android beforeinstallprompt event
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    // Detect when the PWA is successfully installed
    const handleAppInstalled = () => {
      setIsInstalledConfirmed(true);
      setDeferredPrompt(null);
      setIsDialogOpen(false);
    };

    window.addEventListener(
      "beforeinstallprompt",
      handleBeforeInstallPrompt as EventListener,
    );
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt as EventListener,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (mql) {
        if (typeof mql.removeEventListener === "function") {
          mql.removeEventListener("change", handleMqlChange);
        } else if (
          typeof (mql as unknown as { removeListener?: (fn: unknown) => void })
            .removeListener === "function"
        ) {
          (
            mql as unknown as { removeListener: (fn: unknown) => void }
          ).removeListener(handleMqlChange);
        }
      }
    };
  }, [isDesktop, setDeferredPrompt, setIsDialogOpen, setIsInstalledConfirmed]);

  const isInstalled = isStandalone || isInstalledConfirmed;

  // Can install if not already installed, not in desktop Electron, and either
  // prompt is ready, on iOS Safari, or on mobile browser
  const canInstall = !isDesktop && !isInstalled;

  const promptInstall = useCallback(async (): Promise<boolean> => {
    if (isDesktop || isInstalled) return false;

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setIsInstalledConfirmed(true);
          setDeferredPrompt(null);
          return true;
        }
        return false;
      } catch (err) {
        console.warn("Failed to prompt PWA install:", err);
      }
    }

    // If deferredPrompt is unavailable (e.g. iOS Safari or manual install),
    // open the instructions dialog
    setIsDialogOpen(true);
    return false;
  }, [
    deferredPrompt,
    isDesktop,
    isInstalled,
    setDeferredPrompt,
    setIsDialogOpen,
    setIsInstalledConfirmed,
  ]);

  const openInstallDialog = useCallback(() => {
    setIsDialogOpen(true);
  }, [setIsDialogOpen]);

  const closeInstallDialog = useCallback(() => {
    setIsDialogOpen(false);
  }, [setIsDialogOpen]);

  return {
    canInstall,
    isInstalled,
    isStandalone,
    isIos,
    isDesktop,
    hasNativePrompt: Boolean(deferredPrompt),
    promptInstall,
    openInstallDialog,
    closeInstallDialog,
  };
}
