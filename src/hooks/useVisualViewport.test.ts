import { describe, expect, it, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useVisualViewport } from "./useVisualViewport";

describe("useVisualViewport", () => {
  const originalVisualViewport = window.visualViewport;
  const originalInnerHeight = window.innerHeight;

  afterEach(() => {
    Object.defineProperty(window, "visualViewport", {
      value: originalVisualViewport,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", {
      value: originalInnerHeight,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("falls back gracefully when visualViewport is not defined", () => {
    Object.defineProperty(window, "visualViewport", {
      value: undefined,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", {
      value: 700,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, "innerWidth", {
      value: 390,
      writable: true,
      configurable: true,
    });

    const { result } = renderHook(() => useVisualViewport());
    expect(result.current.height).toBe(700);
    expect(result.current.width).toBe(390);
    expect(result.current.isKeyboardOpen).toBe(false);
  });

  it("updates when visualViewport resize event triggers and detects keyboard open", () => {
    const listeners: Record<string, () => void> = {};
    const mockVisualViewport = {
      height: 800,
      width: 400,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
      addEventListener: vi.fn((event: string, cb: () => void) => {
        listeners[event] = cb;
      }),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };

    Object.defineProperty(window, "visualViewport", {
      value: mockVisualViewport,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", {
      value: 800,
      writable: true,
      configurable: true,
    });

    const { result } = renderHook(() => useVisualViewport());
    expect(result.current.height).toBe(800);
    expect(result.current.isKeyboardOpen).toBe(false);

    // Simulate virtual keyboard popping up (height drops from 800 to 450, drop = 350 >= 150)
    mockVisualViewport.height = 450;
    act(() => {
      listeners["resize"]?.();
    });

    expect(result.current.height).toBe(450);
    expect(result.current.isKeyboardOpen).toBe(true);

    // Simulate keyboard closing
    mockVisualViewport.height = 800;
    act(() => {
      listeners["resize"]?.();
    });

    expect(result.current.height).toBe(800);
    expect(result.current.isKeyboardOpen).toBe(false);
  });
});
