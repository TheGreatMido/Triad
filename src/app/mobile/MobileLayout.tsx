import { useAtomValue } from "jotai";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { isMobileKeyboardOpenAtom } from "@/atoms/mobileAtoms";
import { MobileHeader } from "./MobileHeader";
import { MobileBottomBar } from "./MobileBottomBar";
import { MobileNavigationDrawer } from "./MobileNavigationDrawer";
import { MobileAppSwitcherSheet } from "./MobileAppSwitcherSheet";
import { MobileInstallBanner } from "./MobileInstallBanner";
import { InstallAppDialog } from "./InstallAppDialog";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";

export function MobileLayout({ children }: { children: ReactNode }) {
  const selectedAppId = useAtomValue(selectedAppIdAtom);
  const isKeyboardOpen = useAtomValue(isMobileKeyboardOpenAtom);
  const viewport = useVisualViewport();
  const location = useLocation();

  const isChatRoute = location.pathname === "/chat";

  // Show bottom dock when in workspace (an app is selected or we're on /chat),
  // but hide it when the virtual keyboard is open so it doesn't block the input.
  const showBottomBar =
    (Boolean(selectedAppId) || isChatRoute) && !isKeyboardOpen;

  return (
    <div
      className="relative flex w-full flex-col overflow-hidden bg-background text-foreground"
      style={{
        height: viewport.height ? `${viewport.height}px` : "100dvh",
        maxHeight: viewport.height ? `${viewport.height}px` : "100dvh",
      }}
    >
      {/* Mobile Top App Bar (Lovable style) */}
      <MobileHeader />

      {/* Dismissible PWA Install Banner */}
      <MobileInstallBanner />

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden">
        {children}
      </div>

      {/* Floating Pill Dock at bottom (Lovable style [ Chat | Preview ]) */}
      {showBottomBar && <MobileBottomBar />}

      {/* Navigation Drawer (Hamburger menu) */}
      <MobileNavigationDrawer />

      {/* App Switcher Sheet (App title dropdown) */}
      <MobileAppSwitcherSheet />

      {/* PWA Installation Guide Modal / Sheet */}
      <InstallAppDialog />
    </div>
  );
}
