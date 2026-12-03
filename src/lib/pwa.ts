import { isDesktopApp } from "./isDesktopApp";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

/**
 * Checks whether the current window is running as an installed standalone PWA.
 */
export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  // iOS Safari standalone flag
  const nav = window.navigator as unknown as { standalone?: boolean };
  if (nav && nav.standalone === true) {
    return true;
  }

  // W3C display-mode media queries
  try {
    if (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.matchMedia?.("(display-mode: minimal-ui)").matches ||
      window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
      window.matchMedia?.("(display-mode: fullscreen)").matches
    ) {
      return true;
    }
  } catch {
    // Fallback if matchMedia is unavailable
  }

  return false;
}

/**
 * Checks whether the client is running on an iOS or iPadOS device.
 */
export function isIosDevice(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const nav =
    (window as unknown as { navigator?: Navigator }).navigator ??
    (typeof navigator !== "undefined" ? navigator : undefined);

  const userAgent = nav?.userAgent ?? "";
  const isIosUa = /iPhone|iPad|iPod/i.test(userAgent);
  const isIpadOs =
    /Macintosh/i.test(userAgent) &&
    typeof nav?.maxTouchPoints === "number" &&
    nav.maxTouchPoints > 1;

  return isIosUa || isIpadOs;
}

/**
 * Safely registers the PWA service worker when running in a web browser.
 * Never registers within Electron's desktop shell.
 */
export function registerPwaServiceWorker(): void {
  if (typeof window === "undefined") return;
  if (isDesktopApp()) return;

  const nav =
    (window as unknown as { navigator?: Navigator }).navigator ??
    (typeof navigator !== "undefined" ? navigator : undefined);

  if (nav && "serviceWorker" in nav && nav.serviceWorker) {
    const register = () => {
      nav.serviceWorker
        ?.register("/sw.js", { scope: "/" })
        .then((reg) => {
          console.log("[PWA] Service worker registered (scope: /)");
          // Check for service worker updates periodically
          reg?.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (installing) {
              installing.addEventListener("statechange", () => {
                if (
                  installing.state === "installed" &&
                  nav.serviceWorker?.controller
                ) {
                  console.debug("[PWA] New service worker content available.");
                }
              });
            }
          });
        })
        .catch((err) => {
          console.debug(
            "[PWA] Service worker registration bypassed/error:",
            err,
          );
        });
    };

    const doc =
      typeof document !== "undefined"
        ? document
        : (window as unknown as { document?: Document }).document;

    if (doc?.readyState === "complete") {
      register();
    } else if (typeof window.addEventListener === "function") {
      window.addEventListener("load", register, { once: true });
    }
  }
}
