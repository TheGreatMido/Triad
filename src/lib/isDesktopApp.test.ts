import { describe, expect, it, afterEach } from "vitest";
import { isDesktopApp } from "./isDesktopApp";

describe("isDesktopApp", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it("returns false if window is undefined", () => {
    // @ts-expect-error simulating non-browser/non-DOM environment
    delete globalThis.window;
    expect(isDesktopApp()).toBe(false);
  });

  it("returns false if window.electron.isWebClient is true", () => {
    globalThis.window = {
      electron: {
        isWebClient: true,
        isDesktop: false,
      },
    } as unknown as Window & typeof globalThis;
    expect(isDesktopApp()).toBe(false);
  });

  it("returns true if window.electron.isDesktop is true", () => {
    globalThis.window = {
      electron: {
        isDesktop: true,
      },
    } as unknown as Window & typeof globalThis;
    expect(isDesktopApp()).toBe(true);
  });

  it("returns false if window.electron.isDesktop is false", () => {
    globalThis.window = {
      electron: {
        isDesktop: false,
      },
    } as unknown as Window & typeof globalThis;
    expect(isDesktopApp()).toBe(false);
  });

  it("detects electron in userAgent if window.electron does not specify isDesktop", () => {
    globalThis.window = {
      navigator: {
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Electron/28.0.0 Safari/537.36",
      },
    } as unknown as Window & typeof globalThis;
    expect(isDesktopApp()).toBe(true);
  });

  it("returns false for standard browser userAgent", () => {
    globalThis.window = {
      navigator: {
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36",
      },
    } as unknown as Window & typeof globalThis;
    expect(isDesktopApp()).toBe(false);
  });
});
