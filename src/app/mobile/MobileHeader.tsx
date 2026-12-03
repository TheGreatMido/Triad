import { useAtom, useSetAtom } from "jotai";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import {
  isMobileDrawerOpenAtom,
  isMobileAppSwitcherOpenAtom,
} from "@/atoms/mobileAtoms";
import { useLoadApps } from "@/hooks/useLoadApps";
import { AppAvatar } from "@/components/AppAvatar";
// @ts-ignore
import logo from "../../../assets/logo.svg";
import {
  Menu,
  ChevronDown,
  Plus,
  ArrowLeft,
  Moon,
  Sun,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useTheme } from "@/contexts/ThemeContext";
import { ipc } from "@/ipc/types";
import { useState } from "react";
import { showError } from "@/lib/toast";

export function MobileHeader() {
  const [selectedAppId] = useAtom(selectedAppIdAtom);
  const setIsDrawerOpen = useSetAtom(isMobileDrawerOpenAtom);
  const setIsAppSwitcherOpen = useSetAtom(isMobileAppSwitcherOpenAtom);
  const { apps } = useLoadApps();
  const location = useLocation();
  const navigate = useNavigate();
  const { setTheme, isDarkMode } = useTheme();
  const [isCreatingChat, setIsCreatingChat] = useState(false);

  const selectedApp = apps.find((a) => a.id === selectedAppId);
  const isSubPage = location.pathname !== "/" && location.pathname !== "/chat";

  const handleBack = () => {
    if (selectedAppId) {
      navigate({ to: "/chat", search: { appId: selectedAppId } });
    } else {
      navigate({ to: "/" });
    }
  };

  const handleCreateNewChat = async () => {
    if (!selectedAppId) {
      navigate({ to: "/" });
      return;
    }
    setIsCreatingChat(true);
    try {
      const newChatId = await ipc.chat.createChat({ appId: selectedAppId });
      navigate({
        to: "/chat",
        search: { id: newChatId, appId: selectedAppId },
      });
    } catch (err) {
      showError("Failed to create new chat: " + String(err));
    } finally {
      setIsCreatingChat(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 flex h-14 w-full shrink-0 items-center justify-between border-b border-border/50 bg-background/80 px-3 backdrop-blur-md">
      {/* Left: Back button or Hamburger menu */}
      <div className="flex items-center gap-1">
        {isSubPage ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full"
            onClick={handleBack}
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full hover:bg-muted"
            onClick={() => setIsDrawerOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Center: App Name dropdown (Lovable style: EstateHub ▾) */}
      <div className="flex min-w-0 flex-1 items-center justify-center px-2">
        {selectedApp ? (
          <button
            type="button"
            onClick={() => setIsAppSwitcherOpen(true)}
            className="group flex max-w-[200px] items-center gap-2 rounded-full border border-border/60 bg-muted/60 px-3 py-1.5 text-xs font-semibold shadow-xs transition hover:bg-muted active:scale-95"
            aria-label="Switch project"
          >
            <AppAvatar
              appId={selectedApp.id}
              name={selectedApp.name}
              className="h-4 w-4 rounded-full text-[8px]"
            />
            <span className="truncate">{selectedApp.name}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60 transition group-hover:opacity-100" />
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <img src={logo} alt="Triad" className="h-5 w-5" />
            <span className="text-sm font-semibold tracking-tight">Triad</span>
          </div>
        )}
      </div>

      {/* Right: + New Chat and Theme Toggle */}
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-full hover:bg-muted"
          onClick={handleCreateNewChat}
          disabled={isCreatingChat}
          aria-label="New chat"
        >
          {isCreatingChat ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-5 w-5" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-full hover:bg-muted"
          onClick={() => setTheme(isDarkMode ? "light" : "dark")}
          aria-label="Toggle theme"
        >
          {isDarkMode ? (
            <Sun className="h-4 w-4 text-amber-300" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" />
          )}
        </Button>
      </div>
    </header>
  );
}
