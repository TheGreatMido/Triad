import http, {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
  type Server as HttpServer,
} from "node:http";
import * as net from "node:net";
import * as fs from "node:fs";
import * as path from "node:path";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import log from "electron-log";
import { app } from "electron";
import {
  trustedIpcHandlers,
  trustedSendHandlers,
} from "../ipc/handlers/trusted_handle";
import {
  windowRegistry,
  type WindowEndpoint,
} from "../window_infrastructure/main/window_registry";
import { db } from "../db";
import { apps } from "../db/schema";
import { eq } from "drizzle-orm";
import {
  TRIAD_INTERNAL_DIR_NAME,
  TRIAD_MEDIA_SUBDIR,
  TRIAD_SCREENSHOT_SUBDIR,
} from "../ipc/utils/media_path_utils";
import { getTriadAppPath } from "../paths/paths";

const logger = log.scope("remote_web_server");

export const DEFAULT_REMOTE_WEB_PORT = 44444;
export const DEFAULT_REMOTE_WEB_HOST = "0.0.0.0";

// Reusable keep-alive agent to eliminate TCP handshake latency for unbundled assets
const devServerProxyAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 60_000,
  maxSockets: 150,
  maxFreeSockets: 30,
  timeout: 30_000,
});

interface CachedAsset {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  expiresAt: number;
}
const assetCache = new Map<string, CachedAsset>();
const MAX_CACHE_ENTRIES = 1000;

function warmUpViteDevServer(devServerUrl: string) {
  try {
    const rootUrl = new URL("/", devServerUrl);
    const req = httpRequest(
      rootUrl,
      {
        method: "GET",
        agent: devServerProxyAgent,
        headers: { accept: "text/html" },
      },
      (res) => {
        res.resume();
        // Warm up the main renderer entry point as well
        const rendererUrl = new URL("/src/renderer.tsx", devServerUrl);
        const rReq = httpRequest(
          rendererUrl,
          {
            method: "GET",
            agent: devServerProxyAgent,
          },
          (rRes) => rRes.resume(),
        );
        rReq.on("error", () => {});
        rReq.end();
      },
    );
    req.on("error", () => {});
    req.end();
  } catch {
    // Ignore warmup errors
  }
}

let activeServer: HttpServer | null = null;
let activeWss: WebSocketServer | null = null;
let nextEndpointId = 900_000;

export interface RemoteWebServerOptions {
  port?: number;
  host?: string;
  devServerUrl?: string;
  rendererDir?: string;
}

export class WebRemoteEndpoint implements WindowEndpoint {
  readonly id: number;
  private ws: WebSocket;
  private destroyed = false;
  private listeners = new Map<string, Set<Function>>();

  constructor(ws: WebSocket) {
    this.id = nextEndpointId++;
    this.ws = ws;

    ws.on("close", () => {
      this.destroy();
    });

    ws.on("error", () => {
      this.destroy();
    });
  }

  isDestroyed(): boolean {
    return this.destroyed || this.ws.readyState !== WebSocket.OPEN;
  }

  getOwnerBrowserWindow(): null {
    return null;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit("destroyed");
    this.listeners.clear();
  }

  send(channel: string, ...args: unknown[]): void {
    if (this.isDestroyed()) return;
    try {
      this.ws.send(JSON.stringify({ type: "event", channel, args }));
    } catch (err) {
      logger.debug(`Failed to send event on channel "${channel}":`, err);
    }
  }

  once(event: "destroyed", listener: () => void): this;
  once(event: string, listener: Function): this;
  once(event: string, listener: Function): this {
    const wrapper = (...args: unknown[]) => {
      this.removeListener(event, wrapper);
      listener(...args);
    };
    return this.on(event, wrapper);
  }

  on(event: string, listener: Function): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
    return this;
  }

  removeListener(event: string, listener: Function): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  private emit(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    if (set) {
      for (const listener of Array.from(set)) {
        try {
          listener(...args);
        } catch (e) {
          logger.error(`Error in endpoint event listener for ${event}:`, e);
        }
      }
    }
  }
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
};

function deserializeWireArg(arg: unknown): unknown {
  if (arg === null) return undefined;
  if (
    arg &&
    typeof arg === "object" &&
    (arg as Record<string, unknown>).__ipc_undefined__ === true
  ) {
    return undefined;
  }
  return arg;
}

