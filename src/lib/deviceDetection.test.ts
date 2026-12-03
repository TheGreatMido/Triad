import { describe, expect, it, afterEach } from "vitest";
import { isMobileOrSmallScreen } from "./deviceDetection";

describe("deviceDetection - isMobileOrSmallScreen", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it("returns false if window is undefined", () => {
    // @ts-expect-error simulating non-DOM environment
    delete globalThis.window;
    expect(isMobileOrSmallScreen()).toBe(false);
  });

  it("returns true when innerWidth is less than 768px", () => {
    globalThis.window = {
      innerWidth: 390,
      location: { search: "" },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(true);
  });

  it("returns false on desktop resolution without mobile userAgent", () => {
    globalThis.window = {
      innerWidth: 1440,
      location: { search: "" },
      navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(false);
  });

  it("returns true on iPhone userAgent", () => {
    globalThis.window = {
      innerWidth: 414,
      location: { search: "" },
      navigator: {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(true);
  });

  it("returns true on Android userAgent", () => {
    globalThis.window = {
      innerWidth: 412,
      location: { search: "" },
      navigator: {
        userAgent:
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36",
      },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(true);
  });

  it("honors URL layout=mobile override even on large screens", () => {
    globalThis.window = {
      innerWidth: 1920,
      location: { search: "?layout=mobile" },
      navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(true);
  });

  it("honors URL layout=desktop override even on small screens", () => {
    globalThis.window = {
      innerWidth: 375,
      location: { search: "?layout=desktop" },
      navigator: { userAgent: "iPhone" },
    } as unknown as Window & typeof globalThis;
    expect(isMobileOrSmallScreen()).toBe(false);
  });
});
