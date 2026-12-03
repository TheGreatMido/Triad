/**
 * Browser polyfills for non-secure / remote HTTP contexts.
 *
 * When accessed remotely over plain HTTP (such as Tailscale or local IP),
 * browsers do not consider the origin a Secure Context (`window.isSecureContext === false`).
 * In insecure contexts, the W3C Web Cryptography standard disables `crypto.randomUUID`.
 *
 * This polyfill ensures `crypto.randomUUID` is always available.
 */

export function polyfillCryptoRandomUUID(): void {
  function generateUUID(): `${string}-${string}-${string}-${string}-${string}` {
    if (
      typeof globalThis.crypto !== "undefined" &&
      typeof globalThis.crypto.getRandomValues === "function"
    ) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40; // RFC4122 version 4
      bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC4122 variant 10xx
      const hex = Array.from(bytes, (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    }) as `${string}-${string}-${string}-${string}-${string}`;
  }

  try {
    const cryptoObj =
      typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;

    if (typeof cryptoObj?.randomUUID === "function") {
      return;
    }

    // Try standard property assignment first
    try {
      if (cryptoObj) {
        (
          cryptoObj as unknown as { randomUUID: typeof generateUUID }
        ).randomUUID = generateUUID;
      }
    } catch {}

    // If still not defined (e.g. frozen/non-extensible in WebKit/Safari), use a Proxy
    if (typeof globalThis.crypto?.randomUUID !== "function") {
      try {
        const proxy = new Proxy(cryptoObj || {}, {
          get(target, prop, receiver) {
            if (prop === "randomUUID") return generateUUID;
            const desc = Object.getOwnPropertyDescriptor(target, prop);
            if (desc && !desc.configurable && !desc.writable) {
              return (target as any)[prop];
            }
            const val = Reflect.get(target, prop, receiver);
            if (typeof val === "function") return val.bind(target);
            return val;
          },
        });

        try {
          Object.defineProperty(globalThis, "crypto", {
            value: proxy,
            writable: true,
            configurable: true,
          });
        } catch {
          try {
            (globalThis as unknown as { crypto: unknown }).crypto = proxy;
          } catch {}
        }

        if (typeof window !== "undefined" && (window as any) !== globalThis) {
          try {
            Object.defineProperty(window, "crypto", {
              value: proxy,
              writable: true,
              configurable: true,
            });
          } catch {
            try {
              (window as any).crypto = proxy;
            } catch {}
          }
        }
      } catch (proxyErr) {
        console.warn("Failed to polyfill crypto via Proxy:", proxyErr);
      }
    }
  } catch (err) {
    console.warn("Failed to polyfill crypto.randomUUID:", err);
  }
}

/**
 * Wraps global WebSocket to prevent fatal DOMExceptions when dev tools
 * (such as Vite HMR fallback in environments without a static port)
 * attempt to instantiate WebSocket with invalid ports like `ws://localhost:undefined/?token=...`.
 */
export function polyfillSafeWebSocket(): void {
  const wsTarget =
    typeof window !== "undefined"
      ? window
      : typeof globalThis !== "undefined"
        ? globalThis
        : undefined;

  if (!wsTarget || typeof (wsTarget as any).WebSocket !== "function") {
    return;
  }

  const NativeWebSocket = (wsTarget as any).WebSocket;
  if ((NativeWebSocket as any).__triadSafe) {
    return;
  }

  function SafeWebSocket(
    this: any,
    url: string | URL,
    protocols?: string | string[],
  ) {
    const urlStr = String(url || "");
    if (urlStr.includes(":undefined") || urlStr.includes("/undefined")) {
      console.warn("[Triad] Suppressed invalid WebSocket URL:", urlStr);
      const dummy = new EventTarget();
      (dummy as any).url = urlStr;
      (dummy as any).readyState = 3; // CLOSED
      (dummy as any).bufferedAmount = 0;
      (dummy as any).extensions = "";
      (dummy as any).protocol = "";
      (dummy as any).binaryType = "blob";
      (dummy as any).send = () => {};
      (dummy as any).close = () => {};
      Object.setPrototypeOf(dummy, SafeWebSocket.prototype);
      return dummy;
    }

    return new NativeWebSocket(url, protocols);
  }

  SafeWebSocket.prototype = NativeWebSocket.prototype;
  SafeWebSocket.CONNECTING = 0;
  SafeWebSocket.OPEN = 1;
  SafeWebSocket.CLOSING = 2;
  SafeWebSocket.CLOSED = 3;
  (SafeWebSocket as any).__triadSafe = true;

  try {
    Object.defineProperty(wsTarget, "WebSocket", {
      value: SafeWebSocket,
      writable: true,
      configurable: true,
    });
  } catch {
    try {
      (wsTarget as any).WebSocket = SafeWebSocket;
    } catch {}
  }
}

// Automatically invoke on module evaluation
polyfillCryptoRandomUUID();
polyfillSafeWebSocket();
console.log("[Polyfills] Initialized client environment polyfills");
