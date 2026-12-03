import "@testing-library/jest-dom/vitest";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { InstallAppDialog } from "./InstallAppDialog";
import { isInstallAppDialogOpenAtom } from "@/atoms/mobileAtoms";

describe("InstallAppDialog", () => {
  const originalElectron = (window as unknown as { electron?: unknown })
    .electron;
  const originalNavigator = window.navigator;

  beforeEach(() => {
    (window as unknown as { electron?: unknown }).electron = {
      isWebClient: true,
      isDesktop: false,
    };
  });

  afterEach(() => {
    (window as unknown as { electron?: unknown }).electron = originalElectron;
    Object.defineProperty(window, "navigator", {
      value: originalNavigator,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("renders iOS step-by-step instructions on iOS devices", () => {
    Object.defineProperty(window, "navigator", {
      value: {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15",
        standalone: false,
      },
      writable: true,
      configurable: true,
    });

    const store = createStore();
    store.set(isInstallAppDialogOpenAtom, true);

    render(
      <Provider store={store}>
        <InstallAppDialog />
      </Provider>,
    );

    expect(screen.getByText("Install Triad Web App")).toBeInTheDocument();
    expect(screen.getByText(/Safari’s bottom toolbar/i)).toBeInTheDocument();
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
  });

  it("closes the dialog when clicking the Got it button", async () => {
    const store = createStore();
    store.set(isInstallAppDialogOpenAtom, true);

    render(
      <Provider store={store}>
        <InstallAppDialog />
      </Provider>,
    );

    const gotItButton = screen.getByRole("button", { name: /Got it/i });
    await userEvent.click(gotItButton);

    expect(store.get(isInstallAppDialogOpenAtom)).toBe(false);
  });
});
