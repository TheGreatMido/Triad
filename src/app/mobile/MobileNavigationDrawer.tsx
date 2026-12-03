import { useAtom } from "jotai";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { selectedChatIdAtom } from "@/atoms/chatAtoms";
import { isMobileDrawerOpenAtom } from "@/atoms/mobileAtoms";
import { useLoadApps } from "@/hooks/useLoadApps";
import { useChats } from "@/hooks/useChats";
import { AppAvatar } from "@/components/AppAvatar";
// @ts-ignore
import logo from "../../../assets/logo.svg";
import {
  X,
  Plus,
  MessageSquare,
  Settings,
  Sun,
  Moon,
  Wifi,
  ChevronRight,
  Download,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "@tanstack/react-router";
import { useTheme } from "@/contexts/ThemeContext";
import { isDesktopApp } from "@/lib/isDesktopApp";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { ipc } from "@/ipc/types";
import { showError } from "@/lib/toast";

export function MobileNavigationDrawer() {
  const [isOpen, setIsOpen] = useAtom(isMobileDrawerOpenAtom);
  const [selectedAppId, setSelectedAppId] = useAtom(selectedAppIdAtom);
  const [selectedChatId, setSelectedChatId] = useAtom(selectedChatIdAtom);
  const { apps } = useLoadApps();
  const { chats, loading: chatsLoading } = useChats(selectedAppId);
  const navigate = useNavigate();
  const { setTheme, isDarkMode } = useTheme();
  const isDesktop = isDesktopApp();
  const { isInstalled, promptInstall } = usePwaInstall();

  if (!isOpen) return null;

  const handleSelectApp = (appId: number) => {
    setSelectedAppId(appId);
    navigate({ to: "/chat", search: { appId } });
    setIsOpen(false);
  };

  const handleSelectChat = (chatId: number) => {
    setSelectedChatId(chatId);
    if (selectedAppId) {
      navigate({ to: "/chat", search: { id: chatId, appId: selectedAppId } });
    }
    setIsOpen(false);
  };

  const handleCreateNewChat = async () => {
    if (!selectedAppId) return;
    try {
      const newChatId = await ipc.chat.createChat({ appId: selectedAppId });
      setSelectedChatId(newChatId);
      navigate({
        to: "/chat",
        search: { id: newChatId, appId: selectedAppId },
      });
      setIsOpen(false);
    } catch (err) {
      showError("Failed to create chat: " + String(err));
    }
  };

  const handleGoHome = () => {
    setSelectedAppId(null);
    navigate({ to: "/" });
    setIsOpen(false);
  };

  const handleGoSettings = () => {
    navigate({ to: "/settings" });
    setIsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-xs transition-opacity duration-200"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="relative flex h-full w-[82vw] max-w-xs flex-col border-r border-border bg-background shadow-2xl transition-transform duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex h-14 items-center justify-between border-b border-border/60 px-4">
          <button
            type="button"
            onClick={handleGoHome}
            className="flex items-center gap-2.5 text-left"
          >
            <img src={logo} alt="Triad" className="h-6 w-6" />
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight">Triad</span>
              <span className="text-[10px] text-muted-foreground">
                {isDesktop ? "Desktop" : "Remote Web Instance"}
              </span>
            </div>
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => setIsOpen(false)}
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {/* Quick Actions */}
          <div className="space-y-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={handleGoHome}
              className="w-full justify-start gap-2 h-9 text-xs font-medium"
            >
              <Plus className="h-4 w-4 text-primary" />
              New Project
            </Button>

            {!isDesktop && (
              <>
                {isInstalled ? (
                  <div className="flex w-full items-center gap-2 rounded-lg bg-emerald-500/10 px-2.5 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Installed as Web App</span>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      promptInstall();
                      setIsOpen(false);
                    }}
                    className="w-full justify-start gap-2 h-9 text-xs font-medium border-primary/30 hover:border-primary/50 text-foreground"
                  >
                    <Download className="h-4 w-4 text-primary" />
                    Install Web App
                  </Button>
                )}
              </>
            )}
          </div>

          {/* Chat Sessions (if an app is selected) */}
          {selectedAppId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Chat Sessions
                </span>
                <button
                  type="button"
                  onClick={handleCreateNewChat}
                  className="flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  New Chat
                </button>
              </div>

              <div className="space-y-0.5">
                {chatsLoading ? (
                  <div className="py-2 text-center text-xs text-muted-foreground">
                    Loading chats...
                  </div>
                ) : chats.length === 0 ? (
                  <div className="py-2 text-center text-xs text-muted-foreground">
                    No chats yet
                  </div>
                ) : (
                  chats.map((chat) => {
                    const isSelected = chat.id === selectedChatId;
                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => handleSelectChat(chat.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? "bg-primary/10 text-primary font-medium"
                            : "hover:bg-muted text-foreground"
                        }`}
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        <span className="truncate flex-1">
                          {chat.title || `Chat #${chat.id}`}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Projects / Apps */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Projects ({apps.length})
              </span>
            </div>

            <div className="space-y-0.5 max-h-56 overflow-y-auto">
              {apps.map((app) => {
                const isSelected = app.id === selectedAppId;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => handleSelectApp(app.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-primary/10 text-primary font-medium"
                        : "hover:bg-muted text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AppAvatar
                        appId={app.id}
                        name={app.name}
                        className="h-5 w-5 rounded-sm text-[9px]"
                      />
                      <span className="truncate">{app.name}</span>
                    </div>
                    {isSelected && (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-primary" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border/60 p-3 space-y-2 bg-muted/20">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme(isDarkMode ? "light" : "dark")}
              className="h-8 gap-2 text-xs"
            >
              {isDarkMode ? (
                <>
                  <Sun className="h-4 w-4 text-amber-300" />
                  Light Mode
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-700" />
                  Dark Mode
                </>
              )}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleGoSettings}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings className="h-4 w-4" />
              Settings
            </Button>
          </div>

          {/* Remote connection indicator */}
          <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <Wifi className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
            <span>Remote Tailscale Live</span>
          </div>
        </div>
      </div>
    </div>
  );
}