export const WEB_IPC_BRIDGE_SCRIPT = `
(function() {
  if (window.electron && window.electron.ipcRenderer) return;

  const listeners = new Map();
  let nextId = 1;
  const pendingInvokes = new Map();
  let ws = null;
  const outgoingQueue = [];
  let isConnecting = false;

  function deserializeError(err) {
    if (!err) return new Error("Unknown error");
    const e = new Error(err.message || String(err));
    if (err.name) e.name = err.name;
    if (err.kind) e.kind = err.kind;
    if (err.code) e.code = err.code;
    if (err.stack) e.stack = err.stack;
    return e;
  }

  function isIpcInvokeEnvelope(val) {
    return (
      val &&
      typeof val === "object" &&
      val.__triadIpcEnvelope === "triad-ipc-envelope-v1" &&
      typeof val.ok === "boolean"
    );
  }

  function unwrapEnvelope(envelope) {
    if (envelope.ok) return envelope.value;
    throw deserializeError(envelope.error);
  }

  function convertMediaUrls(val) {
    if (typeof val === "string") {
      if (val.indexOf("triad-media://media/") === 0) {
        return window.location.origin + "/__triad_media/raw/" + val.slice(20);
      }
      return val;
    }
    if (Array.isArray(val)) {
      return val.map(convertMediaUrls);
    }
    if (val && typeof val === "object") {
      var out = {};
      for (var k in val) {
        if (Object.prototype.hasOwnProperty.call(val, k)) {
          out[k] = convertMediaUrls(val[k]);
        }
      }
      return out;
    }
    return val;
  }

  function connectWs() {
    if (isConnecting) return;
    isConnecting = true;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = protocol + "//" + window.location.host + "/__ipc_ws";
    
    try {
      console.log("[Remote IPC] Connecting WebSocket bridge to " + wsUrl);
      ws = new WebSocket(wsUrl);
    } catch (e) {
      console.error("[Remote IPC] WebSocket creation failed:", e);
      isConnecting = false;
      setTimeout(connectWs, 1500);
      return;
    }

    ws.onopen = function() {
      console.log("[Remote IPC] Connected to remote Triad backend");
      isConnecting = false;
      if (typeof window !== "undefined" && window.__triadErrors && window.__triadErrors.length > 0) {
        for (var i = 0; i < window.__triadErrors.length; i++) {
          try {
            ws.send(JSON.stringify({ type: "client_error", error: window.__triadErrors[i] }));
          } catch (_) {}
        }
      }
      if (typeof window !== "undefined" && window.__triadConsoleQueue && window.__triadConsoleQueue.length > 0) {
        for (var k = 0; k < window.__triadConsoleQueue.length; k++) {
          try {
            ws.send(JSON.stringify({ type: "client_console", level: window.__triadConsoleQueue[k].level, text: window.__triadConsoleQueue[k].text }));
          } catch (_) {}
        }
        window.__triadConsoleQueue = [];
      }
      while (outgoingQueue.length > 0) {
        const item = outgoingQueue.shift();
        try {
          ws.send(JSON.stringify(item));
        } catch (err) {
          console.error("[Remote IPC] Failed to send queued message:", err);
        }
      }
    };

    ws.onmessage = function(event) {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "invoke_response") {
          const pending = pendingInvokes.get(msg.id);
          if (pending) {
            pendingInvokes.delete(msg.id);
            if (msg.error) {
              console.error("[Remote IPC] Invoke " + (pending.channel || "") + " failed:", msg.error);
              pending.reject(deserializeError(msg.error));
            } else {
              var finalResult = msg.result;
              if (!pending.wantEnvelope && isIpcInvokeEnvelope(finalResult)) {
                try {
                  finalResult = unwrapEnvelope(finalResult);
                } catch (unwrappedErr) {
                  pending.reject(unwrappedErr);
                  return;
                }
              }
              finalResult = convertMediaUrls(finalResult);
              pending.resolve(finalResult);
            }
          }
        } else if (msg.type === "event") {
          var convertedArgs = (msg.args || []).map(convertMediaUrls);
          const set = listeners.get(msg.channel);
          if (set) {
            const handlers = Array.from(set);
            for (let i = 0; i < handlers.length; i++) {
              try {
                handlers[i].apply(null, convertedArgs);
              } catch (e) {
                console.error("[Remote IPC] Error in listener for " + msg.channel + ":", e);
              }
            }
          }
        }
      } catch (err) {
        console.error("[Remote IPC] Failed to process incoming message:", err);
      }
    };

    ws.onclose = function() {
      isConnecting = false;
      console.warn("[Remote IPC] Disconnected from Triad backend, reconnecting...");
      setTimeout(connectWs, 1500);
    };

    ws.onerror = function(err) {
      console.error("[Remote IPC] WebSocket error:", err);
      try { ws.close(); } catch (_) {}
    };
  }

  connectWs();

  if (typeof window !== "undefined") {
    (function() {
      var origLog = console.log;
      var origWarn = console.warn;
      var origError = console.error;
      function formatArgs(args) {
        try {
          return Array.prototype.slice.call(args).map(function(a) {
            if (a instanceof Error) return a.stack || a.message;
            return typeof a === "object" ? JSON.stringify(a) : String(a);
          }).join(" ");
        } catch (_) {
          return String(args);
        }
      }
      console.log = function() {
        origLog.apply(console, arguments);
        sendWs({ type: "client_console", level: "log", text: formatArgs(arguments) });
      };
      console.warn = function() {
        origWarn.apply(console, arguments);
        sendWs({ type: "client_console", level: "warn", text: formatArgs(arguments) });
      };
      console.error = function() {
        origError.apply(console, arguments);
        sendWs({ type: "client_console", level: "error", text: formatArgs(arguments) });
      };
    })();

    window.addEventListener("error", function(e) {
      var msg = e.message || (e.error && (e.error.stack || e.error.message)) || String(e);
      sendWs({ type: "client_error", error: msg });
    }, true);
    window.addEventListener("unhandledrejection", function(e) {
      var reason = (e.reason && (e.reason.stack || e.reason.message || String(e.reason))) || "Unknown rejection";
      sendWs({ type: "client_error", error: reason });
    });
  }

  function serializeArgs(args) {
    if (!args || args.length === 0) return [];
    var result = [];
    for (var i = 0; i < args.length; i++) {
      if (args[i] === undefined) {
        result.push({ __ipc_undefined__: true });
      } else {
        result.push(args[i]);
      }
    }
    return result;
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    } else {
      outgoingQueue.push(payload);
    }
  }

  window.electron = {
    isDesktop: false,
    isWebClient: true,
    ipcRenderer: {
      invoke: function(channel) {
        const args = Array.prototype.slice.call(arguments, 1);
        const id = nextId++;
        return new Promise(function(resolve, reject) {
          pendingInvokes.set(id, { resolve: resolve, reject: reject, wantEnvelope: false, channel: channel });
          sendWs({ type: "invoke", id: id, channel: channel, args: serializeArgs(args), wantEnvelope: false });
        });
      },
      invokeEnvelope: function(channel) {
        const args = Array.prototype.slice.call(arguments, 1);
        const id = nextId++;
        return new Promise(function(resolve, reject) {
          pendingInvokes.set(id, { resolve: resolve, reject: reject, wantEnvelope: true, channel: channel });
          sendWs({ type: "invoke", id: id, channel: channel, args: serializeArgs(args), wantEnvelope: true });
        });
      },
      send: function(channel) {
        const args = Array.prototype.slice.call(arguments, 1);
        sendWs({ type: "send", channel: channel, args: serializeArgs(args) });
      },
      on: function(channel, listener) {
        if (!listeners.has(channel)) {
          listeners.set(channel, new Set());
        }
        listeners.get(channel).add(listener);
        return function() {
          const set = listeners.get(channel);
          if (set) set.delete(listener);
        };
      },
      removeAllListeners: function(channel) {
        listeners.delete(channel);
      },
      removeListener: function(channel, listener) {
        const set = listeners.get(channel);
        if (set) set.delete(listener);
      }
    },
    webFrame: {
      setZoomFactor: function() {},
      getZoomFactor: function() { return 1; }
    }
  };
})();
`;

