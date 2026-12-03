import { useAtom } from "jotai";
import { isInstallAppDialogOpenAtom } from "@/atoms/mobileAtoms";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
// @ts-ignore
import logo from "../../../assets/logo.svg";
import {
  Share,
  PlusSquare,
  Download,
  CheckCircle2,
  Sparkles,
  Maximize2,
} from "lucide-react";

export function InstallAppDialog() {
  const [isOpen, setIsOpen] = useAtom(isInstallAppDialogOpenAtom);
  const { isInstalled, isIos, hasNativePrompt, promptInstall } =
    usePwaInstall();

  const handleInstallClick = async () => {
    await promptInstall();
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-w-sm rounded-2xl border border-border/80 bg-background/95 p-5 shadow-2xl backdrop-blur-md">
        <DialogHeader className="flex flex-col items-center text-center">
          <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/60 p-2 shadow-inner border border-border/60">
            <img src={logo} alt="Triad" className="h-10 w-10" />
            <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
              <Download className="h-3 w-3" />
            </div>
          </div>
          <DialogTitle className="text-base font-bold tracking-tight">
            Install Triad Web App
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-1">
            Install on your mobile device for full-screen mode, no browser bars,
            and instant access.
          </DialogDescription>
        </DialogHeader>

        {isInstalled ? (
          <div className="my-4 flex items-center justify-center gap-2 rounded-xl bg-emerald-500/10 p-4 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>Triad is already installed on this device!</span>
          </div>
        ) : isIos ? (
          <div className="my-3 space-y-3">
            <div className="rounded-xl border border-border/60 bg-muted/30 p-3 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary">
                  1
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  Tap the <strong className="text-foreground">Share</strong>{" "}
                  button in Safari’s bottom toolbar (
                  <Share className="inline h-3.5 w-3.5 mx-0.5 text-primary" />
                  ).
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary">
                  2
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  Scroll down the share sheet and tap{" "}
                  <strong className="text-foreground">
                    Add to Home Screen
                  </strong>{" "}
                  (
                  <PlusSquare className="inline h-3.5 w-3.5 mx-0.5 text-primary" />
                  ).
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary">
                  3
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  Tap <strong className="text-foreground">Add</strong> in the
                  top right corner to confirm.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Maximize2 className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Launches standalone in full screen like a native app</span>
            </div>
          </div>
        ) : hasNativePrompt ? (
          <div className="my-4 space-y-3">
            <div className="flex items-center gap-2 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
              <Sparkles className="h-4 w-4 text-primary shrink-0" />
              <span>Tap below to add Triad directly to your home screen.</span>
            </div>
            <Button
              className="w-full gap-2 h-10 font-semibold"
              onClick={handleInstallClick}
            >
              <Download className="h-4 w-4" />
              Install Web App
            </Button>
          </div>
        ) : (
          <div className="my-3 space-y-3">
            <div className="rounded-xl border border-border/60 bg-muted/30 p-3 space-y-2 text-xs">
              <p className="text-muted-foreground">
                In your browser menu (
                <strong className="text-foreground">⋮</strong> or{" "}
                <strong className="text-foreground">⋯</strong>), tap{" "}
                <strong className="text-foreground">Install app</strong> or{" "}
                <strong className="text-foreground">Add to Home screen</strong>.
              </p>
            </div>
            <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Maximize2 className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Full-screen standalone workspace experience</span>
            </div>
          </div>
        )}

        <div className="mt-2 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsOpen(false)}
            className="w-full text-xs text-muted-foreground"
          >
            {isInstalled ? "Done" : "Got it"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
