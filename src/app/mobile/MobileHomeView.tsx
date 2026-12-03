import { useCallback } from "react";
import { useAtom, useSetAtom } from "jotai";
import { homeChatInputValueAtom } from "@/atoms/chatAtoms";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { useLoadApps } from "@/hooks/useLoadApps";
import { AppAvatar } from "@/components/AppAvatar";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowUp,
  Sparkles,
  FolderKanban,
  Zap,
  Loader2,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useFirstPromptSaga,
  useFirstPromptSend,
} from "@/first_prompt/FirstPromptProvider";

const MOBILE_INSPIRATION_PROMPTS = [
  "Build a modern SaaS landing page with dark mode and pricing cards",
  "Create a personal portfolio with projects showcase and contact form",
  "Build a task management kanban board with drag and drop",
  "Create an AI prompt generator tool with copy-to-clipboard",
];

export function MobileHomeView() {
  const [inputValue, setInputValue] = useAtom(homeChatInputValueAtom);
  const setSelectedAppId = useSetAtom(selectedAppIdAtom);
  const { apps } = useLoadApps();
  const navigate = useNavigate();
  const firstPromptSaga = useFirstPromptSaga();
  const sendFirstPrompt = useFirstPromptSend();

  const isCreating = [
    "creating",
    "postCreate",
    "dispatching",
    "navigating",
  ].includes(firstPromptSaga.phase);

  const handleSubmit = useCallback(async () => {
    if (!inputValue.trim() || isCreating) return;

    sendFirstPrompt({
      type: "SUBMIT",
      payload: {
        prompt: inputValue,
        attachments: [],
        chatMode: "build",
        isChatModeExplicit: false,
      },
    });
  }, [inputValue, isCreating, sendFirstPrompt]);

  const handleSelectRecentApp = (appId: number) => {
    setSelectedAppId(appId);
    navigate({ to: "/chat", search: { appId } });
  };

  return (
    <div className="relative flex min-h-[calc(100vh-3.5rem)] w-full flex-col justify-between overflow-y-auto px-4 pb-20 pt-6">
      {/* Soft ambient background gradient glow (Lovable aesthetic) */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-96 w-96 -translate-x-1/2 rounded-full bg-gradient-to-tr from-indigo-500/15 via-purple-500/20 to-pink-500/15 blur-3xl dark:from-indigo-600/25 dark:via-purple-600/20 dark:to-pink-600/20" />

      {/* Hero Section */}
      <div className="flex flex-col items-center text-center space-y-3 pt-4">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary">
          <Sparkles className="h-3 w-3" />
          <span>Turn any idea into a real app</span>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          The world needs your ideas
        </h1>
        <p className="max-w-xs text-xs text-muted-foreground sm:text-sm">
          Describe what you want to build and Triad will generate, run, and
          preview it live.
        </p>

        {/* Big Mobile Prompt Card */}
        <div className="w-full max-w-md pt-3">
          <div className="relative flex flex-col rounded-2xl border border-border/80 bg-background/90 p-3 shadow-xl backdrop-blur-md transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="Ask Triad to build an app, marketplace, dashboard..."
              rows={3}
              className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              disabled={isCreating}
            />

            <div className="mt-2 flex items-center justify-between border-t border-border/40 pt-2">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
                <Zap className="h-3.5 w-3.5 text-primary" />
                <span>Build Mode</span>
              </div>

              <Button
                size="sm"
                onClick={() => void handleSubmit()}
                disabled={!inputValue.trim() || isCreating}
                className="h-8 gap-1.5 rounded-full px-4 text-xs font-semibold shadow-xs"
              >
                {isCreating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <span>Build</span>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Inspiration Prompts Pills */}
        <div className="flex flex-wrap justify-center gap-1.5 pt-2 max-w-md">
          {MOBILE_INSPIRATION_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setInputValue(prompt)}
              className="rounded-full border border-border/60 bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Recent Projects Section */}
      {apps.length > 0 && (
        <div className="w-full max-w-md mx-auto pt-8">
          <div className="flex items-center justify-between pb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Recent Projects</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {apps.slice(0, 4).map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => handleSelectRecentApp(app.id)}
                className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/30 p-3 text-left transition hover:bg-muted/80 active:scale-98"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AppAvatar
                    appId={app.id}
                    name={app.name}
                    className="h-8 w-8 rounded-lg text-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">{app.name}</div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      Tap to open workspace
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 ml-2" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
