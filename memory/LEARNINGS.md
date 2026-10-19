# Learnings

## One native build cannot serve both Electron and Node tests

### Problem

After `npm start`, the unit suite fails en masse (110 files / 635 tests) with
`NODE_MODULE_VERSION 143 ... this version of Node.js requires NODE_MODULE_VERSION 127`. Passing
suites are the ones that never touch SQLite, so the damage looks random and easy to blame on an
unrelated refactor.

### Solution

`electron-forge start` runs `@electron/rebuild` with `force: true`, which recompiles
`better-sqlite3` against Electron 40's ABI (143). Vitest runs on Node 22 (ABI 127), which then cannot
load the binding. There are two builds in play, and you must be explicit about which one is installed:

```bash
# for tests (Node ABI)
cd node_modules/better-sqlite3 && ../../node_modules/.bin/node-gyp rebuild --release

# for the app (Electron ABI) - npm start does this automatically
npm start
```

Verify the switch with `node -e "require('better-sqlite3')(':memory:')"` before trusting a test run.

### Example

`npm rebuild better-sqlite3` is NOT enough on this machine: npm's `allowScripts` policy blocks the
package's install script, so it reports success without compiling. Running `node-gyp` directly in the
package directory is what actually rebuilds it.

### When To Use

Before any `vitest`/`node --test` run that loads the DB, and before launching the Electron app.

### When Not To Use

Not needed for pure-unit suites that never open SQLite, and not a fix for genuine assertion failures —
check the ABI error text first, since the failure list is otherwise misleading.

## Verify a rename with the compiler, not with grep

### Problem

A 17k-occurrence brand rename can leave the tree looking consistent while imports, mocks, snapshots
and test expectations disagree with each other.

### Solution

Use `npm run ts` as the primary gate (it resolves every import and alias), then the unit suites, then a
live launch. Grep counts alone cannot distinguish "renamed correctly" from "renamed both sides badly".

### Example

`npm run ts` caught a broken `@dyad-sh/supabase-management-js` resolution caused by a renamed npm scope
folder; the test suite caught escaped-regex expectations (`www\.triad\.sh` vs an emitted
`https://www.dyad.sh/...`).

### When To Use

Any repo-wide identifier change.

### When Not To Use

Not sufficient alone for behaviour that no test covers (e2e snapshots, packaging).

## Protect external identities during a rebrand

### Problem

Renaming every occurrence of a brand breaks dependency resolution, outbound API calls and licence
compliance.

### Solution

Classify before rewriting. Protect every URL containing the old brand (not just the main domain —
Cloud Run and storage hosts hide elsewhere), the published npm scope (`@dyad-sh/*`), repo ids
(`dyad-sh/dyad`), and LICENSE/NOTICE/CLA text. Replace only `Dyad`/`DYAD`/`dyad` outside those spans.

### Example

`https://staging---dyad-llm-engine-*.a.run.app` and `staging---dyad-llm-engine` in `package.json`
are not covered by a `*.dyad.sh` rule and were corrupted on the first dry run.

### When To Use

Any rebrand of a fork that talks to the upstream vendor's services.

### When Not To Use

When the fork is fully standalone and owns every endpoint.

## Renaming directories: prune before descending

### Problem

A directory rename pass with `os.walk(topdown=False)` renamed `node_modules/@dyad-sh` even though
`node_modules` was in the skip list, breaking module resolution.

### Solution

`dirnames[:] = [...]` only prunes in `topdown=True`. Walk top-down to prune, then rename directories
deepest-first in a second explicit pass over the collected list. Never let a bulk tool recurse into
`node_modules`, `.git`, or build output.

### Example

The typecheck reported `TS2307: Cannot find module '@dyad-sh/supabase-management-js'` in six files
after the scope folder had been renamed to `@triad-sh`.

### When To Use

Any bulk file/directory rename.

### When Not To Use

n/a — this is a correctness rule for filesystem walks.

## Forge's start command needs a real TTY

### Problem

`npm start` launched from a background wrapper logs `Launched Electron app` and then exits, with
`X [ERROR] The build was canceled` as the final line, which reads like a build failure.

### Solution

Run it interactively. The same argument vector spawned directly (`electron <repo>`) stays alive, so the
difference is Forge's interactive lifecycle, not the app.

### When To Use

Whenever a launch "succeeds" but no window appears.

### When Not To Use

Packaged builds (`npm run make`) do not have this constraint.

## Prove a test failure predates your change with a worktree + junction

### Problem

After a large refactor, a failing suite says nothing about causation: the failure could be yours, a
missing postinstall artifact, a native-ABI mismatch, or a pre-existing upstream test that already
fails on this machine.

### Solution

Build a pristine tree at the pre-change commit and point it at the already-installed dependencies:

```bash
git worktree add --detach <scratch>/base HEAD
powershell -Command "New-Item -ItemType Junction -Path '<scratch>/base/node_modules' -Target '<repo>/node_modules'"
cd <scratch>/base && npx vitest run <the failing spec> --project unit
git worktree remove --force <scratch>/base      # delete the junction first on Windows
```

If the same spec fails the same way there, it is pre-existing. This turned a "did I break it?" question
into a one-minute answer twice.

### When To Use

Any time a refactor leaves a mixed pass/fail picture you cannot explain.

### When Not To Use

When the failure is an obvious module-resolution or type error that the compiler already localises.

## A brand name can hide across string-literal boundaries

### Problem

A token-level rename misses brands split for streaming/parsing tests, e.g.
`filter("Example: <dy") + filter('ad-write path="a">...')`. The concatenation forms `<dyad-write>` at
runtime but no file contains the string `dyad`.

### Solution

After a sweep, run the suites that exercise chunked streaming and tag parsers, and grep for partial
fragments (`<dy`, `ad-write`, `triad-` prefixes) rather than only the full brand word.

### When To Use

Renames in codebases that test incremental/partial input.

### When Not To Use

When no such split-literal tests exist (check first; it is cheap).

## Tool suites can fail on a missing vendored binary

### Problem

34 `grepTool` tests failed with `spawn C:\...\rg.exe ENOENT` after a refactor that had nothing to do
with search. `@vscode/ripgrep` downloads `bin/rg.exe` in a postinstall script that npm blocks on this
machine, so the package is present but empty.

### Solution

Run the package's own script: `cd node_modules/@vscode/ripgrep && node ./lib/postinstall.js`, then
verify `./bin/rg.exe --version`. Same class of fix as Electron and dugite.

### When To Use

Any "spawn <binary> ENOENT" in a dependency that vendors a tool at install time.

### When Not To Use

When the binary is genuinely expected from the system PATH and is installed.
