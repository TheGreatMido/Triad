import { describe, expect, it } from "vitest";
import { projectAppRunRemoteSnapshot } from "./transport";
import type { AppRunInvocationRef, RunState } from "./state";
import {
  resolvePreviewUrlForClient,
  selectRemoteAppExit,
  selectRemoteAppUrl,
} from "./selectors";

const invocationRef: AppRunInvocationRef = {
  kind: "app-run",
  entityKey: 7,
  operationId: "run-1",
};

function snapshot(state: RunState) {
  return projectAppRunRemoteSnapshot(7, 1, state);
}

describe("app-run remote selectors", () => {
  it("exposes ready and reloading URLs as a running-server signal", () => {
    const url = {
      appUrl: "http://app-7.localhost:4200",
      previewAuth: { provider: "supabase", state: "pending" } as const,
      originalUrl: "http://localhost:3200",
      mode: "host" as const,
    };

    for (const state of [
      { type: "ready", appId: 7, invocationRef, url },
      {
        type: "reloading",
        appId: 7,
        invocationRef,
        reason: "manual",
        url,
      },
    ] satisfies RunState[]) {
      expect(selectRemoteAppUrl(snapshot(state))).toEqual({ ...url, appId: 7 });
    }
  });

  it("projects only an observed process exit", () => {
    expect(
      selectRemoteAppExit(
        snapshot({
          type: "stopped",
          appId: 7,
          invocationRef,
          exitCode: 1,
          timestamp: 100,
        }),
      ),
    ).toEqual({ appId: 7, exitCode: 1, timestamp: 100 });
    expect(
      selectRemoteAppExit(
        snapshot({
          type: "errored",
          appId: 7,
          invocationRef,
          error: { message: "failed" },
        }),
      ),
    ).toBeNull();
  });

  it("resolves preview URL for remote clients while keeping localhost for local desktop", () => {
    // When window is localhost or missing
    expect(resolvePreviewUrlForClient("http://localhost:42101")).toBe(
      "http://localhost:42101",
    );
    expect(resolvePreviewUrlForClient("http://app-1.localhost:42101")).toBe(
      "http://app-1.localhost:42101",
    );

    // When accessed remotely via Tailscale or LAN
    const originalWindow = globalThis.window;
    try {
      globalThis.window = {
        location: {
          hostname: "science.tailf04f8f.ts.net",
        } as Location,
      } as unknown as Window & typeof globalThis;

      expect(resolvePreviewUrlForClient("http://localhost:42101/")).toBe(
        "http://science.tailf04f8f.ts.net:42101/",
      );
      expect(
        resolvePreviewUrlForClient("http://app-1.localhost:42101/test"),
      ).toBe("http://science.tailf04f8f.ts.net:42101/test");
    } finally {
      globalThis.window = originalWindow;
    }
  });
});
