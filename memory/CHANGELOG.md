# Changelog

## 2026-10-19 08:11

### Added

- `memory/` documentation for the fork (state, decisions, this changelog).
- `ignoreModules` in `forge.config.ts` rebuild config so Forge skips `cpu-features`/`node-pty`.

### Changed

- Internal brand Dyad -> Triad: 17,270 replacements across 1,327 files.
- Renamed 99 files (components such as `DyadCard*` -> `TriadCard*`, `dyad_error.ts` -> `triad_error.ts`,
  e2e specs/fixtures/snapshots) and 5 directories (`packages/@dyad-sh` stays due to the npm scope).
- `package.json`: name/productName `triad`; lockfile regenerated; `native/keychain-reader` package
  renamed `triad-keychain-reader`.
- All `DYAD_*` env vars -> `TRIAD_*`; internal dir names `.dyad` -> `.triad`, `~/dyad-apps` ->
  `~/triad-apps`; Forge maker name and renderer title -> Triad.

### Fixed

- Restored external identities that the first pass over-renamed: bare `dyad.sh` hosts, `dyad-sh/dyad`
  repo paths, `owner: "dyad-sh"` + `repo: "dyad"` pairs, and escaped-regex forms (`www\.dyad\.sh`,
  `dyad-sh\/dyad`) used by the triage allow-list and beta-promotion tests.
- Restored `node_modules/@dyad-sh` and `packages/@dyad-sh`: a directory pass with `os.walk(topdown=False)`
  renamed the npm scope folder (pruning `dirnames` is a no-op in bottom-up mode), which broke
  `@dyad-sh/supabase-management-js` resolution.

### Removed

- Nothing deleted; old on-disk data (`~/dyad-apps`, `%APPDATA%\dyad`) intentionally left in place.

### Reason

Rebrand the program internals without breaking dependencies, service calls, or licence attribution,
and without destroying user data.

## 2026-10-19 (follow-up verification)

### Added

- Baseline worktree technique: `git worktree add --detach <scratch> HEAD` plus a `node_modules`
  junction, used to prove which test failures predate the rename.
- `memory/LEARNINGS.md`.

### Changed

- `src/ipc/services/claude_code/text.test.ts`: the chunked-tag case was split across literals
  (`"Example: <dy"` + `"ad-write ..."`) so the sweep could not see it; now `"<tri"` + `"ad-write"`.
- `src/__tests__/generate_release_provenance_script.test.ts`: expectation reverted to `name: "dyad"`,
  matching the preserved upstream repository id `dyad-sh/dyad` that the generator derives it from.
- Rebuilt `better-sqlite3` for Node's ABI so the unit suite could run at all.
- Restored `@vscode/ripgrep`'s binary via its own postinstall (`node ./lib/postinstall.js`), which
  fixed 34 `grepTool` tests failing with `spawn ...rg`.

### Fixed

- 36 test failures caused by the rename + blocked postinstalls (34 grep, 1 split-literal tag filter,
  1 provenance expectation).

### Removed

- Scratch baseline worktree (deregistered and deleted).

### Reason

Close the loop on the test signal: separate genuine rename regressions from a missing native build,
a missing ripgrep binary, and pre-existing failures.
