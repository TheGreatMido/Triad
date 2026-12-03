import { describe, expect, it, afterEach, vi } from "vitest";
import { isStandaloneApp, isIosDevice, registerPwaServiceWorker } from "./pwa";

describe("pwa utilities", () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    globalThis.window = originalWindow;
    globalThis.navigator = originalNavigator;
    vi.restoreAllMocks();
  });

  describe("isStandaloneApp", () => {
    it("returns false when window is undefined", () => {
      // @ts-expect-error simulating undefined window
      delete globalThis.window;
      expect(isStandaloneApp()).toBe(false);
    });

    it("returns true when navigator.standalone is true (iOS Safari PWA)", () => {
      globalThis.window = {
        navigator: { standalone: true },
      } as unknown as Window & typeof globalThis;
      expect(isStandaloneApp()).toBe(true);
    });

    it("returns true when display-mode matches standalone", () => {
      globalThis.window = {
        navigator: { standalone: false },
        matchMedia: vi.fn().mockImplementation((query: string) => ({
          matches: query.includes("display-mode: standalone"),
        })),
      } as unknown as Window & typeof globalThis;
      expect(isStandaloneApp()).toBe(true);
    });

    it("returns false in a standard browser tab", () => {
      globalThis.window = {
        navigator: { standalone: false },
        matchMedia: vi.fn().mockReturnValue({ matches: false }),
      } as unknown as Window & typeof globalThis;
      expect(isStandaloneApp()).toBe(false);
    });
  });

  describe("isIosDevice", () => {
    it("detects iPhone user agent", () => {
      globalThis.window = {
        navigator: {
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
        },
      } as unknown as Window & typeof globalThis;
      expect(isIosDevice()).toBe(true);
    });

    it("detects iPad with desktop user agent but touch support", () => {
      globalThis.window = {
        navigator: {
          userAgent:
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Safari/605.1.15",
          maxTouchPoints: 5,
        },
      } as unknown as Window & typeof globalThis;
      expect(isIosDevice()).toBe(true);
    });

    it("returns false for standard desktop Mac", () => {
      globalThis.window = {
        navigator: {
          userAgent:
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          maxTouchPoints: 0,
        },
      } as unknown as Window & typeof globalThis;
      expect(isIosDevice()).toBe(false);
    });

    it("returns false for Windows Chrome", () => {
      globalThis.window = {
        navigator: {
          userAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          maxTouchPoints: 0,
        },
      } as unknown as Window & typeof globalThis;
      expect(isIosDevice()).toBe(false);
    });
  });

  describe("registerPwaServiceWorker", () => {
    it("bypasses registration when running in desktop Electron app", () => {
      const registerMock = vi.fn();
      globalThis.window = {
        electron: { isDesktop: true },
        navigator: {
          serviceWorker: {
            register: registerMock,
          },
        },
      } as unknown as Window & typeof globalThis;

      registerPwaServiceWorker();
      expect(registerMock).not.toHaveBeenCalled();
    });

    it("registers service worker when running in web client", () => {
      const registerMock = vi.fn().mockResolvedValue({
        addEventListener: vi.fn(),
      });
      globalThis.window = {
        electron: { isWebClient: true, isDesktop: false },
        document: { readyState: "complete" },
        navigator: {
          serviceWorker: {
            register: registerMock,
          },
        },
      } as unknown as Window & typeof globalThis;

      registerPwaServiceWorker();
      expect(registerMock).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    });
  });
});
