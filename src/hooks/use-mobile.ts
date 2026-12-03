import { useEffect, useState } from "react";
import { isMobileOrSmallScreen } from "@/lib/deviceDetection";

/**
 * React hook that returns true when a small screen or mobile device is detected.
 * Updates reactively on window resize, orientation change, or media query changes.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    isMobileOrSmallScreen(),
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(isMobileOrSmallScreen());
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);

    const mql = window.matchMedia?.("(max-width: 767px)");
    if (mql) {
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", handleResize);
      } else if (
        typeof (mql as unknown as { addListener?: (fn: () => void) => void })
          .addListener === "function"
      ) {
        (
          mql as unknown as { addListener: (fn: () => void) => void }
        ).addListener(handleResize);
      }
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
      if (mql) {
        if (typeof mql.removeEventListener === "function") {
          mql.removeEventListener("change", handleResize);
        } else if (
          typeof (
            mql as unknown as { removeListener?: (fn: () => void) => void }
          ).removeListener === "function"
        ) {
          (
            mql as unknown as { removeListener: (fn: () => void) => void }
          ).removeListener(handleResize);
        }
      }
    };
  }, []);

  return isMobile;
}

export const useIsMobileOrSmallScreen = useIsMobile;
