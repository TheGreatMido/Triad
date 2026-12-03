import React, { useEffect, useRef, useState } from "react";
import { Terminal, Copy, Check, RefreshCw } from "lucide-react";

export interface TriadLogEntry {
  id: number;
  time: string;
  level: "log" | "info" | "warn" | "error";
  text: string;
}

declare global {
  interface Window {
    __triadLogs?: TriadLogEntry[];
    __triadLogListeners?: ((entry: TriadLogEntry) => void)[];
    triadClearAndReload?: () => void;
  }
}

export function LoadingScreen({
  title = "Initializing workspace session...",
}: {
  title?: string;
}) {
  const [logs, setLogs] = useState<TriadLogEntry[]>(() => {
    if (typeof window !== "undefined" && Array.isArray(window.__triadLogs)) {
      return [...window.__triadLogs];
    }
    return [];
  });
  const [copied, setCopied] = useState(false);
  const [showLongWaitMessage, setShowLongWaitMessage] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleLog = (entry: TriadLogEntry) => {
      setLogs((prev) => {
        const next = [...prev, entry];
        if (next.length > 250) {
          return next.slice(-250);
        }
        return next;
      });
    };

    if (typeof window !== "undefined") {
      window.__triadLogListeners = window.__triadLogListeners || [];
      window.__triadLogListeners.push(handleLog);
    }

    const timer = setTimeout(() => {
      setShowLongWaitMessage(true);
    }, 12000);

    return () => {
      clearTimeout(timer);
      if (typeof window !== "undefined" && window.__triadLogListeners) {
        const idx = window.__triadLogListeners.indexOf(handleLog);
        if (idx !== -1) {
          window.__triadLogListeners.splice(idx, 1);
        }
      }
    };
  }, []);

  // Auto-scroll to bottom as logs stream in
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const handleCopyLogs = async () => {
    try {
      const text = logs
        .map((l) => `[${l.time}] [${l.level.toUpperCase()}] ${l.text}`)
        .join("\n");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is blocked in insecure origins
    }
  };

  const hasErrors = logs.some((l) => l.level === "error");

  return (
    <div
      data-testid="triad-loading-screen"
      className="flex h-screen w-screen items-center justify-center flex-col gap-4 bg-[#0d0d0f] select-none text-zinc-300 p-4 font-sans"
    >
      <div className="flex flex-col items-center gap-3">
        <svg
          className="animate-spin h-9 w-9 text-indigo-500 flex-shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
        <div className="text-sm font-medium text-zinc-200 text-center tracking-wide">
          {title}
        </div>
      </div>

      {/* Terminal Log Viewer */}
      <div
        data-testid="triad-log-box"
        className="w-full max-w-[540px] h-56 max-h-[38vh] bg-[#09090b] border border-zinc-800 rounded-lg shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#121215] border-b border-zinc-800 font-mono text-[11px] text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shadow-[0_0_6px_rgba(34,197,94,0.6)] animate-pulse" />
            <Terminal className="w-3.5 h-3.5 text-zinc-400" />
            <span className="font-semibold text-zinc-300">Startup Logs</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-zinc-500 font-mono">
              {logs.length} entries
            </span>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={handleCopyLogs}
                className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors cursor-pointer"
                title="Copy logs to clipboard"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-zinc-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div
          ref={logContainerRef}
          data-testid="triad-loading-log-lines"
          className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px] leading-relaxed text-zinc-300 select-text overscroll-contain"
        >
          {logs.length === 0 ? (
            <div className="text-zinc-600 italic py-2 text-center text-[10.5px]">
              Waiting for startup logs...
            </div>
          ) : (
            logs.map((entry) => {
              let textColor = "text-zinc-300";
              if (entry.level === "warn") textColor = "text-amber-400";
              else if (entry.level === "error")
                textColor = "text-rose-400 font-semibold";
              else if (entry.text.startsWith("["))
                textColor = "text-indigo-300";

              return (
                <div key={entry.id} className="mb-0.5 break-all">
                  <span className="text-zinc-500 text-[10px] mr-1.5 select-none font-mono">
                    {entry.time}
                  </span>
                  <span className={textColor}>{entry.text}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {(hasErrors || showLongWaitMessage) && (
        <div className="flex flex-col items-center gap-2 mt-1">
          {showLongWaitMessage && !hasErrors && (
            <span className="text-xs text-zinc-500">
              Taking longer than expected?
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  if (typeof window.triadClearAndReload === "function") {
                    window.triadClearAndReload();
                  } else {
                    window.location.reload();
                  }
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-md text-xs font-medium transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
