import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { usePwaInstall } from "./usePwaInstall";
import { isInstallAppDialogOpenAtom } from "@/atoms/mobileAtoms";
import type { ReactNode } from "react";

function createTestWrapper() {
  const store = createStore();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  return { store, Wrapper };
}

describe("usePwaInstall", () => {
  const originalElectron = (window as unknown as { electron?: unknown })
    .electron;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    // Default to web client environment for testing
    (window as unknown as { electron?: unknown }).electron = {
      isWebClient: true,
      isDesktop: false,
    };
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    (window as unknown as { electron?: unknown }).electron = originalElectron;
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("identifies installable state in web client", () => {
    const { Wrapper } = createTestWrapper();
    const { result } = renderHook(() => usePwaInstall(), { wrapper: Wrapper });

    expect(result.current.isDesktop).toBe(false);
    expect(result.current.isInstalled).toBe(false);
    expect(result.current.canInstall).toBe(true);
    expect(result.current.hasNativePrompt).toBe(false);
  });

  it("disables installation inside desktop Electron app", () => {
    (window as unknown as { electron?: unknown }).electron = {
      isDesktop: true,
      isWebClient: false,
    };
    const { Wrapper } = createTestWrapper();
    const { result } = renderHook(() => usePwaInstall(), { wrapper: Wrapper });

    expect(result.current.isDesktop).toBe(true);
    expect(result.current.canInstall).toBe(false);
  });

  it("captures beforeinstallprompt event and triggers native prompt", async () => {
    const { Wrapper } = createTestWrapper();
    const { result } = renderHook(() => usePwaInstall(), { wrapper: Wrapper });

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const mockPromptEvent = new Event("beforeinstallprompt");
    Object.assign(mockPromptEvent, {
      prompt: promptMock,
      userChoice: Promise.resolve({ outcome: "accepted", platform: "web" }),
    });

    act(() => {
      window.dispatchEvent(mockPromptEvent);
    });

    expect(result.current.hasNativePrompt).toBe(true);

    let installedResult: boolean | undefined;
    await act(async () => {
      installedResult = await result.current.promptInstall();
    });

    expect(promptMock).toHaveBeenCalled();
    expect(installedResult).toBe(true);
    expect(result.current.isInstalled).toBe(true);
  });

  it("handles appinstalled event by marking app as installed", () => {
    const { Wrapper } = createTestWrapper();
    const { result } = renderHook(() => usePwaInstall(), { wrapper: Wrapper });

    expect(result.current.isInstalled).toBe(false);

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canInstall).toBe(false);
  });

  it("opens install guide dialog when native prompt is unavailable", async () => {
    const { store, Wrapper } = createTestWrapper();
    const { result } = renderHook(() => usePwaInstall(), { wrapper: Wrapper });

    expect(store.get(isInstallAppDialogOpenAtom)).toBe(false);

    await act(async () => {
      await result.current.promptInstall();
    });

    expect(store.get(isInstallAppDialogOpenAtom)).toBe(true);
  });
});