function injectBridgeIntoHtml(html: string): string {
  const elements: string[] = [];
  if (!html.includes('name="viewport"')) {
    elements.push(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    );
  }
  if (
    !html.includes('rel="manifest"') &&
    !html.includes("manifest.webmanifest")
  ) {
    elements.push('<link rel="manifest" href="/manifest.webmanifest" />');
  }
  elements.push('<script src="/__web_ipc_bridge.js"></script>');
  const injection = elements.join("\n    ") + "\n";
  if (html.includes("<head>")) {
    return html.replace("<head>", `<head>\n    ${injection}`);
  }
  if (html.includes("<head ")) {
    return html.replace(/<head[^>]*>/, `$&\\n    ${injection}`);
  }
  return `${injection}${html}`;
}

function resolvePwaAssetPath(
  pathname: string,
  rendererDir?: string | null,
): string | null {
  const normalized = pathname.startsWith("/") ? pathname.slice(1) : pathname;
  const candidates: string[] = [];

  if (rendererDir) {
    candidates.push(path.join(rendererDir, normalized));
    candidates.push(path.join(rendererDir, "public", normalized));
  }

  const appPath = app?.getAppPath?.() ?? process.cwd();
  candidates.push(path.join(appPath, "public", normalized));
  candidates.push(path.join(process.cwd(), "public", normalized));
  candidates.push(path.join(appPath, normalized));
  candidates.push(path.join(process.cwd(), normalized));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore file check errors
    }
  }
  return null;
}

