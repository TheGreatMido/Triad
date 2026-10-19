/**
 * Classified application errors for IPC/main-process code.
 * Use {@link TriadError} with a {@link TriadErrorKind} so telemetry can ignore
 * high-volume, non-actionable failures (see `shouldFilterTelemetryException`).
 */

export enum TriadErrorKind {
  Validation = "validation",
  NotFound = "not_found",
  Auth = "auth",
  Precondition = "precondition",
  Conflict = "conflict",
  UserCancelled = "user_cancelled",
  RateLimited = "rate_limited",
  /** Upstream failures; reported to PostHog by default unless you add finer metadata later. */
  External = "external",
  /** Bugs, invariant violations, unexpected failures — always reported. */
  Internal = "internal",
  /** Unclassified; treated as reportable until call sites are migrated. */
  Unknown = "unknown",
}

const TELEMETRY_FILTERED_KINDS: ReadonlySet<TriadErrorKind> = new Set([
  TriadErrorKind.Validation,
  TriadErrorKind.NotFound,
  TriadErrorKind.Auth,
  TriadErrorKind.Precondition,
  TriadErrorKind.Conflict,
  TriadErrorKind.UserCancelled,
  TriadErrorKind.RateLimited,
]);

/**
 * Returns true if this kind should not be sent to PostHog as an `$exception` event.
 */
export function isTriadErrorKindFilteredFromTelemetry(
  kind: TriadErrorKind,
): boolean {
  return TELEMETRY_FILTERED_KINDS.has(kind);
}

export class TriadError extends Error {
  readonly kind: TriadErrorKind;
  readonly cause?: unknown;

  constructor(
    message: string,
    kind: TriadErrorKind,
    options?: { cause?: unknown },
  ) {
    super(message);
    this.name = "TriadError";
    this.kind = kind;
    this.cause = options?.cause;
  }
}

export function isTriadError(error: unknown): error is TriadError {
  return error instanceof TriadError;
}
