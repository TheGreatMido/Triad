import "@testing-library/jest-dom/vitest";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoadingScreen, TriadLogEntry } from "./LoadingScreen";

describe("LoadingScreen", () => {
  beforeEach(() => {
    window.__triadLogs = [];
    window.__triadLogListeners = [];
  });

  afterEach(() => {
    delete window.__triadLogs;
    delete window.__triadLogListeners;
    vi.restoreAllMocks();
  });

  it("renders with initial logs from window.__triadLogs", () => {
    window.__triadLogs = [
      {
        id: 1,
        time: "10:00:00.000",
        level: "log",
        text: "[Triad] Initializing runtime",
      },
      {
        id: 2,
        time: "10:00:00.100",
        level: "warn",
        text: "[Session] Connection pending",
      },
    ];

    render(<LoadingScreen title="Connecting session..." />);

    expect(screen.getByTestId("triad-loading-screen")).toBeInTheDocument();
    expect(screen.getByText("Connecting session...")).toBeInTheDocument();
    expect(
      screen.getByText("[Triad] Initializing runtime"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("[Session] Connection pending"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 entries")).toBeInTheDocument();
  });

  it("dynamically appends logs as window.__triadLogListeners are notified", () => {
    render(<LoadingScreen />);

    expect(screen.getByText("Waiting for startup logs...")).toBeInTheDocument();

    const newLog: TriadLogEntry = {
      id: 10,
      time: "10:00:01.000",
      level: "log",
      text: "[Remote IPC] WebSocket opened",
    };

    act(() => {
      window.__triadLogListeners?.forEach((fn) => fn(newLog));
    });

    expect(
      screen.getByText("[Remote IPC] WebSocket opened"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 entries")).toBeInTheDocument();
  });

  it("shows reload button and error styling when error log arrives", () => {
    render(<LoadingScreen />);

    const errorLog: TriadLogEntry = {
      id: 99,
      time: "10:00:02.000",
      level: "error",
      text: "Failed to connect to backend",
    };

    act(() => {
      window.__triadLogListeners?.forEach((fn) => fn(errorLog));
    });

    const errorElement = screen.getByText("Failed to connect to backend");
    expect(errorElement).toBeInTheDocument();
    expect(errorElement).toHaveClass("text-rose-400");
    expect(screen.getByText("Reload Page")).toBeInTheDocument();
  });

  it("copies logs to clipboard when copy button is clicked", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: writeTextMock,
      },
      writable: true,
      configurable: true,
    });

    window.__triadLogs = [
      {
        id: 1,
        time: "10:00:00.000",
        level: "log",
        text: "Log line 1",
      },
    ];

    render(<LoadingScreen />);

    const copyBtn = screen.getByRole("button", { name: /copy/i });
    await user.click(copyBtn);

    expect(writeTextMock).toHaveBeenCalledWith(
      "[10:00:00.000] [LOG] Log line 1",
    );
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });
});
