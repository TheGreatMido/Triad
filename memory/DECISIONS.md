# Decisions

## Rename only internal references; keep external identities

### Context

A full Dyad -> Triad sweep touched 19,632 occurrences in 1,540 files. Some of those strings are the
identity of live services or published packages, not local naming.

### Options Considered

- Rename every occurrence, including domains and npm scopes.
- Rename internal identifiers only; leave external identities and attribution untouched.

### Selected

Internal only.

### Rationale

Renaming `@dyad-sh/supabase-management-js` breaks dependency resolution, renaming `*.dyad.sh` breaks
the engine/subscription/OAuth endpoints the app calls, and rewriting Apache-2.0 attribution is a
licence problem. None of that is required to rebrand the program itself.

### Consequences

The codebase intentionally contains both names. `npm run ts` and the unit suites are the guard rails:
the allow-list matcher in `scripts/issue-triage/triage-comment.mjs` must still point at `dyad.sh`
while user-facing copy says Triad.

## Do not migrate on-disk data

### Context

The old name is baked into real state: `~/dyad-apps` (6 generated projects), `%APPDATA%\dyad`, and
the `.dyad` media/chats folders inside apps.

### Options Considered

- Migrate (rename folders, move app data).
- Rename in code only and leave existing data in place.
- Start fresh and delete the old data.

### Selected

Rename in code only; leave existing data untouched.

### Rationale

Non-destructive and reversible. Users can move folders later; nothing is deleted behind their back.

### Consequences

The app starts with an empty recent-apps list because it now looks in `~/triad-apps`. Dev data is
unaffected because dev userData is `<repo>/userData`.

## Scope the sweep to code, config and tests

### Context

`plans/` (935 hits), `benchmarks/` (523), `docs/`, `rules/` and `.claude/` are prose or historical
notes rather than program behaviour.

### Selected

Rename `src/`, `scripts/`, `shared/`, `packages/`, `scaffold/`, `e2e-tests/`, `testing/`, `workers/`,
`worker/`, `drizzle/`, `native/`, `.github/`, and root config files only.

### Rationale

Keeps the diff reviewable and avoids rewriting historical planning records that describe past state.

### Consequences

Documentation still says Dyad; grep results are mixed by design.

## Skip rebuilding ssh2's optional natives and node-pty under Forge

### Context

`@electron/rebuild` with `force: true` rebuilds every native module. On this machine npm blocks
install scripts (so `cpu-features` has no generated `buildcheck.gypi`) and VS BuildTools lacks the
Spectre-mitigated libraries `node-pty` requests.

### Selected

`ignoreModules: ["cpu-features", "buildcheck", "nan", "node-pty"]` in `forge.config.ts`.

### Rationale

ssh2 guards those requires and falls back to JS; node-pty is N-API and ships `prebuilds/win32-x64`
that its loader (`lib/utils.js`) falls back to. Neither needs a compiler.

### Consequences

No Spectre libs or extra toolchain needed for dev. `DYAD_SKIP_NATIVE_REBUILD`/`TRIAD_SKIP_NATIVE_REBUILD`
remains a broader escape hatch but also skips better-sqlite3, which must match Electron's ABI.
