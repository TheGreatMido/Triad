import path from "node:path";
import { TriadError, TriadErrorKind } from "@/errors/triad_error";
import type { AgentContext } from "./types";

/**
 * Resolve the app path a read-only tool should target.
 *
 * - Omitted `appName` → current app (`ctx.appPath`).
 * - Provided `appName` → must match a referenced app from the current turn's
 *   `@app:Name` mentions. Any other value is rejected.
 *
 * Write tools do not call this — they operate only on `ctx.appPath` so that
 * referenced apps remain structurally unreachable for modification.
 */
export function resolveTargetAppPath(
  ctx: AgentContext,
  appName: string | undefined,
): string {
  if (!appName) {
    return ctx.appPath;
  }
  const appPath = ctx.referencedApps.get(appName.toLowerCase());
  if (appPath) {
    return appPath;
  }
  const available = [...ctx.referencedApps.keys()];
  const availableStr =
    available.length > 0 ? available.join(", ") : "(none available)";
  throw new TriadError(
    `Unknown app_name '${appName}'. Available referenced apps: ${availableStr}`,
    TriadErrorKind.NotFound,
  );
}

/**
 * Glob pattern for `.triad/` internals, for use in the node `glob` library's
 * ignore list.
 *
 * A referenced app's `.triad/` folder (rules, chat history, snapshots, etc.) is
 * not part of the `@app:Name` reference contract and must not be exposed to
 * read-only tools when targeting another app.
 */
export const TRIAD_INTERNAL_GLOB = "**/.triad/**";

/**
 * Negated glob for ripgrep's `--glob` flag, excluding `.triad/` at the app root
 * (ripgrep globs are relative to cwd, which is the target app path).
 */
export const TRIAD_INTERNAL_RIPGREP_EXCLUDE = "!.triad/**";

/**
 * Is `relativePath` inside a `.triad/` folder at the app root?
 *
 * Accepts slashes in either direction and a leading `./`; callers should pass a
 * path already resolved relative to the app root (so traversal aliases like
 * `src/../.triad/...` normalize correctly before being checked).
 */
export function isTriadInternalPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\.\//, "");
  return normalized.split("/")[0] === ".triad";
}

/**
 * Strip `.triad/` entries from a file list when targeting a referenced app.
 * No-op for the current app (`appName` omitted) — the user's own `.triad/`
 * internals are always visible to them.
 */
export function filterTriadInternalFiles<T extends { path: string }>(
  files: T[],
  appName: string | undefined,
): T[] {
  if (!appName) {
    return files;
  }
  return files.filter((file) => !isTriadInternalPath(file.path));
}

/**
 * Block Git metadata in every app and `.triad/` content in referenced apps.
 * Current-app `.triad/` content remains available. The relative path is
 * computed from the resolved `fullFilePath`, so normalized traversal aliases
 * (e.g. `src/../.triad/...`) are caught.
 */
export function assertTriadInternalAccessAllowed({
  targetAppPath,
  fullFilePath,
  appName,
}: {
  targetAppPath: string;
  fullFilePath: string;
  appName: string | undefined;
}): void {
  const relativeFromApp = path.relative(targetAppPath, fullFilePath);
  // Git metadata can contain credential-bearing remotes and extra headers.
  // Apply the same rule to lexical paths and the reader's canonical-path check.
  if (
    relativeFromApp
      .replace(/\\/g, "/")
      .split("/")
      .some((part) => part.toLowerCase() === ".git")
  ) {
    throw new TriadError(
      "Cannot read Git metadata through file tools.",
      TriadErrorKind.Validation,
    );
  }
  if (!appName) {
    return;
  }
  if (isTriadInternalPath(relativeFromApp)) {
    throw new TriadError(
      `Cannot read .triad/ paths from referenced apps — these files are not part of the @app reference contract.`,
      TriadErrorKind.Validation,
    );
  }
}