function handlePwaRequest(
  res: ServerResponse,
  pathname: string,
  rendererDir?: string | null,
  search?: string,
): boolean {
  // If the request contains query parameters (such as ?import, ?raw, ?url, etc.),
  // it is intended for Vite module processing and must not be intercepted as a static file.
  if (
    search &&
    (search.includes("import") ||
      search.includes("raw") ||
      search.includes("url") ||
      search.includes("worker"))
  ) {
    return false;
  }

  const isPwaFile =
    pathname === "/manifest.webmanifest" ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js" ||
    pathname.startsWith("/icons/") ||
    pathname === "/favicon.ico";

  if (!isPwaFile) return false;

  const resolved = resolvePwaAssetPath(pathname, rendererDir);
  if (!resolved) return false;

  const ext = path.extname(resolved).toLowerCase();
  const contentType =
    ext === ".webmanifest"
      ? "application/manifest+json; charset=utf-8"
      : ext === ".js"
        ? "application/javascript; charset=utf-8"
        : MIME_TYPES[ext] || "application/octet-stream";

  const headers: Record<string, string | number> = {
    "Content-Type": contentType,
  };

  if (pathname === "/sw.js") {
    headers["Service-Worker-Allowed"] = "/";
    headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
  } else if (ext === ".webmanifest" || ext === ".json") {
    headers["Cache-Control"] = "public, max-age=3600";
  } else {
    headers["Cache-Control"] = "public, max-age=86400";
  }

  try {
    const stat = fs.statSync(resolved);
    headers["Content-Length"] = stat.size;
    res.writeHead(200, headers);
    fs.createReadStream(resolved).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function resolveRendererDirectory(customDir?: string): string | null {
  if (customDir && fs.existsSync(customDir)) {
    return customDir;
  }

  const candidates = [
    path.join(__dirname, "../renderer/main_window"),
    path.join(
      app?.getAppPath?.() ?? process.cwd(),
      ".vite/renderer/main_window",
    ),
    path.join(app?.getAppPath?.() ?? process.cwd(), "out/renderer/main_window"),
    path.join(app?.getAppPath?.() ?? process.cwd(), "dist"),
  ];

  for (const candidate of candidates) {
    if (
      fs.existsSync(candidate) &&
      fs.existsSync(path.join(candidate, "index.html"))
    ) {
      return candidate;
    }
  }

  const rootIndex = path.join(
    app?.getAppPath?.() ?? process.cwd(),
    "index.html",
  );
  if (fs.existsSync(rootIndex)) {
    return app?.getAppPath?.() ?? process.cwd();
  }

  return null;
}

async function handleMediaRequest(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
): Promise<boolean> {
  // Format:
  // /__triad_media/raw/:rest (mapped from triad-media://media/:rest)
  // /__triad_media/app/:appId/:fileName
  // /__triad_media/path/:encodedPath/:fileName
  const rawMatch = pathname.match(/^\/__triad_media\/raw\/(.+)$/);
  const appMatch = pathname.match(/^\/__triad_media\/app\/(\d+)\/(.+)$/);
  const pathMatch = pathname.match(/^\/__triad_media\/path\/([^/]+)\/(.+)$/);

  let targetAppPath: string | null = null;
  let subdir: string = TRIAD_MEDIA_SUBDIR;
  let fileName: string | null = null;

  if (rawMatch) {
    const segments = rawMatch[1].split("/");
    const allowedSubdirs = [TRIAD_MEDIA_SUBDIR, TRIAD_SCREENSHOT_SUBDIR];
    const usesAppId =
      segments.length >= 4 &&
      segments[0] === "app-id" &&
      /^[1-9]\d*$/.test(segments[1]);
    const internalDirIndex = usesAppId ? 2 : 1;
    const subdirIndex = internalDirIndex + 1;
    const filenameIndex = internalDirIndex + 2;

    if (
      segments.length >= filenameIndex + 1 &&
      segments[internalDirIndex] === TRIAD_INTERNAL_DIR_NAME &&
      allowedSubdirs.includes(segments[subdirIndex])
    ) {
      subdir = segments[subdirIndex];
      fileName = decodeURIComponent(segments.slice(filenameIndex).join("/"));
      if (usesAppId) {
        const appId = Number(segments[1]);
        try {
          const appRecord = await db.query.apps.findFirst({
            where: eq(apps.id, appId),
          });
          if (appRecord?.path) {
            targetAppPath = getTriadAppPath(appRecord.path);
          }
        } catch {
          targetAppPath = null;
        }
      } else {
        const appSlug = decodeURIComponent(segments[0]);
        targetAppPath = getTriadAppPath(appSlug);
      }
    }
  } else if (appMatch) {
    const appId = Number(appMatch[1]);
    fileName = decodeURIComponent(appMatch[2]);
    try {
      const appRecord = await db.query.apps.findFirst({
        where: eq(apps.id, appId),
      });
      if (appRecord?.path) {
        targetAppPath = getTriadAppPath(appRecord.path);
      }
    } catch {
      targetAppPath = null;
    }
  } else if (pathMatch) {
    targetAppPath = getTriadAppPath(decodeURIComponent(pathMatch[1]));
    fileName = decodeURIComponent(pathMatch[2]);
  }

  if (!targetAppPath || !fileName) {
    return false;
  }

  const mediaDir = path.resolve(
    path.join(targetAppPath, TRIAD_INTERNAL_DIR_NAME, subdir),
  );
  const filePath = path.resolve(path.join(mediaDir, fileName));

  const rel = path.relative(mediaDir, filePath);
  if (
    rel.startsWith("..") ||
    path.isAbsolute(rel) ||
    !fs.existsSync(filePath)
  ) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
    return true;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const stat = fs.statSync(filePath);

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Cache-Control": "public, max-age=86400",
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

export function startRemoteWebServer(
  options: RemoteWebServerOptions = {},
): Promise<HttpServer> {
  const port = options.port ?? DEFAULT_REMOTE_WEB_PORT;
  const host = options.host ?? DEFAULT_REMOTE_WEB_HOST;
  const devServerUrl =
    options.devServerUrl ??
    (typeof MAIN_WINDOW_VITE_DEV_SERVER_URL !== "undefined"
      ? MAIN_WINDOW_VITE_DEV_SERVER_URL
      : undefined);
  const rendererDir = resolveRendererDirectory(options.rendererDir);

  return new Promise((resolve, reject) => {
    if (activeServer) {
      resolve(activeServer);
      return;
    }

    const server = createServer(async (req, res) => {
      // CORS headers for Tailscale and remote browser clients
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const parsedUrl = new URL(
        req.url || "/",
        `http://${req.headers.host || "localhost"}`,
      );
      const pathname = parsedUrl.pathname;

      // 1. Bridge Script endpoint
      if (pathname === "/__web_ipc_bridge.js") {
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(WEB_IPC_BRIDGE_SCRIPT);
        return;
      }

      // 2. PWA Assets (manifest, service worker, icons)
      if (handlePwaRequest(res, pathname, rendererDir, parsedUrl.search)) {
        return;
      }

      // 3. Media Protocol endpoint
      if (pathname.startsWith("/__triad_media/")) {
        const handled = await handleMediaRequest(req, res, pathname);
        if (handled) return;
      }

      // 4. Development Mode: Proxy to Vite dev server
      if (devServerUrl) {
        try {
          const target = new URL(req.url || "/", devServerUrl);
          const isHtmlRequest =
            pathname === "/" ||
            pathname === "/index.html" ||
            (!path.extname(pathname) &&
              (req.headers.accept?.includes("text/html") ?? false));

          const isDevStaticDep =
            pathname.startsWith("/node_modules/") ||
            (pathname.startsWith("/@fs/") &&
              pathname.includes("/node_modules/")) ||
            /\.(woff2?|ttf|eot|svg|png|jpe?g|gif|ico|webp)$/i.test(pathname);

          const isDevCodeModule =
            pathname.startsWith("/@vite/") ||
            pathname.startsWith("/@react-refresh") ||
            pathname.startsWith("/@id/") ||
            pathname.startsWith("/src/") ||
            pathname.startsWith("/virtual:") ||
            /\.(js|mjs|ts|tsx|css|json)$/i.test(pathname);

          const isCacheable =
            !isHtmlRequest &&
            req.method === "GET" &&
            (isDevStaticDep || isDevCodeModule);

          if (isCacheable) {
            const cached = assetCache.get(req.url || "/");
            if (cached && cached.expiresAt > Date.now()) {
              const clientEtag = req.headers["if-none-match"];
              const cachedEtag = cached.headers["etag"];
              if (
                clientEtag &&
                cachedEtag &&
                (clientEtag === cachedEtag ||
                  clientEtag === `W/${cachedEtag}` ||
                  `W/${clientEtag}` === cachedEtag)
              ) {
                res.writeHead(304, {
                  "access-control-allow-origin": "*",
                  "access-control-allow-methods": "GET, POST, OPTIONS",
                  "access-control-allow-headers": "*",
                });
                res.end();
                return;
              }
              const corsHeaders = {
                ...cached.headers,
                "access-control-allow-origin": "*",
                "access-control-allow-methods": "GET, POST, OPTIONS",
                "access-control-allow-headers": "*",
              };
              res.writeHead(cached.statusCode, corsHeaders);
              res.end(cached.body);
              return;
            }
          }

          const proxyHeaders = { ...req.headers, host: target.host };
          // Disable gzip for HTML so we can inject the bridge script
          if (isHtmlRequest) {
            delete proxyHeaders["accept-encoding"];
          }

          const proxyReq = httpRequest(
            target,
            {
              method: req.method,
              headers: proxyHeaders,
              agent: devServerProxyAgent,
            },
            (proxyRes) => {
              if (
                isHtmlRequest &&
                (proxyRes.headers["content-type"]?.includes("text/html") ??
                  true)
              ) {
                const chunks: Buffer[] = [];
                proxyRes.on("data", (chunk) => chunks.push(chunk));
                proxyRes.on("end", () => {
                  const rawHtml = Buffer.concat(chunks).toString("utf8");
                  const modifiedHtml = injectBridgeIntoHtml(rawHtml);
                  const modifiedBuffer = Buffer.from(modifiedHtml, "utf8");

                  const headers = { ...proxyRes.headers };
                  delete headers["content-length"];
                  headers["content-type"] = "text/html; charset=utf-8";
                  headers["content-length"] = String(modifiedBuffer.length);

                  res.writeHead(proxyRes.statusCode || 200, headers);
                  res.end(modifiedBuffer);
                });
              } else if (isCacheable) {
                const chunks: Buffer[] = [];
                proxyRes.on("data", (chunk) => chunks.push(chunk));
                proxyRes.on("end", () => {
                  const body = Buffer.concat(chunks);
                  if (proxyRes.statusCode === 200) {
                    if (assetCache.size >= MAX_CACHE_ENTRIES) {
                      const firstKey = assetCache.keys().next().value;
                      if (firstKey) assetCache.delete(firstKey);
                    }
                    // Static dependencies cache for 15 minutes; dev source code caches for 2 minutes
                    const ttlMs = isDevStaticDep
                      ? 15 * 60 * 1000
                      : 2 * 60 * 1000;
                    assetCache.set(req.url || "/", {
                      statusCode: 200,
                      headers: proxyRes.headers,
                      body,
                      expiresAt: Date.now() + ttlMs,
                    });
                  }
                  const corsHeaders = {
                    ...proxyRes.headers,
                    "access-control-allow-origin": "*",
                    "access-control-allow-methods": "GET, POST, OPTIONS",
                    "access-control-allow-headers": "*",
                  };
                  res.writeHead(proxyRes.statusCode || 200, corsHeaders);
                  res.end(body);
                });
              } else {
                const corsHeaders = {
                  ...proxyRes.headers,
                  "access-control-allow-origin": "*",
                  "access-control-allow-methods": "GET, POST, OPTIONS",
                  "access-control-allow-headers": "*",
                };
                res.writeHead(proxyRes.statusCode || 200, corsHeaders);
                proxyRes.pipe(res);
              }
            },
          );

          proxyReq.on("error", (err) => {
            logger.error("Vite proxy request error:", err);
            if (!res.headersSent) {
              res.writeHead(502, { "Content-Type": "text/plain" });
              res.end(`Proxy error: ${err.message}`);
            }
          });

          if (
            req.method === "GET" ||
            req.method === "HEAD" ||
            req.readableEnded
          ) {
            proxyReq.end();
          } else {
            req.pipe(proxyReq);
          }
          return;
        } catch (error) {
          logger.error("Error setting up Vite dev server proxy:", error);
        }
      }

      // 4. Production / Static Assets Mode
      if (rendererDir) {
        let filePath = path.join(rendererDir, pathname);
        const hasExt = Boolean(path.extname(pathname));

        if (!hasExt || !fs.existsSync(filePath)) {
          // SPA routing: fallback to index.html
          filePath = path.join(rendererDir, "index.html");
        }

        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          if (stat.isDirectory()) {
            filePath = path.join(filePath, "index.html");
          }

          if (fs.existsSync(filePath)) {
            const ext = path.extname(filePath).toLowerCase();
            const contentType = MIME_TYPES[ext] || "application/octet-stream";

            if (ext === ".html") {
              const html = fs.readFileSync(filePath, "utf8");
              const modifiedHtml = injectBridgeIntoHtml(html);
              res.writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-cache",
              });
              res.end(modifiedHtml);
              return;
            }

            res.writeHead(200, {
              "Content-Type": contentType,
              "Content-Length": stat.size,
              "Cache-Control": "public, max-age=31536000",
            });
            fs.createReadStream(filePath).pipe(res);
            return;
          }
        }
      }

      // 5. Fallback Page
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
  <head>
    <title>Triad Remote</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <script src="/__web_ipc_bridge.js"></script>
    <style>
      body { background: #0d0d0f; color: #f4f4f5; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    </style>
  </head>
  <body>
    <div>
      <h2>Triad Remote Instance</h2>
      <p>Remote instance is running. Waiting for renderer assets to be available.</p>
    </div>
  </body>
</html>`);
    });

    const wss = new WebSocketServer({ noServer: true });

    server.on("upgrade", (req, socket, head) => {
      const url = new URL(
        req.url || "/",
        `http://${req.headers.host || "localhost"}`,
      );
      if (url.pathname === "/__ipc_ws") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      } else if (devServerUrl) {
        // Forward other WebSockets (such as Vite HMR) to dev server
        try {
          const target = new URL(devServerUrl);
          const proxySocket = net.connect(
            Number(target.port) || 80,
            target.hostname,
            () => {
              const headers: Record<string, string | string[] | undefined> = {
                ...req.headers,
                host: target.host,
              };
              if (headers.origin) {
                headers.origin = target.origin;
              }
              proxySocket.write(
                `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n` +
                  Object.entries(headers)
                    .filter(([, v]) => v !== undefined)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join("\r\n") +
                  "\r\n\r\n",
              );
              if (head.length > 0) proxySocket.write(head);
              socket.pipe(proxySocket).pipe(socket);
            },
          );
          proxySocket.on("error", () => socket.destroy());
          socket.on("error", () => proxySocket.destroy());
        } catch {
          socket.destroy();
        }
      } else {
        socket.destroy();
      }
    });

    wss.on("connection", (ws: WebSocket) => {
      const endpoint = new WebRemoteEndpoint(ws);
      const windowSessionId = windowRegistry.ensureRegistered(endpoint);
      logger.info(
        `Remote client connected with window session ${windowSessionId} (endpoint ${endpoint.id})`,
      );

      ws.on("message", async (raw: RawData) => {
        try {
          const message = JSON.parse(raw.toString("utf8"));
          if (message.type === "client_error") {
            logger.warn(
              `[Remote Client Error] (endpoint ${endpoint.id}): ${message.error}`,
            );
            return;
          }

          if (message.type === "client_console") {
            logger.info(
              `[Remote Client Console] (endpoint ${endpoint.id}) [${message.level}]: ${message.text}`,
            );
            return;
          }

          if (message.type === "invoke") {
            logger.debug(
              `[Remote IPC] Endpoint ${endpoint.id} invoking "${message.channel}" (id ${message.id})`,
            );
            const handler = trustedIpcHandlers.get(message.channel);
            if (!handler) {
              ws.send(
                JSON.stringify({
                  type: "invoke_response",
                  id: message.id,
                  error: {
                    message: `No handler registered for channel "${message.channel}"`,
                  },
                }),
              );
              return;
            }

            const fakeEvent = {
              sender: endpoint,
              senderFrame: {
                url: `http://${host}:${port}/`,
                parent: null,
                processId: 1,
                routingId: 1,
              },
            };

            const rawArgs: unknown[] = message.args ?? [];
            const args = rawArgs.map(deserializeWireArg);

            try {
              const result =
                args.length === 0
                  ? await handler(fakeEvent as any, undefined)
                  : await handler(fakeEvent as any, ...args);
              ws.send(
                JSON.stringify({
                  type: "invoke_response",
                  id: message.id,
                  result,
                }),
              );
            } catch (err: any) {
              ws.send(
                JSON.stringify({
                  type: "invoke_response",
                  id: message.id,
                  error: {
                    message: err?.message ?? String(err),
                    kind: err?.kind,
                    code: err?.code,
                    stack: err?.stack,
                  },
                }),
              );
            }
          } else if (message.type === "send") {
            const rawArgs: unknown[] = message.args ?? [];
            const args = rawArgs.map(deserializeWireArg);
            const sendHandler = trustedSendHandlers.get(message.channel);
            if (sendHandler) {
              const fakeEvent = {
                sender: endpoint,
                senderFrame: {
                  url: `http://${host}:${port}/`,
                  parent: null,
                  processId: 1,
                  routingId: 1,
                },
              };
              try {
                if (args.length === 0) {
                  sendHandler(fakeEvent as any, undefined);
                } else {
                  sendHandler(fakeEvent as any, ...args);
                }
              } catch (err) {
                logger.error(
                  `Error in send handler for "${message.channel}":`,
                  err,
                );
              }
            }
          }
        } catch (err) {
          logger.error(
            "Failed to process WebSocket message from remote client:",
            err,
          );
        }
      });

      ws.on("close", () => {
        logger.info(`Remote client disconnected (endpoint ${endpoint.id})`);
        endpoint.destroy();
      });
    });

    server.on("error", (err) => {
      logger.error(`Remote web server error on ${host}:${port}:`, err);
      reject(err);
    });

    server.listen(port, host, () => {
      logger.info(
        `Remote web instance listening on http://${host}:${port} (accessible locally and remotely via Tailscale)`,
      );
      activeServer = server;
      activeWss = wss;
      if (devServerUrl) {
        warmUpViteDevServer(devServerUrl);
      }
      resolve(server);
    });
  });
}

export async function stopRemoteWebServer(): Promise<void> {
  if (activeWss) {
    for (const client of activeWss.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => activeWss!.close(() => resolve()));
    activeWss = null;
  }

  if (activeServer) {
    await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
    activeServer = null;
  }
}

export function getRemoteWebServer(): HttpServer | null {
  return activeServer;
}
