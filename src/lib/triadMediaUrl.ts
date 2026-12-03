/**
 * Builds a triad-media:// protocol URL for serving media files in Electron,
 * or an HTTP media endpoint when accessed via a web browser.
 */
export function buildTriadMediaUrl(appPath: string, fileName: string): string {
  if (
    typeof window !== "undefined" &&
    window.location &&
    (window.location.protocol === "http:" ||
      window.location.protocol === "https:")
  ) {
    return `${window.location.origin}/__triad_media/path/${encodeURIComponent(appPath)}/${encodeURIComponent(fileName)}`;
  }
  return `triad-media://media/${encodeURIComponent(appPath)}/.triad/media/${encodeURIComponent(fileName)}`;
}

/**
 * Builds a renderer-safe media URL whose filesystem path is resolved in main.
 */
export function buildTriadMediaUrlForApp(
  appId: number,
  fileName: string,
): string {
  if (
    typeof window !== "undefined" &&
    window.location &&
    (window.location.protocol === "http:" ||
      window.location.protocol === "https:")
  ) {
    return `${window.location.origin}/__triad_media/app/${appId}/${encodeURIComponent(fileName)}`;
  }
  return `triad-media://media/app-id/${appId}/.triad/media/${encodeURIComponent(fileName)}`;
}

/**
 * Builds a versioned URL for a bounded media-library thumbnail derivative.
 * The source version lets Chromium cache the derivative without showing stale
 * content after an image is replaced in place.
 */
export function buildTriadMediaThumbnailUrl(
  appPath: string,
  fileName: string,
  modifiedAtMs: number,
  sizeBytes: number,
): string {
  const url = new URL(buildTriadMediaUrl(appPath, fileName));
  url.searchParams.set("thumbnail", "1");
  url.searchParams.set("v", `${modifiedAtMs}:${sizeBytes}`);
  return url.toString();
}
