import { useAtom, useAtomValue } from "jotai";
import {
  mobileActiveTabAtom,
  isMobileKeyboardOpenAtom,
} from "@/atoms/mobileAtoms";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { useCurrentAppUrl } from "@/hooks/useAppRun";
import {
  MessageSquare,
  Globe,
  Plus,
  MoreHorizontal,
  ExternalLink,
  Settings,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ipc } from "@/ipc/types";
import { showError } from "@/lib/toast";

export function MobileBottomBar() {
  const [activeTab, setActiveTab] = useAtom(mobileActiveTabAtom);
  const selectedAppId = useAtomValue(selectedAppIdAtom);
  const isKeyboardOpen = useAtomValue(isMobileKeyboardOpenAtom);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const navigate = useNavigate();
  const appUrlState = useCurrentAppUrl(selectedAppId);

  const isAppRunning = Boolean(appUrlState.appUrl);

  if (isKeyboardOpen) {
    return null;
  }

  const handleCreateNewChat = async () => {
    if (!selectedAppId) return;
    try {
      const newChatId = await ipc.chat.createChat({ appId: selectedAppId });
      setActiveTab("chat");
      navigate({
        to: "/chat",
        search: { id: newChatId, appId: selectedAppId },
      });
    } catch (err) {
      showError("Failed to create chat: " + String(err));
    }
  };

  const handleOpenExternal = () => {
    if (appUrlState.appUrl) {
      window.open(appUrlState.appUrl, "_blank");
    }
    setShowMoreMenu(false);
  };

  const handleGoDetails = () => {
    if (selectedAppId) {
      navigate({ to: "/app-details", search: { appId: selectedAppId } });
    }
    setShowMoreMenu(false);
  };

  return (
    <>
      {/* Floating Bottom Bar (Lovable style pill dock) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,1rem))] left-0 right-0 z-40 flex justify-center px-4 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-border/70 bg-background/90 p-1.5 shadow-2xl backdrop-blur-xl ring-1 ring-black/5 dark:ring-white/10">
          {/* Left: Quick Action / + */}
          <button
            type="button"
            onClick={handleCreateNewChat}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-muted/80 text-foreground transition-all hover:bg-muted active:scale-90"
            aria-label="New chat session"
            title="New Chat"
          >
            <Plus className="h-4 w-4" />
          </button>

          {/* Center: Segmented Toggle [ Chat | Preview ] */}
          <div className="flex items-center rounded-full bg-muted/60 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "chat"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all relative ${
                activeTab === "preview"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Preview</span>
              {isAppRunning && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>
          </div>

          {/* Right: ... More Options */}
          <button
            type="button"
            onClick={() => setShowMoreMenu(!showMoreMenu)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-muted/80 text-foreground transition-all hover:bg-muted active:scale-90"
            aria-label="More options"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick More Actions Bottom Sheet / Popover */}
      {showMoreMenu && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs"
          onClick={() => setShowMoreMenu(false)}
        >
          <div
            className="relative w-full max-w-sm rounded-t-2xl border-t border-border bg-background p-4 shadow-2xl space-y-2 mb-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" />
            <h3 className="px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Project Actions
            </h3>

            {appUrlState.appUrl && (
              <button
                type="button"
                onClick={handleOpenExternal}
                className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-xs font-medium hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4 text-primary" />
                <span>Open Preview in New Tab</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleGoDetails}
              className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-xs font-medium hover:bg-muted"
            >
              <Settings className="h-4 w-4 text-primary" />
              <span>App Details & Configuration</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
