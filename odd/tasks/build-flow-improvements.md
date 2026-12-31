# Tasks: Build Flow Improvements

**Feature**: `build-flow-improvements`
**Status**: implemented on `feat/build-flow-improvements`; awaiting push and PR (user decision)
**Branch**: `feat/build-flow-improvements` (5 commits on top of `main` at `f17af3a`)

## Context

Follow-up to the merged `build-pipeline-speed` work (PR #763 and #764, main at `f17af3a`). Turborepo, `bun fmt`, incremental `bun check`, `bun test` for API/shared, CI Bun 1.5 pin, Turbo cache and filtered PR checks are already in place. This plan covers the next workflow improvements.

## Specs

- **S1** — User's request, verbatim: "armamos otro flujo ODD para todos los piuntos y los encramos en una session nueva?"
- **S2** — Cache the mobile verification bundles in CI (`verify-web`, `verify-android`, `verify-ios`): turn their outputs into cacheable tasks (Turbo task outputs or `actions/cache` keyed by inputs) so they are not regenerated when mobile inputs did not change, while keeping the same required check names and guards. Manual validation: a second run with unchanged inputs skips the bundle work; a change under `apps/mobile/**` invalidates the cache and reruns it.
- **S3** — Deduplicate test execution in CI: stop running `packages/shared` tests multiple times across `validate-mobile`, `validate-api`, `validate-admin` and `ci-api`, and avoid API test/typecheck duplication between `ci-pr` and `ci-api`. Keep all existing check names and required jobs. Manual validation: PR CI is green, the same checks remain, and shared/API tests run once per changed surface.
- **S4** — Cache Chromium for Playwright in CI (`ci-map-tiles` and the Playwright e2e job if applicable) keyed by the installed Playwright version; keep `playwright install-deps` for OS packages. Manual validation: repeated runs reuse the browser cache and the render/e2e jobs still pass.
- **S5** — Split the Makefile into focused includes (`make/api.mk`, `make/mobile.mk`, `make/map.mk`, `make/deploy.mk` or similar) behind a short root `Makefile` using `-include`, preserving every existing target name and behavior; add a one-line `scripts-typecheck-force` target (`bun check -i --force --project scripts/tsconfig.json`). Optional strict shell mode only per audited recipe (no global `.SHELLFLAGS`). Manual validation: `make help` lists the same targets, `make validate` and `make test-scripts` exit 0, and every moved target behaves identically.
- **S6** — Normalize `test-changed` semantics: replace the mixed Vitest/Bun `--changed` and Jest `--changedSince=HEAD` behavior with one documented mechanism (for example a shared changed-file calculation or Turbo filter) or explicitly document the limitation. Manual validation: clean tree runs nothing; a touched API test runs only that file; a changed shared file runs the affected downstream app tests.
- **S7** — Speed up `.githooks/pre-commit` by running the independent `test-ci`, `lint` and `typecheck` steps through Turbo/parallel execution (with cache) and keeping every gate (format fix, doctor-ci, deps-check, expo-doctor non-blocking, gga). Manual validation: the hook runs every existing step with the same pass/fail behavior and is measurably faster.
- **S8** — Add a unified coverage entry point (for example `make coverage` / `check-tests-coverage`): Jest coverage for mobile/admin, `bun test --coverage` for API/shared, producing a clear per-workspace summary. Manual validation: the target exits 0 and reports coverage for all four workspaces.
- **S9** — Out of scope: migrating mobile/admin tests away from Jest/`jest-expo` (requires RN preset compatibility), global Makefile strict shell flags (reverted in PR #763 after review), remote Turbo cache (external service), and dependency/toolchain upgrades. A phase may not pull these in silently.
- **S10** — Acceptance: all existing CI job/check names and Makefile target names stay unchanged; `make validate`, `make test`, `make deps-check`, `make test-scripts` are green; CI wall-clock time improves for the targeted jobs with evidence recorded in the Log.

## Out of scope (deliberately left out, with reasons)

| #   | Excluded                                                                           | Why                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X1  | Migrating mobile/admin to `bun test`                                               | `jest-expo` + `@testing-library/react-native` need Jest's RN preset; Bun's Vitest compat does not cover it.                                                    |
| X2  | Global strict shell flags in the Makefile                                          | Reverted in PR #763 (commit `6185de9`) after CodeRabbit review: `sync-translations-*`, `precommit-logs*` and optional-var recipes rely on non-strict behavior. |
| X3  | Remote Turborepo cache                                                             | Requires external service/account; local and GitHub Actions cache are enough for now.                                                                          |
| X4  | Dependency, Bun or TypeScript upgrades                                             | Keep `bun@1.5.0`, TS and catalog pinned as part of this work.                                                                                                  |
| X5  | Deploy workflow behavior and Cloudflare secrets/R2/KV/map-tiles publishing recipes | Operational flows stay untouched; only the build/check loop is optimized.                                                                                      |

## Tasks

| ID  | Description                                               | Specs   | Route  | Commit  |
| --- | --------------------------------------------------------- | ------- | ------ | ------- |
| T1  | Cache mobile `verify-*` bundles in CI                     | S2, S10 | inline | e5b2850 |
| T2  | Deduplicate shared/API CI test execution                  | S3, S10 | inline | e5b2850 |
| T3  | Cache Playwright Chromium in CI                           | S4, S10 | inline | e5b2850 |
| T4  | Split Makefile includes and add `scripts-typecheck-force` | S5, S10 | inline | 6212b14 |
| T5  | Normalize `test-changed` change selection                 | S6, S10 | inline | c154a89 |
| T6  | Parallelize/speed up pre-commit hook via Turbo            | S7, S10 | inline | c154a89 |
| T7  | Add unified coverage target                               | S8, S10 | inline | c154a89 |

## Log

- **L1** — User's original request, verbatim: "armamos otro flujo ODD para todos los piuntos y los encramos en una session nueva?"
- **L2** — Follow-up to merged `build-pipeline-speed`: PR #763 (`4204564`) and PR #764 (`f17af3a`) are merged on `main`; local main is at `f17af3a`, `make validate` and `make test` exit 0. The seven candidate improvements come from the post-merge assessment: mobile verify bundle caching, CI test dedup, Playwright Chromium cache, Makefile split + `scripts-typecheck-force`, `test-changed` normalization, pre-commit parallelization, and unified coverage.
- **L3** — (superseded by L4–L9: the plan was executed on this branch starting with `e5b2850`.)
- **L4** — Implementation started in a fresh session on branch `feat/build-flow-improvements`. T1–T3 (`e5b2850`): `ci-pr.yml` caches `verify-web` (`apps/mobile/dist` + worker) and `verify-android`/`verify-ios` (`/tmp/sonora-*-bundle`) keyed by mobile/shared inputs and runs the same guards on cache hits; `validate-shared` runs shared tests once; `validate-api` runs API lint only while `ci-api.yml` owns API tests+typecheck (paths widened to `bun.lock`, `turbo.json`); `ci-map-tiles.yml` caches `~/.cache/ms-playwright` keyed by installed Playwright version and keeps `playwright install-deps chromium`. Local evidence: YAML parses, Playwright version resolves to `1.64.1`; cache-hit/CI wall-clock behavior is pending the PR CI run.
- **L5** — T4 (`6212b14`): Makefile split into `make/{mobile,api,map,ci,deploy}.mk` behind `-include` in original order, `scripts-typecheck-force` added, `help` scans `$(MAKEFILE_LIST)`, Makefile contract test reads all `make/*.mk`. Evidence: `make help` diff is the baseline plus only `scripts-typecheck-force`; target set diff is missing=[] added=[scripts-typecheck-force]; `make test-scripts` exits 0. Note: the format hook's `git add -u` swept the `.githooks/pre-commit` parallelization edit into this commit.
- **L6** — T5–T7 (`c154a89`): `scripts/test-changed.ts` replaces the mixed `--changed`/`--changedSince` behavior (changed test file runs alone; changed workspace source runs full workspace; changed shared source runs shared+api+mobile+admin; clean tree exits 0) with 6 unit tests; `make test-ci` runs `turbo run test --output-logs=errors-only`; pre-commit runs `test-ci`, `lint`, `typecheck` concurrently in background subshells preserving order and fail-fast gate before `doctor-ci`/`deps-check`/`expo-doctor`/`gga`; `make coverage` runs `bun test --coverage` for api/shared and Jest `--coverage` for mobile/admin.
- **L8** — Native review outcomes per commit: `e5b2850` escalated with two CRITICAL cache-key findings (R3-001, R4-cache-verify-web-key), resolved by `74593c1`; `74593c1`, `c154a89` and `eda6166` approved and closed by native review; `6212b14` (~2000 mechanical lines) exceeds the native reviewer context budget and was not natively reviewable — a per-domain split attempt was blocked because intermediate states cannot pass the pre-commit hook (L9). Structural verification stands for `6212b14`: `make help` diff is baseline plus `scripts-typecheck-force`; target set diff is missing=[] added=[scripts-typecheck-force]; `make validate` and `make test-scripts` exit 0.
- **L9** — Discovered during the split attempt: the pre-`c154a89` `test-ci` recipe (`cd apps/mobile && bun run jest …`) cannot pass — jest is a devDependency, not a package script (bun: `Script not found "jest"`). The turbo-based `test-ci` in `c154a89` fixes it. Recorded so future rebases over that range know those intermediate states cannot pass the hook.
- **L7** — Acceptance evidence (S10): `make validate`, `make test`, `make deps-check`, `make test-scripts` all exit 0. `make coverage` exits 0 and reports all four workspaces (api, shared, mobile, admin). `make test-changed`: clean tree prints `no changed test inputs.` and exits 0; touching `apps/api/src/utils/__tests__/db-errors.test.ts` ran only that file (4 pass); touching `packages/shared/src/index.ts` ran shared (406), api (750), mobile (1385), admin (27 tests) full suites. Pre-commit wall time dropped from 46s (old hook, T1–T3 commit) to 29s (parallel hook, T4 commit). CI-level cache/parallel wall-clock improvement (T1–T3) still needs the PR CI run to confirm. Commit slice exceeds the 400-line review guideline because the Makefile split is a mechanical move of ~1935 lines; split boundary is the Makefile-split commit `6212b14`.
