import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChatMessage from "./ChatMessage";
import type { Message } from "@/ipc/types";

const mocks = vi.hoisted(() => ({
  isMobile: false,
  copyMessageContent: vi.fn(),
  sendPreviewEvent: vi.fn(),
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => mocks.isMobile,
}));

vi.mock("@/hooks/useStreamChat", () => ({
  useStreamChat: () => ({ isStreaming: false }),
}));

vi.mock("@/hooks/useVersions", () => ({
  useVersions: () => ({ versions: [], refreshVersions: vi.fn() }),
}));

vi.mock("@/hooks/useVersionPreview", () => ({
  useVersionPreview: () => ({
    state: { type: "idle" },
    projection: { capabilities: { canRestore: true } },
    send: mocks.sendPreviewEvent,
  }),
}));

vi.mock("@/hooks/useChatStream", () => ({
  useChatStreamHasPreview: () => false,
}));

vi.mock("@/hooks/useCopyToClipboard", () => ({
  useCopyToClipboard: () => ({
    copyMessageContent: mocks.copyMessageContent,
    copied: false,
  }),
}));

vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return {
    ...actual,
    useAtomValue: vi.fn(() => 1),
  };
});

describe("ChatMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMobile = false;
  });

  const userMessage: Message = {
    id: 1,
    role: "user",
    content: "Describe the app in detail as it currently exists",
    createdAt: "2026-09-17T19:42:00.000Z",
  };

  it("renders rounded chat bubble and mobile actions on mobile", () => {
    mocks.isMobile = true;

    render(<ChatMessage message={userMessage} isLastMessage={false} />);

    expect(
      screen.getByText("Describe the app in detail as it currently exists"),
    ).toBeDefined();
    // Restore button is rendered on mobile
    expect(screen.getByTestId("restore-to-message-button")).toBeDefined();
    // Copy button is rendered on mobile
    expect(screen.getByLabelText("Copy prompt")).toBeDefined();
  });

  it("renders desktop chat bubble on desktop", () => {
    mocks.isMobile = false;

    render(<ChatMessage message={userMessage} isLastMessage={false} />);

    expect(
      screen.getByText("Describe the app in detail as it currently exists"),
    ).toBeDefined();
    expect(screen.getByTestId("restore-to-message-button")).toBeDefined();
  });
});
