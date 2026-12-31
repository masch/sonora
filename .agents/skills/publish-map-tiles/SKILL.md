---
name: publish-map-tiles
description: "Trigger: publish map tiles, new map version, update map, rebuild map archive, MAP_ARTIFACT_VERSION, map-tiles-publish, upload map region, map bump PR. Builds and publishes a map region archive to staging or production and opens the config PR."
license: Apache-2.0
metadata:
  author: masch
  version: "1.0"
---

## Activation Contract

Use when the user asks to publish, update or refresh a map region (for example "publish a new map version", "upload new map tiles for calamuchita", "bump MAP_ARTIFACT_VERSION", "map update").

Do not activate for map sprite/glyph assets (style sheet icons: `map-assets-*` targets) or for OSM reference ingestion (`api-ingest-osm-*`).

## Hard Rules

- Staging full flow is `make map-tiles-publish-staging [REGION=<region>] [VERSION=<auto>] [FRESH=0|1] [CHECK=1]`; it picks the first free version, refuses an already-published one, builds, render-checks (CHECK=1), uploads and opens the config PR itself.
- Production has no one-command publish and no automatic deploy: build in staging first (or reuse a verified archive), then `make api-upload-map-tiles-production REGION=<r> VERSION=<v> ARCHIVE=<path> STYLE=<path>`, then `make map-tiles-bump-pr VERSION=<v> ENVIRONMENT=production`. Merging the production config PR does NOT deploy: dispatch the `1-PROD API` workflow (`gh workflow run "1-PROD API" --ref main`; the trigger is the workflow's display name, not the `deploy-api-production.yml` file name), then verify with `bun scripts/map-tiles/verify-published.ts --region=<r> --version=<v> --archive=<path> --api=$PRODUCTION_API --require-live`.
- Publishing and going live are two steps in that order: artifacts land first, the config PR merge (which deploys the API) is the go-live. Never publish a version and bump `MAP_ARTIFACT_VERSION` in the same action before the upload is verified.
- `FRESH=0` reuses the cached OSM extract; only style/patch changes may skip the refresh. An OSM-data update without `FRESH=1` rebuilds identical bytes from a weeks-old extract.
- Never bypass hooks or publish over an existing version; uploads are create-only per version key.

## Decision Gates

| Situation | Action |
| --- | --- |
| User names no version | Let the target pick the first free version; report it |
| Only style or patches changed | `FRESH=0 CHECK=1` is enough |
| OSM content changed | Fresh extract (`FRESH=1` or default) |
| Production requested | Run staging first unless a verified staging archive exists |
| Publish completed successfully | Ask the user whether to delete the local build cache (`.tools/cache`, ~3 GB: OSM extracts, tiler sources, built archives); never delete it unprompted, and never delete it before the upload is verified |
| Wrangler unauthenticated or style missing | Stop; the target refuses before building |
| Config PR merge | Staging deploys automatically; production needs an explicit `1-PROD API` dispatch |
| Source download stalls (a mirror holds the connection without sending bytes) | Run `make map-tiles-fetch-sources REGION=<r>` to pre-seed all sources with resume + verification, then relaunch the publish |

## Execution Steps

1. Confirm the region, whether OSM content changed, and the target environment.
2. Staging: run `make map-tiles-publish-staging` with the chosen flags; capture the version, archive path and config PR branch from its output.
3. Production: upload the verified archive with `api-upload-map-tiles-production`, open the bump PR with `map-tiles-bump-pr ENVIRONMENT=production`; after the user merges it, dispatch `1-PROD API` on `main` (workflow display name, not file name), then verify with `verify-published.ts --require-live` against production.
4. After a verified publish, ask the user whether to reclaim the local build cache; if yes, `rm -rf .tools/cache` (the next publish re-downloads sources and the extract). Record the answer in the report.
5. Report the config PR URL and state that merging it (API deploy for staging; the `1-PROD API` dispatch for production) is the go-live; do not merge or dispatch without the user.

## Output Contract

Return: environment, region, version, archive path, upload target result, config PR URL, verification output, whether the local build cache was kept or reclaimed, and that go-live happens when the config PR merges (plus the `1-PROD API` dispatch for production).

## References

- `docs/map-tiles.md` — what published tiles carry, the publish/go-live order, flags and examples.
- `scripts/map-tiles/README.md` — build pipeline, patches and verification scripts.
- `make/map.mk` — `map-tiles-publish-staging`, `api-upload-map-tiles-*`, `map-tiles-bump-pr`.
