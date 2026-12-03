import { describe, expect, it } from "vitest";
import { polyfillCryptoRandomUUID, polyfillSafeWebSocket } from "./polyfills";
import { sha256Hex, sha256Pure } from "./browser_hash";

describe("polyfills", () => {
  it("provides crypto.randomUUID when missing or invalid", () => {
    polyfillCryptoRandomUUID();
    expect(typeof globalThis.crypto.randomUUID).toBe("function");

    const uuid1 = globalThis.crypto.randomUUID();
    const uuid2 = globalThis.crypto.randomUUID();

    expect(uuid1).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(uuid2).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(uuid1).not.toBe(uuid2);
  });

  it("successfully polyfills when globalThis.crypto is frozen/non-extensible", () => {
    const originalCrypto = globalThis.crypto;
    const frozenCrypto = Object.freeze({
      getRandomValues: (arr: Uint8Array) => arr,
    });
    Object.defineProperty(globalThis, "crypto", {
      value: frozenCrypto,
      configurable: true,
      writable: true,
    });

    polyfillCryptoRandomUUID();
    expect(typeof globalThis.crypto.randomUUID).toBe("function");
    const uuid = globalThis.crypto.randomUUID();
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    Object.defineProperty(globalThis, "crypto", {
      value: originalCrypto,
      configurable: true,
      writable: true,
    });
  });

  it("safely handles invalid WebSocket URLs like localhost:undefined without throwing", () => {
    class MockNativeWebSocket {
      url: string;
      protocols?: string | string[];
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;
      readyState = 0;
      constructor(url: string | URL, protocols?: string | string[]) {
        if (String(url).includes(":undefined")) {
          throw new DOMException("The URL is invalid.", "SyntaxError");
        }
        this.url = String(url);
        this.protocols = protocols;
      }
      send() {}
      close() {}
      addEventListener() {}
      removeEventListener() {}
    }

    const originalWS = (globalThis as any).WebSocket;
    (globalThis as any).WebSocket = MockNativeWebSocket;

    try {
      polyfillSafeWebSocket();
      expect(typeof globalThis.WebSocket).toBe("function");

      // Instantiating with an invalid undefined-port URL (e.g. Vite HMR fallback) must not throw
      const invalidWs = new (globalThis.WebSocket as any)(
        "ws://localhost:undefined/?token=_4jT0ABKTg-6",
        "vite-hmr",
      );
      expect(invalidWs).toBeDefined();
      expect(invalidWs.readyState).toBe(globalThis.WebSocket.CLOSED);
      expect(invalidWs instanceof (globalThis.WebSocket as any)).toBe(true);

      // Should accept event listeners without throwing
      let listenerCalled = false;
      invalidWs.addEventListener("open", () => {
        listenerCalled = true;
      });
      expect(listenerCalled).toBe(false);
      expect(() => invalidWs.send("test")).not.toThrow();
      expect(() => invalidWs.close()).not.toThrow();

      // Valid URL should construct normally
      const validWs = new (globalThis.WebSocket as any)(
        "ws://localhost:44444/__ipc_ws",
      );
      expect(validWs).toBeDefined();
      expect(validWs.url).toBe("ws://localhost:44444/__ipc_ws");
    } finally {
      (globalThis as any).WebSocket = originalWS;
    }
  });
});

describe("browser_hash", () => {
  it("sha256Pure correctly computes known hashes", () => {
    // Known test vectors
    expect(sha256Pure("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256Pure("hello world")).toBe(
      "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9",
    );
    expect(sha256Pure("The quick brown fox jumps over the lazy dog")).toBe(
      "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592",
    );
  });

  it("sha256Hex matches sha256Pure output", async () => {
    const input = "test sha256 hash consistency across environments";
    const hex = await sha256Hex(input);
    const pure = sha256Pure(input);
    expect(hex).toBe(pure);
  });
});
