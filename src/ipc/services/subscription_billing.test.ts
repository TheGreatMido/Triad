import { expect, it } from "vitest";
import type { UserSettings } from "@/lib/schemas";
import { subscriptionBillingKey } from "./subscription_billing";
it.each(["build", "ask", "plan", "local-agent"] as const)(
  "captures the shared subscription billing key for %s",
  (selectedChatMode) => {
    for (const enableTriadPro of [true, false]) {
      const settings = {
        selectedChatMode,
        enableTriadPro,
        providerSettings: { auto: { apiKey: { value: "accepted-test-key" } } },
      } as unknown as UserSettings;
      expect(subscriptionBillingKey(settings)).toBe(
        enableTriadPro && selectedChatMode === "local-agent"
          ? "accepted-test-key"
          : null,
      );
    }
  },
);
