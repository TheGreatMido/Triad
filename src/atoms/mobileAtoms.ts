import { atom } from "jotai";
import type { BeforeInstallPromptEvent } from "@/lib/pwa";

export type MobileTab = "chat" | "preview";

/** Currently selected tab in the mobile workspace (Chat vs Preview) */
export const mobileActiveTabAtom = atom<MobileTab>("chat");

/** Whether the slide-over navigation drawer is open on mobile */
export const isMobileDrawerOpenAtom = atom<boolean>(false);

/** Whether the quick app switcher dropdown/sheet is open on mobile */
export const isMobileAppSwitcherOpenAtom = atom<boolean>(false);

/** Whether the mobile virtual/soft keyboard is currently open */
export const isMobileKeyboardOpenAtom = atom<boolean>(false);

/** Whether the PWA install guide modal / sheet is currently open */
export const isInstallAppDialogOpenAtom = atom<boolean>(false);

/** Stored beforeinstallprompt event for deferred native installation */
export const pwaInstallPromptAtom = atom<BeforeInstallPromptEvent | null>(null);

/** Whether the app has been confirmed as installed */
export const isPwaInstalledAtom = atom<boolean>(false);

/** Whether the user dismissed the top mobile install banner */
export const isInstallBannerDismissedAtom = atom<boolean>(
  typeof window !== "undefined"
    ? (() => {
        try {
          return localStorage.getItem("triad_pwa_banner_dismissed") === "true";
        } catch {
          return false;
        }
      })()
    : false,
);
