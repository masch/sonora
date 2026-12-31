---
name: bump-minimum-app-version
description: "Trigger: bump minimum app version, raise app version floor, force app update, force download of an app version, production update floor, MINIMUM_APP_VERSION, BLOCK_OLDER_VERSIONS, app version gate. Raises the production minimum app version in wrangler.toml and opens the issue and PR."
license: Apache-2.0
metadata:
  author: masch
  version: "1.0"
---

## Activation Contract

Use when the user asks to force production clients onto a new app version (for example "force the download of version 1.0.172 in production"), or names `MINIMUM_APP_VERSION` in `apps/api/wrangler.toml`.

Do not activate for map artifact versions (`MAP_ARTIFACT_VERSION`), changelog bumps, or staging-only work.

## Hard Rules

- Change only `MINIMUM_APP_VERSION` in `apps/api/wrangler.toml`; keep `BLOCK_OLDER_VERSIONS = "true"` unless the user explicitly asks to change it.
- The value is bare semver without a `v` prefix: tags are `prod-v1.0.172`, the variable is `"1.0.172"`.
- Target version must already exist as tag `prod-v<version>` and be an ancestor of or equal to `main`; otherwise stop and ask, never gate clients on an unreleased version.
- Never deploy production from this skill; merging and running `deploy-api-production` stay explicit follow-ups.
- Work on a feature branch off `main` (`chore/production-minimum-version-<version>`), never on `main`, and never bypass hooks.
- The floor blocks every client with version `< MINIMUM_APP_VERSION` (mobile `computeVersionStatus` uses `gte`), so raising it also keeps newer builds allowed. If the user wants to block newer builds too (exact-version force), stop and clarify: that needs code, not a config bump.

## Decision Gates

| Situation | Action |
| --- | --- |
| `prod-v<version>` tag missing or not on `main` | Ask which released version to use; stop |
| Current value already equals target | Report no-op; do not open issue or PR |
| User names a version format with leading `v` | Strip the `v` for the variable |
| Request is staging | Staging has no `MINIMUM_APP_VERSION`; clarify |

## Execution Steps

1. Verify `git fetch origin --tags` and `git rev-parse prod-v<version>` exists and is an ancestor of `origin/main`; check current value with `grep -n '^MINIMUM_APP_VERSION' apps/api/wrangler.toml`.
2. Confirm working tree clean and `main` up to date; create `chore/production-minimum-version-<version>`.
3. Edit `apps/api/wrangler.toml`: set `MINIMUM_APP_VERSION = "<version>"`.
4. Open a `type:chore` issue with the repo chore template: summary, why, acceptance criteria, area api.
5. Commit on the branch with Conventional Commit `chore(api): raise production minimum app version to <version>` referencing the issue; push.
6. Open the PR against `main` with summary, why, issue link, pre-commit checks and a note that production deployment is pending after merge.
7. Follow the normal high-risk verification and native review flow for the production-gating change.

## Output Contract

Return: issue URL, PR URL, branch, exact `wrangler.toml` diff, verification run, and that production deploy remains pending after merge.

## References

- `apps/api/wrangler.toml` - production floor and gate.
- `apps/api/src/middleware/config-guard.ts` - serves `minimumVersion` / `blockOlderVersions`.
- `apps/mobile/src/store/remote-config-store.ts` - `computeVersionStatus` consuming the gate.
