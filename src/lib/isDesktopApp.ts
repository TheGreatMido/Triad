/**
 * Returns true if running within the desktop Electron shell, or false
 * if running in a standard web browser (e.g. connected to the remote web instance).
 */
export function isDesktopApp(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const electron = (
    window as unknown as {
      electron?: { isDesktop?: boolean; isWebClient?: boolean };
    }
  ).electron;

  if (electron?.isWebClient) {
    return false;
  }
  if (electron?.isDesktop === true) {
    return true;
  }
  if (electron?.isDesktop === false) {
    return false;
  }

  const nav =
    (window as unknown as { navigator?: Navigator }).navigator ??
    (typeof navigator !== "undefined" ? navigator : undefined);

  if (nav?.userAgent) {
    return /Electron/i.test(nav.userAgent);
  }

  return false;
}
