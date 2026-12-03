// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  startRemoteWebServer,
  stopRemoteWebServer,
  WebRemoteEndpoint,
} from "./remote_web_server";
import {
  trustedIpcHandlers,
  trustedSendHandlers,
} from "../ipc/handlers/trusted_handle";
import { windowRegistry } from "../window_infrastructure/main/window_registry";

describe("remote_web_server", () => {
  let tempDir: string;
  const TEST_PORT = 44445;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "triad-remote-test-"));
    trustedIpcHandlers.clear();
    trustedSendHandlers.clear();
  });

  afterEach(async () => {
    await stopRemoteWebServer();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it("serves the client bridge script at /__web_ipc_bridge.js", async () => {
    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const res = await fetch(
      `http://127.0.0.1:${TEST_PORT}/__web_ipc_bridge.js`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/javascript");
    const text = await res.text();
    expect(text).toContain("window.electron");
    expect(text).toContain("ipcRenderer");
  });

  it("serves HTML with the bridge script and viewport meta tag injected", async () => {
    const htmlContent =
      "<!doctype html><html><head><title>Test</title></head><body><h1>Hello</h1></body></html>";
    fs.writeFileSync(path.join(tempDir, "index.html"), htmlContent, "utf8");

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain('<script src="/__web_ipc_bridge.js"></script>');
    expect(body).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    );
    expect(body).toContain("<h1>Hello</h1>");
  });

  it("falls back to index.html for SPA routes without extensions", async () => {
    const htmlContent =
      '<!doctype html><html><head><title>Triad</title></head><body><div id="root"></div></body></html>';
    fs.writeFileSync(path.join(tempDir, "index.html"), htmlContent, "utf8");

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/chat?id=42`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('<script src="/__web_ipc_bridge.js"></script>');
    expect(body).toContain('<div id="root"></div>');
  });

  it("serves static assets with appropriate MIME types", async () => {
    fs.writeFileSync(
      path.join(tempDir, "style.css"),
      "body { color: red; }",
      "utf8",
    );

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/style.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/css");
    const body = await res.text();
    expect(body).toBe("body { color: red; }");
  });

  it("handles WebSocket connections, IPC invokes, events, and lifecycle", async () => {
    // Register a test IPC handler
    trustedIpcHandlers.set(
      "test:multiply",
      async (_event, a: number, b: number) => {
        return a * b;
      },
    );

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const initialEndpointCount = windowRegistry.liveEndpoints().length;

    const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/__ipc_ws`);

    await new Promise<void>((resolve, reject) => {
      ws.on("open", resolve);
      ws.on("error", reject);
    });

    // Endpoint should now be registered with windowRegistry
    expect(windowRegistry.liveEndpoints().length).toBe(
      initialEndpointCount + 1,
    );
    const remoteEndpoint = windowRegistry
      .liveEndpoints()
      .find((ep) => ep instanceof WebRemoteEndpoint);
    expect(remoteEndpoint).toBeDefined();

    // Test IPC invoke
    const invokePromise = new Promise<any>((resolve) => {
      const onMessage = (data: Buffer) => {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.type === "invoke_response" && msg.id === 1) {
          ws.off("message", onMessage);
          resolve(msg);
        }
      };
      ws.on("message", onMessage);
    });

    ws.send(
      JSON.stringify({
        type: "invoke",
        id: 1,
        channel: "test:multiply",
        args: [6, 7],
      }),
    );

    const response = await invokePromise;
    expect(response.result).toBe(42);

    // Test receiving push events from backend
    const eventPromise = new Promise<any>((resolve) => {
      const onMessage = (data: Buffer) => {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.type === "event" && msg.channel === "test:notification") {
          ws.off("message", onMessage);
          resolve(msg);
        }
      };
      ws.on("message", onMessage);
    });

    remoteEndpoint?.send("test:notification", { message: "Hello remote!" });
    const eventMsg = await eventPromise;
    expect(eventMsg.args[0]).toEqual({ message: "Hello remote!" });

    // Test cleanup on socket close
    ws.close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(remoteEndpoint?.isDestroyed()).toBe(true);
    expect(windowRegistry.liveEndpoints().length).toBe(initialEndpointCount);
  });

  it("returns error response when calling an unregistered IPC channel", async () => {
    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/__ipc_ws`);
    await new Promise<void>((resolve, reject) => {
      ws.on("open", resolve);
      ws.on("error", reject);
    });

    const responsePromise = new Promise<any>((resolve) => {
      ws.on("message", (data: Buffer) => {
        resolve(JSON.parse(data.toString("utf8")));
      });
    });

    ws.send(
      JSON.stringify({
        type: "invoke",
        id: 99,
        channel: "nonexistent:channel",
        args: [],
      }),
    );

    const response = await responsePromise;
    expect(response.error).toBeDefined();
    expect(response.error.message).toContain(
      "No handler registered for channel",
    );

    ws.close();
  });

  it("handles void input correctly when serialized as null or __ipc_undefined__", async () => {
    // Mimic a typed handler with z.void() input schema (e.g. appCollections:list or list-apps)
    let receivedInput: unknown = "not-called";
    trustedIpcHandlers.set("test:list-void", async (_event, input: unknown) => {
      receivedInput = input;
      if (input !== undefined) {
        throw new Error("Expected undefined input, received " + typeof input);
      }
      return ["app-1", "app-2"];
    });

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/__ipc_ws`);
    await new Promise<void>((resolve, reject) => {
      ws.on("open", resolve);
      ws.on("error", reject);
    });

    // Case 1: Client sent args: [null] (standard JSON serialization of [undefined])
    const response1Promise = new Promise<any>((resolve) => {
      const onMsg = (data: Buffer) => {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.id === 1) {
          ws.off("message", onMsg);
          resolve(msg);
        }
      };
      ws.on("message", onMsg);
    });

    ws.send(
      JSON.stringify({
        type: "invoke",
        id: 1,
        channel: "test:list-void",
        args: [null],
      }),
    );

    const res1 = await response1Promise;
    expect(res1.error).toBeUndefined();
    expect(res1.result).toEqual(["app-1", "app-2"]);
    expect(receivedInput).toBeUndefined();

    // Case 2: Client sent args: [{ __ipc_undefined__: true }]
    const response2Promise = new Promise<any>((resolve) => {
      const onMsg = (data: Buffer) => {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.id === 2) {
          ws.off("message", onMsg);
          resolve(msg);
        }
      };
      ws.on("message", onMsg);
    });

    ws.send(
      JSON.stringify({
        type: "invoke",
        id: 2,
        channel: "test:list-void",
        args: [{ __ipc_undefined__: true }],
      }),
    );

    const res2 = await response2Promise;
    expect(res2.error).toBeUndefined();
    expect(res2.result).toEqual(["app-1", "app-2"]);
    expect(receivedInput).toBeUndefined();

    // Case 3: Client sent args: []
    const response3Promise = new Promise<any>((resolve) => {
      const onMsg = (data: Buffer) => {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.id === 3) {
          ws.off("message", onMsg);
          resolve(msg);
        }
      };
      ws.on("message", onMsg);
    });

    ws.send(
      JSON.stringify({
        type: "invoke",
        id: 3,
        channel: "test:list-void",
        args: [],
      }),
    );

    const res3 = await response3Promise;
    expect(res3.error).toBeUndefined();
    expect(res3.result).toEqual(["app-1", "app-2"]);
    expect(receivedInput).toBeUndefined();

    ws.close();
  });

  it("serves PWA manifest and service worker with required headers", async () => {
    const publicDir = path.join(tempDir, "public");
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(
      path.join(publicDir, "manifest.webmanifest"),
      JSON.stringify({ name: "Triad Test" }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(publicDir, "sw.js"),
      "// Service worker test",
      "utf8",
    );

    await startRemoteWebServer({
      port: TEST_PORT,
      host: "127.0.0.1",
      rendererDir: tempDir,
    });

    const manifestRes = await fetch(
      `http://127.0.0.1:${TEST_PORT}/manifest.webmanifest`,
    );
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get("content-type")).toContain(
      "application/manifest+json",
    );
    const manifestJson = await manifestRes.json();
    expect(manifestJson.name).toBe("Triad Test");

    const swRes = await fetch(`http://127.0.0.1:${TEST_PORT}/sw.js`);
    expect(swRes.status).toBe(200);
    expect(swRes.headers.get("content-type")).toContain(
      "application/javascript",
    );
    expect(swRes.headers.get("service-worker-allowed")).toBe("/");
  });
});
