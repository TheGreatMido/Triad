import "@testing-library/jest-dom/vitest";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { MobileInstallBanner } from "./MobileInstallBanner";
import {
  isInstallBannerDismissedAtom,
  isPwaInstalledAtom,
} from "@/atoms/mobileAtoms";

describe("MobileInstallBanner", () => {
  const originalElectron = (window as unknown as { electron?: unknown })
    .electron;

  beforeEach(() => {
    (window as unknown as { electron?: unknown }).electron = {
      isWebClient: true,
      isDesktop: false,
    };
    localStorage.clear();
  });

  afterEach(() => {
    (window as unknown as { electron?: unknown }).electron = originalElectron;
    vi.restoreAllMocks();
  });

  it("renders install banner when in web client and installable", () => {
    const store = createStore();
    store.set(isInstallBannerDismissedAtom, false);
    store.set(isPwaInstalledAtom, false);

    render(
      <Provider store={store}>
        <MobileInstallBanner />
      </Provider>,
    );

    expect(screen.getByTestId("mobile-pwa-install-banner")).toBeInTheDocument();
    expect(screen.getByText("Install Triad")).toBeInTheDocument();
  });

  it("does not render when running inside desktop Electron app", () => {
    (window as unknown as { electron?: unknown }).electron = {
      isDesktop: true,
      isWebClient: false,
    };

    const store = createStore();
    store.set(isInstallBannerDismissedAtom, false);
    store.set(isPwaInstalledAtom, false);

    render(
      <Provider store={store}>
        <MobileInstallBanner />
      </Provider>,
    );

    expect(
      screen.queryByTestId("mobile-pwa-install-banner"),
    ).not.toBeInTheDocument();
  });

  it("hides when the user clicks the dismiss button", async () => {
    const store = createStore();
    store.set(isInstallBannerDismissedAtom, false);
    store.set(isPwaInstalledAtom, false);

    render(
      <Provider store={store}>
        <MobileInstallBanner />
      </Provider>,
    );

    const dismissButton = screen.getByRole("button", {
      name: /Dismiss banner/i,
    });
    await userEvent.click(dismissButton);

    expect(
      screen.queryByTestId("mobile-pwa-install-banner"),
    ).not.toBeInTheDocument();
    expect(localStorage.getItem("triad_pwa_banner_dismissed")).toBe("true");
  });
});
