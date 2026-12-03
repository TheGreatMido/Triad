/**
 * Device and environment detection utilities.
 * Identifies mobile devices, small screens, and viewport constraints.
 */

export function isMobileOrSmallScreen(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  // 1. Check URL query override if present: ?layout=mobile / ?layout=desktop
  // or ?view=mobile / ?view=desktop (useful for testing and remote forcing)
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const layout = searchParams.get("layout") || searchParams.get("view");
    if (layout === "mobile") return true;
    if (layout === "desktop") return false;
  } catch {
    // Ignore URL parsing errors
  }

  // 2. Check window viewport width (< 768px matches standard Tailwind md breakpoint)
  if (typeof window.innerWidth === "number" && window.innerWidth < 768) {
    return true;
  }

  // 3. Check CSS media query
  try {
    if (window.matchMedia?.("(max-width: 767px)").matches) {
      return true;
    }
  } catch {
    // Fallback if matchMedia is unavailable
  }

  // 4. Check userAgent for mobile devices & tablets
  const nav =
    (window as unknown as { navigator?: Navigator }).navigator ??
    (typeof navigator !== "undefined" ? navigator : undefined);

  const userAgent = nav?.userAgent ?? "";
  const isMobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      userAgent,
    );

  if (isMobileUA) {
    // If mobile user agent, treat as mobile unless clearly a huge desktop screen
    if (typeof window.innerWidth === "number") {
      return window.innerWidth < 1024;
    }
    return true;
  }

  // 5. Check touch capability combined with small/medium viewport
  const maxTouchPoints = nav?.maxTouchPoints ?? 0;
  if (
    maxTouchPoints > 0 &&
    typeof window.innerWidth === "number" &&
    window.innerWidth < 1024
  ) {
    return true;
  }

  return false;
}
