import { useAtom } from "jotai";
import { selectedAppIdAtom } from "@/atoms/appAtoms";
import { isMobileAppSwitcherOpenAtom } from "@/atoms/mobileAtoms";
import { useLoadApps } from "@/hooks/useLoadApps";
import { AppAvatar } from "@/components/AppAvatar";
import { useState, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search, Plus, Check, X, FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function MobileAppSwitcherSheet() {
  const [isOpen, setIsOpen] = useAtom(isMobileAppSwitcherOpenAtom);
  const [selectedAppId, setSelectedAppId] = useAtom(selectedAppIdAtom);
  const { apps, loading } = useLoadApps();
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();

  const filteredApps = useMemo(() => {
    if (!searchQuery.trim()) return apps;
    const q = searchQuery.toLowerCase();
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.path && a.path.toLowerCase().includes(q)),
    );
  }, [apps, searchQuery]);

  if (!isOpen) return null;

  const handleSelectApp = (appId: number) => {
    setSelectedAppId(appId);
    setIsOpen(false);
    navigate({ to: "/chat", search: { appId } });
  };

  const handleNewProject = () => {
    setSelectedAppId(null);
    setIsOpen(false);
    navigate({ to: "/" });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity duration-200"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl border-t border-border bg-background p-4 shadow-2xl transition-transform duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle pill */}
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted-foreground/30" />

        {/* Header */}
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold">Select Project</h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => setIsOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Search & New Project button */}
        <div className="flex items-center gap-2 pb-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              className="h-9 pl-9 pr-3 text-xs"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleNewProject}
            className="h-9 shrink-0 gap-1.5 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>

        {/* Project List */}
        <div className="flex-1 overflow-y-auto space-y-1 py-1">
          {loading && apps.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Loading projects...
            </div>
          ) : filteredApps.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No projects found
            </div>
          ) : (
            filteredApps.map((app) => {
              const isSelected = app.id === selectedAppId;
              return (
                <button
                  key={app.id}
                  onClick={() => handleSelectApp(app.id)}
                  className={`flex w-full items-center justify-between rounded-xl p-2.5 text-left transition-colors ${
                    isSelected
                      ? "bg-primary/10 text-primary font-medium"
                      : "hover:bg-muted active:bg-muted/80 text-foreground"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AppAvatar
                      appId={app.id}
                      name={app.name}
                      className="h-8 w-8 rounded-lg text-xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">
                        {app.name}
                      </div>
                      {app.path && (
                        <div className="truncate text-[10px] text-muted-foreground">
                          {app.path}
                        </div>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-primary ml-2" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
