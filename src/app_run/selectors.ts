import type { RuntimeMode2 } from "@/lib/schemas";
import type { AppRunRemoteSnapshot } from "./transport";
import type { PreviewAuthStatus } from "./state";

export interface AppExit {
  appId: number;
  exitCode: number | null;
  timestamp: number;
}

export type AppUrlState =
  | {
      appUrl: string;
      previewAuth?: PreviewAuthStatus;
      appId: number;
      originalUrl: string;
      mode: RuntimeMode2;
    }
  | {
      appUrl: null;
      previewAuth?: undefined;
      appId: null;
      originalUrl: null;
      mode: null;
    };

export const EMPTY_APP_URL: AppUrlState = {
  appUrl: null,
  appId: null,
  originalUrl: null,
  mode: null,
};

export function resolvePreviewUrlForClient(rawUrl: string): string {
  if (typeof window === "undefined" || !window.location?.hostname) {
    return rawUrl;
  }
  const currentHost = window.location.hostname;
  if (
    !currentHost ||
    currentHost === "localhost" ||
    currentHost === "127.0.0.1" ||
    currentHost.endsWith(".localhost")
  ) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname.endsWith(".localhost")
    ) {
      parsed.hostname = currentHost;
      return parsed.toString();
    }
  } catch {
    // If not a valid URL, return as is
  }
  return rawUrl;
}

export function selectRemoteAppUrl(state: AppRunRemoteSnapshot): AppUrlState {
  if (
    (state.phase !== "ready" && state.phase !== "reloading") ||
    state.url === null
  ) {
    return EMPTY_APP_URL;
  }
  return {
    appUrl: resolvePreviewUrlForClient(state.url.appUrl),
    ...(state.url.previewAuth ? { previewAuth: state.url.previewAuth } : {}),
    appId: state.appId,
    originalUrl: resolvePreviewUrlForClient(state.url.originalUrl),
    mode: state.url.mode,
  };
}

export function selectRemoteAppExit(
  state: AppRunRemoteSnapshot,
): AppExit | null {
  return state.exit?.timestamp === null || !state.exit
    ? null
    : {
        appId: state.appId,
        exitCode: state.exit.exitCode,
        timestamp: state.exit.timestamp,
      };
}
