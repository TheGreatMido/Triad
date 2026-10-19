# Current Objective

Triad is a fork of Dyad (Electron 40 + Vite 5 + Electron Forge 7, v1.20.0-beta.1) whose **internal**
identities have been renamed Dyad -> Triad. External identities (live services, npm scope, upstream
repo, licence attribution) deliberately keep the Dyad name.

# Completed Tasks

- Internal brand rename: 17,270 replacements across 1,327 files; 99 files and 5 directories renamed.
- Protected (unchanged) external identities: every URL containing `dyad` (`*.dyad.sh`, Cloud Run
  `staging---dyad-llm-engine-*`, `dyad-image-uploader`, GCS/`storage.test` buckets, reddit/x links),
  `@dyad-sh/*` npm scope, `dyad-sh/dyad` repo ids, `git@dyad.sh`, and LICENSE / NOTICE / CLA.md.
- `package.json` name/productName -> `triad`; lockfile regenerated; `native/keychain-reader` package
  renamed to `triad-keychain-reader` (macOS-only optional dep, not rebuilt here).
- Config/env: all `DYAD_*` env vars -> `TRIAD_*`; forge maker name `Triad`; renderer `<title>Triad</title>`.
- Internal dirs: `.dyad` -> `.triad`, `~/dyad-apps` -> `~/triad-apps`, config filename constants renamed.
- Launch unblocked (see DECISIONS): Electron binary + dugite Git downloaded, `userData/` created,
  Forge native rebuild skips `cpu-features`/`node-pty`.
- `npm run ts` typecheck: clean (main + both workers).

# Active Work

- Rename is complete and the app is verified running: window title `Triad`, `%APPDATA%\triad\logs`
  created, themes/language-model IPC handlers responding.
- `npm test`: script phase **59/59 pass**. Vitest: **838 of 860 files pass** (16 failed, 6 skipped).
  Of the 77 failing tests, **36 were fixed** after the run (see CHANGELOG) and the rest were proven
  pre-existing or load-flaky against a pristine worktree at HEAD. The suite was not re-run end to end
  after those last three fixes.

# Open Problems

- E2E suite (`npm run e2e`) NOT run: it needs a packaged build (`npm run build` = `npm run package`),
  which is slow and was not attempted. Playwright snapshots were renamed alongside their specs, so
  names stay consistent, but they are unverified.
- Pre-existing failures (present at HEAD, verified with a scratch worktree + junctioned `node_modules`):
  `listFilesTool ... excludes .<brand> files from referenced apps even when include_ignored is true`
  fails identically before and after the rename, and the git-heavy suites
  (`e2e_test_workspace`, `git_utils`, `agent_git_utils`, `undo`, `context_compaction`) hit the 5s
  default timeout on this OneDrive-backed machine. `e2e_test_workspace.test.ts` passes 39/39 with
  `--testTimeout=30000`.
- Native ABI toggles with task type: Forge's `npm start` rebuilds `better-sqlite3` for Electron (ABI
  143), which breaks Vitest (Node 22, ABI 127). Rebuild for Node before testing:
  `cd node_modules/better-sqlite3 && ../../node_modules/.bin/node-gyp rebuild --release`. Running
  `npm start` afterwards restores the Electron build automatically.
- No data migration was performed (deliberate): `~/dyad-apps` (6 generated apps) and `%APPDATA%\dyad`
  still exist. The app now defaults to `~/triad-apps` and `%APPDATA%\triad`, so the old apps list will
  look empty and the old DB/logs are not picked up. Dev app data still lives in `<repo>/userData`.
- `docs/`, `plans/`, `rules/`, `benchmarks/`, `.claude/`, `.agents/` and top-level prose
  (README, CONTRIBUTING, AGENTS, PRODUCT, SECURITY, CLA) still say Dyad by choice (~1,900 hits).
- The in-app update check still targets upstream `dyad-sh/dyad` (deliberate; point it at the fork if
  self-updating is ever wanted).

# How to launch

```bash
cd C:/Users/perso/OneDrive/Documents/LocalGitClones/Triad
npm start          # must run in a real TTY; press rs to restart, Ctrl+C to quit
```

Gotchas: only one instance may run (second exits silently with code 0), and a running instance locks
`node_modules/better-sqlite3/build/Release/better_sqlite3.node`, which makes the next start fail with
`EPERM ... unlink`. Close the window first (`Stop-Process -Name electron -Force`).

# Recommended Next Steps

1. Run `npm run e2e` after `npm run build` if Playwright coverage is required.
2. Decide whether to migrate `~/dyad-apps` -> `~/triad-apps` (rename folder; paths are derived, not
   stored, so the app then sees the existing projects).
3. Commit the rename on a branch (`git add -A` shows 99 renames as delete+add) before any further work.
