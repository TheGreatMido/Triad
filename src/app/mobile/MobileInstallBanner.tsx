import { useAtom } from "jotai";
import { isInstallBannerDismissedAtom } from "@/atoms/mobileAtoms";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { Button } from "@/components/ui/button";
import { Download, X, Smartphone } from "lucide-react";

export function MobileInstallBanner() {
  const [isDismissed, setIsDismissed] = useAtom(isInstallBannerDismissedAtom);
  const { canInstall, isInstalled, isDesktop, promptInstall } = usePwaInstall();

  if (isDesktop || isInstalled || isDismissed || !canInstall) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      localStorage.setItem("triad_pwa_banner_dismissed", "true");
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstall = async () => {
    await promptInstall();
  };

  return (
    <div
      className="relative z-30 flex items-center justify-between gap-2 border-b border-primary/20 bg-primary/10 px-3 py-2 text-xs backdrop-blur-xs transition-all"
      data-testid="mobile-pwa-install-banner"
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs">
          <Smartphone className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1 truncate">
          <span className="font-semibold text-foreground">Install Triad</span>
          <span className="ml-1.5 hidden sm:inline text-muted-foreground">
            Full screen & faster access
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          size="sm"
          className="h-7 px-2.5 text-xs font-medium gap-1 shadow-xs"
          onClick={handleInstall}
        >
          <Download className="h-3 w-3" />
          Install
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground"
          onClick={handleDismiss}
          aria-label="Dismiss banner"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
