# ── Self-built map tiles: one region in, one archive out ────────
# The published archive is built here, not downloaded from a third party. The one command an
# operator usually wants is `make map-tiles-publish-staging` (further down): today's extract,
# built, published to staging and verified in a single run. The targets below are the pieces it
# wraps. One command,
# one region: the script reads the pinned upstream commit (scripts/map-tiles/upstream.json),
# checks out that commit (or reuses the checkout already on it), applies
# scripts/map-tiles/patches/*.patch in filename order, builds the profile jar and runs the
# tiler over the region's bbox from MAP_REGIONS. Every step goes through one executor, so the
# first failure ends the run naming the step: a patch that no longer applies never reaches
# the compiler, and no `set -euo pipefail` has to be pasted by hand.
#
# CACHE is where the expensive things live: the checkout in <cache>/basemaps, the region's
# extract and the ~2.9 GB of auxiliary sources the tiler downloads in
# <cache>/planetiler/data/sources, and the archive the run writes to
# <cache>/out/<region>.pmtiles, which the api-upload-map-tiles-* targets below upload. Every
# download is resumed when interrupted, stopped when it stops delivering, and opened before the
# tiler reads it. The default is <repo>/.tools/cache — one git-ignored folder, nothing of the
# build's own living outside the checkout — so the only thing to decide is whether the
# repository's filesystem has room for ~4 GB:
#
#   make map-tiles-build REGION=calamuchita CACHE=/var/tmp/sonora-map-tiles   # another disk
#
# With that directory warm a region builds in ~4 min instead of ~18 min cold, because the next
# run reuses the checkout and the sources under it.

MAXZOOM ?= 16
# Empty means the script's default: <repo>/.tools/cache, the one folder .gitignore holds.
# Set CACHE=<dir> only to keep the ~4 GB of sources somewhere else for a while.
CACHE ?=
# The pinned JDK 21 + Maven that `make map-tiles-toolchain` installs, in the same ignored
# folder. The repository carries the versions and digests; the binaries never enter git.
TOOLCHAIN ?= $(CURDIR)/.tools/toolchain
# Empty when the pinned toolchain is absent: the build then runs with whatever the shell
# already exported, so an inherited JAVA_HOME pointing at a JDK 21 is not overwritten by an
# empty one. When it is present, both its bin directories go ahead of PATH.
TOOLCHAIN_ENV = $(if $(wildcard $(TOOLCHAIN)/jdk/bin/java),JAVA_HOME="$(TOOLCHAIN)/jdk" PATH="$(TOOLCHAIN)/jdk/bin:$(TOOLCHAIN)/maven/bin:$$PATH",)

.PHONY: map-tiles-toolchain
map-tiles-toolchain: ## Install the pinned JDK 21 + Maven outside the repo (Adoptium + Apache, digest-checked). Usage: make map-tiles-toolchain [TOOLCHAIN=<dir>]
	bun scripts/map-tiles/toolchain.ts $(if $(TOOLCHAIN),--root="$(TOOLCHAIN)",)

.PHONY: map-tiles-render-check
map-tiles-render-check: ## Render a built archive with the repo style in headless Chromium and report the labels it draws. Usage: make map-tiles-render-check ARCHIVE=<cache>/out/<region>.pmtiles [EXPECT="Bosque Umepay"]
	bun scripts/map-tiles/render-check.ts --archive="$(ARCHIVE)" $(if $(EXPECT),--expect="$(EXPECT)",)

# Pre-seeds every source the tiler reads — resumed, size-checked and verified — so a build that
# follows finds them on disk and planetiler downloads nothing of its own.
.PHONY: map-tiles-fetch-sources
map-tiles-fetch-sources: ## Pre-seed every tiler source (resumed + verified) so a build downloads nothing. Usage: make map-tiles-fetch-sources [REGION=calamuchita] [CACHE=dir]
	bun scripts/map-tiles/fetch-sources.ts $(if $(REGION),--region="$(REGION)",) $(if $(CACHE),--cache="$(CACHE)",)

.PHONY: map-tiles-build
map-tiles-build: ## Build one region's PMTiles archive (needs JDK 21 + Maven). Usage: make map-tiles-build REGION=calamuchita [MAXZOOM=16] [CACHE=dir] [REFRESH_EXTRACT=1]
	$(TOOLCHAIN_ENV) bun scripts/map-tiles/build.ts --region="$(REGION)" --maxzoom="$(MAXZOOM)" $(if $(CACHE),--cache="$(CACHE)",) $(if $(REFRESH_EXTRACT),--refresh-extract,)

# ── Map tiles & style (public bucket) ────────────
# Map artifacts are immutable per version, so they are cached for a year and the
# client never revalidates. --remote is required: without it wrangler writes to its
# local Miniflare simulation and the deployed Worker keeps seeing an empty bucket.

# The upload targets run wrangler from apps/api, so a repository-relative path is resolved there
# and fails *after* the archive is already in the bucket. Both paths are resolved once, against
# the repository root, and the target refuses to start when either file is missing.
MAP_ARCHIVE_PATH = $(if $(filter /%,$(ARCHIVE)),$(ARCHIVE),$(CURDIR)/$(ARCHIVE))
MAP_STYLE_PATH = $(if $(filter /%,$(STYLE)),$(STYLE),$(CURDIR)/$(STYLE))

.PHONY: api-upload-map-tiles-staging
api-upload-map-tiles-staging: ## Upload a map region archive + style to the staging public bucket. Usage: make api-upload-map-tiles-staging REGION="calamuchita" VERSION="v1" ARCHIVE="path/region-v1.pmtiles" STYLE="path/style-v1.json"
	@if [ -z "$(REGION)" ] || [ -z "$(VERSION)" ] || [ -z "$(ARCHIVE)" ] || [ -z "$(STYLE)" ]; then \
		echo "Error: REGION, VERSION, ARCHIVE and STYLE are required."; \
		echo "  make api-upload-map-tiles-staging REGION=calamuchita VERSION=v1 ARCHIVE=path/region-v1.pmtiles STYLE=path/style-v1.json"; \
		exit 1; \
	fi
	@for f in "$(MAP_ARCHIVE_PATH)" "$(MAP_STYLE_PATH)"; do \
		if [ ! -f "$$f" ]; then echo "Error: $$f does not exist; nothing was uploaded."; exit 1; fi; \
	done
	@bun scripts/map-tiles/verify-published.ts --assert-free --region="$(REGION)" --version="$(VERSION)" --api="$(STAGING_API)"
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-staging-public-audio/tiles/$(REGION)/$(VERSION).pmtiles --file="$(MAP_ARCHIVE_PATH)" --content-type=application/octet-stream --cache-control="public, max-age=0, must-revalidate" --config wrangler.staging.toml --remote
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-staging-public-audio/styles/$(VERSION).json --file="$(MAP_STYLE_PATH)" --content-type=application/json --cache-control="public, max-age=0, must-revalidate" --config wrangler.staging.toml --remote
	@echo "Uploaded tiles/$(REGION)/$(VERSION).pmtiles and styles/$(VERSION).json to the staging public bucket"

.PHONY: api-upload-map-tiles-production
api-upload-map-tiles-production: ## Upload a map region archive + style to the production public bucket. Usage: make api-upload-map-tiles-production REGION="calamuchita" VERSION="v1" ARCHIVE="path/region-v1.pmtiles" STYLE="path/style-v1.json"
	@if [ -z "$(REGION)" ] || [ -z "$(VERSION)" ] || [ -z "$(ARCHIVE)" ] || [ -z "$(STYLE)" ]; then \
		echo "Error: REGION, VERSION, ARCHIVE and STYLE are required."; \
		echo "  make api-upload-map-tiles-production REGION=calamuchita VERSION=v1 ARCHIVE=path/region-v1.pmtiles STYLE=path/style-v1.json"; \
		exit 1; \
	fi
	@for f in "$(MAP_ARCHIVE_PATH)" "$(MAP_STYLE_PATH)"; do \
		if [ ! -f "$$f" ]; then echo "Error: $$f does not exist; nothing was uploaded."; exit 1; fi; \
	done
	@bun scripts/map-tiles/verify-published.ts --assert-free --region="$(REGION)" --version="$(VERSION)" --api="$(PRODUCTION_API)"
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-production-public-audio/tiles/$(REGION)/$(VERSION).pmtiles --file="$(MAP_ARCHIVE_PATH)" --content-type=application/octet-stream --cache-control="public, max-age=31536000, immutable" --remote
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-production-public-audio/styles/$(VERSION).json --file="$(MAP_STYLE_PATH)" --content-type=application/json --cache-control="public, max-age=31536000, immutable" --remote
	@echo "Uploaded tiles/$(REGION)/$(VERSION).pmtiles and styles/$(VERSION).json to the production public bucket"

# ── One command: today's OSM on staging ─────────
# The trap this target closes: a cached extract is never refreshed (see "A cached extract is kept
# rather than refreshed" in scripts/map-tiles/README.md), so `make map-tiles-build` after an OSM
# change rebuilds the same bytes from the same weeks-old file and the map looks untouched. One
# run here discards the cached extract, builds, publishes and then proves that staging serves the
# bytes it built — from the urls clients are actually told, not from the bucket we think we wrote.
#
#   make map-tiles-publish-staging                      # calamuchita v1, fresh extract
#   make map-tiles-publish-staging FRESH=0              # reuse the cached extract (patches/style only)
#   make map-tiles-publish-staging VERSION=v2 CHECK=1   # a new key, render-checked before uploading
#
# Budget: ~5 minutes warm (3m57s of it tiling) plus the extract, on top of whatever the cache is
# missing. CHECK=1 adds headless Chromium. Nothing is uploaded when the build fails.
STAGING_API ?= https://sonora-api-staging.sonora-api.workers.dev
PRODUCTION_API ?= https://sonora-api.sonora-api.workers.dev
# 1 discards the cached Geofabrik extract first, which is the whole point of the target.
FRESH ?= 1
# 1 runs `make map-tiles-render-check` between the build and the upload.
CHECK ?= 0
# 1 opens the config PR that makes the version live; 0 leaves it for `map-tiles-bump-pr`.
BUMP ?= 1
PUBLISH_STYLE ?= assets/map/styles/v1.json

.PHONY: map-tiles-publish-staging
map-tiles-publish-staging: ## Refresh the region's OSM extract, build it, publish it to staging and verify what staging serves. Usage: make map-tiles-publish-staging [REGION=calamuchita] [VERSION=<auto>] [FRESH=0] [CHECK=1]
	@set -eu; \
	region="$(if $(REGION),$(REGION),calamuchita)"; \
	version="$(VERSION)"; \
	if [ -z "$$version" ]; then \
		echo "==> no VERSION given: asking for the first version nobody published"; \
		version="$$(bun scripts/map-tiles/verify-published.ts --first-free --region="$$region" --api="$(STAGING_API)")" || { \
			echo "Error: no free version to publish for $$region; nothing was built."; exit 1; }; \
	fi; \
	# A version a device cannot key must fail before the upload, not after it. \
	bun scripts/map-tiles/bump-version.ts --check-version="$$version" || { \
		echo "Error: \"$$version\" is not a version an archive can be published under; nothing was built."; exit 1; }; \
	cache="$(if $(CACHE),$(abspath $(CACHE)),$(CURDIR)/.tools/cache)"; \
	archive="$$cache/out/$$region.pmtiles"; \
	style="$(CURDIR)/$(PUBLISH_STYLE)"; \
	if [ ! -f "$$style" ]; then echo "Error: $$style does not exist; nothing was built or uploaded."; exit 1; fi; \
	if ! ( cd $(API_DIR) && bunx wrangler whoami >/dev/null 2>&1 ); then \
		echo "Error: wrangler is not authenticated; run \`bunx wrangler login\` from $(API_DIR)."; \
		echo "       Nothing was built or uploaded."; exit 1; \
	fi; \
	echo "==> staging: $$region $$version (style $(PUBLISH_STYLE))"; \
	echo "==> a published version is written once: checking $$region $$version is free"; \
	bun scripts/map-tiles/verify-published.ts --assert-free --region="$$region" --version="$$version" --api="$(STAGING_API)"; \
	previous="$$(bun scripts/map-tiles/verify-published.ts --snapshot --region="$$region" --api="$(STAGING_API)")" || previous=; \
	echo "==> /config advertises $${previous:-<nothing, this region is not published>} bytes for $$region"; \
	echo "==> toolchain (free when it is already stamped)"; \
	$(MAKE) --no-print-directory map-tiles-toolchain; \
	echo "==> build"; \
	$(MAKE) --no-print-directory map-tiles-build REGION="$$region" CACHE="$$cache" $(if $(filter-out 0,$(FRESH)),REFRESH_EXTRACT=1,); \
	if [ "$(CHECK)" != "0" ]; then \
		echo "==> render check"; \
		bun scripts/map-tiles/render-check.ts --archive="$$archive"; \
	fi; \
	echo "==> publish"; \
	$(MAKE) --no-print-directory api-upload-map-tiles-staging REGION="$$region" VERSION="$$version" ARCHIVE="$$archive" STYLE="$$style"; \
	echo "==> verify what staging serves"; \
	bun scripts/map-tiles/verify-published.ts --region="$$region" --version="$$version" --archive="$$archive" --api="$(STAGING_API)" $${previous:+--previous-bytes=$$previous}; \
	if [ "$(BUMP)" != "0" ]; then \
		echo "==> open the config PR that makes $$version live"; \
		bun scripts/map-tiles/bump-version.ts --environment=staging --version="$$version" --region="$$region" --archive="$$archive"; \
	fi; \
	echo "==> done: $$region $$version published; merge the config PR to make it live"

# ── The config PR that makes a published version live ──────────
# Publishing and going live are two steps, and this is the second one: it moves
# MAP_ARTIFACT_VERSION in the Worker config onto a branch of its own, pushes it and opens
# the pull request. It never touches your worktree or your branch, and merging the PR is
# what deploys the API and makes the version live. `map-tiles-publish-staging` runs it at
# the end unless BUMP=0.
#
# It refuses a version whose archive or style is not published: a config PR that names a
# missing object would make /config omit the region until somebody noticed.
#
#   make map-tiles-bump-pr VERSION=v2                      # staging
#   make map-tiles-bump-pr VERSION=v2 ENVIRONMENT=production
#   make map-tiles-bump-pr VERSION=v2 DRY=1                # print the PR, write nothing
.PHONY: map-tiles-bump-pr
map-tiles-bump-pr: ## Open the config PR that moves MAP_ARTIFACT_VERSION to a published version. Usage: make map-tiles-bump-pr VERSION=v2 [ENVIRONMENT=staging|production] [ARCHIVE=path] [DRY=1]
	@if [ -z "$(VERSION)" ]; then \
		echo "Error: VERSION is required."; \
		echo "  make map-tiles-bump-pr VERSION=v2 [ENVIRONMENT=staging|production] [ARCHIVE=path] [DRY=1]"; \
		exit 1; \
	fi
	@bun scripts/map-tiles/bump-version.ts --version="$(VERSION)" --environment="$(if $(ENVIRONMENT),$(ENVIRONMENT),staging)" --region="$(if $(REGION),$(REGION),calamuchita)" $(if $(ARCHIVE),--archive="$(ARCHIVE)",) $(if $(filter-out 0,$(DRY)),--dry-run,)

# ── Self-hosted map assets: glyphs + sprite (public bucket) ────
# The published style used to point `glyphs` and `sprite` at a third party
# (protomaps.github.io), so a slow or blocked host degraded labels even with full
# connectivity. These targets publish our own copy once. The version is not part
# of the path: fonts and the sprite sheet are content shared by every artifact
# version, not per-release builds.
#
# The directory mirrors the bucket exactly — <dir>/glyphs/<fontstack>/<range>.pbf
# and <dir>/sprites/light{,@2x}.{json,png} — because those paths are the ones the
# style template asks for, so nothing is renamed on the way up. The sprite is a
# base, not a directory: MapLibre appends `.json`, `.png` and `@2x.png` itself. Same
# rules as the archives above: immutable per object, and --remote is required, or
# wrangler writes to its local Miniflare simulation and the deployed Worker keeps
# seeing an empty bucket.

MAP_ASSETS_DIR ?= ./map-assets

.PHONY: api-upload-map-assets-staging
api-upload-map-assets-staging: ## Upload self-hosted map glyphs + sprite to the staging public bucket. Usage: make api-upload-map-assets-staging [MAP_ASSETS_DIR=./map-assets]
	@set -eu; \
	ASSETS="$(abspath $(MAP_ASSETS_DIR))"; \
	if [ ! -d "$$ASSETS" ]; then \
		echo "Error: map assets directory not found: $$ASSETS"; \
		echo "  Expected glyphs/<fontstack>/<range>.pbf and sprites/light{,@2x}.{json,png}"; \
		echo "  Pass MAP_ASSETS_DIR=/path/to/map-assets to upload another directory."; \
		exit 1; \
	fi; \
	if [ -z "$$(find "$$ASSETS" -type f | head -n 1)" ]; then \
		echo "Error: no files under $$ASSETS — nothing to upload."; \
		exit 1; \
	fi; \
	echo "Uploading to the staging public bucket (sonora-staging-public-audio):"; \
	(cd "$$ASSETS" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.pbf) TYPE=application/x-protobuf ;; \
			*.json) TYPE=application/json ;; \
			*.png) TYPE=image/png ;; \
			*) echo "Error: no content type for $$FILE (only .pbf, .json and .png are map assets)"; exit 1 ;; \
		esac; \
		echo "  $$TYPE  $$FILE"; \
	done; \
	(cd "$$ASSETS" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.pbf) TYPE=application/x-protobuf ;; \
			*.json) TYPE=application/json ;; \
			*.png) TYPE=image/png ;; \
		esac; \
		(cd $(API_DIR) && bunx wrangler r2 object put "sonora-staging-public-audio/$$FILE" --file="$$ASSETS/$$FILE" --content-type="$$TYPE" --cache-control="public, max-age=0, must-revalidate" --config wrangler.staging.toml --remote); \
	done; \
	echo "Uploaded the glyphs and the sprite to the staging public bucket"

.PHONY: api-upload-map-assets-production
api-upload-map-assets-production: ## Upload self-hosted map glyphs + sprite to the production public bucket. Usage: make api-upload-map-assets-production [MAP_ASSETS_DIR=./map-assets]
	@set -eu; \
	ASSETS="$(abspath $(MAP_ASSETS_DIR))"; \
	if [ ! -d "$$ASSETS" ]; then \
		echo "Error: map assets directory not found: $$ASSETS"; \
		echo "  Expected glyphs/<fontstack>/<range>.pbf and sprites/light{,@2x}.{json,png}"; \
		echo "  Pass MAP_ASSETS_DIR=/path/to/map-assets to upload another directory."; \
		exit 1; \
	fi; \
	if [ -z "$$(find "$$ASSETS" -type f | head -n 1)" ]; then \
		echo "Error: no files under $$ASSETS — nothing to upload."; \
		exit 1; \
	fi; \
	echo "Uploading to the production public bucket (sonora-production-public-audio):"; \
	(cd "$$ASSETS" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.pbf) TYPE=application/x-protobuf ;; \
			*.json) TYPE=application/json ;; \
			*.png) TYPE=image/png ;; \
			*) echo "Error: no content type for $$FILE (only .pbf, .json and .png are map assets)"; exit 1 ;; \
		esac; \
		echo "  $$TYPE  $$FILE"; \
	done; \
	(cd "$$ASSETS" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.pbf) TYPE=application/x-protobuf ;; \
			*.json) TYPE=application/json ;; \
			*.png) TYPE=image/png ;; \
		esac; \
		(cd $(API_DIR) && bunx wrangler r2 object put "sonora-production-public-audio/$$FILE" --file="$$ASSETS/$$FILE" --content-type="$$TYPE" --cache-control="public, max-age=31536000, immutable" --remote); \
	done; \
	echo "Uploaded the glyphs and the sprite to the production public bucket"

# ── Content images: experience covers + theme backgrounds (public bucket) ────
# The directory mirrors the bucket key layout exactly: experiences/covers/<name>.jpg
# and themes/<name>.jpg. Filenames are stable and descriptive, so replacing an image is
# overwriting the same key; objects are uploaded with `must-revalidate` so clients pick
# up the new ETag on the next request instead of caching the old bytes for a year.
CONTENT_IMAGES_DIR ?= ./assets/content-images

.PHONY: api-upload-content-images-staging
api-upload-content-images-staging: ## Upload experience covers + theme backgrounds to the staging public bucket. Usage: make api-upload-content-images-staging [CONTENT_IMAGES_DIR=./assets/content-images]
	@set -eu; \
	IMAGES="$(abspath $(CONTENT_IMAGES_DIR))"; \
	if [ ! -d "$$IMAGES" ]; then \
		echo "Error: content images directory not found: $$IMAGES"; \
		exit 1; \
	fi; \
	if [ -z "$$(find "$$IMAGES" -type f | head -n 1)" ]; then \
		echo "Error: no files under $$IMAGES — nothing to upload."; \
		exit 1; \
	fi; \
	echo "Uploading to the staging public bucket (sonora-staging-public-audio):"; \
	(cd "$$IMAGES" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.jpg|*.jpeg) TYPE=image/jpeg ;; \
			*.png) TYPE=image/png ;; \
			*.webp) TYPE=image/webp ;; \
			*) echo "Error: no content type for $$FILE (only .jpg, .jpeg, .png and .webp are content images)"; exit 1 ;; \
		esac; \
		echo "  $$TYPE  $$FILE"; \
		(cd $(API_DIR) && bunx wrangler r2 object put "sonora-staging-public-audio/$$FILE" --file="$$IMAGES/$$FILE" --content-type="$$TYPE" --cache-control="public, max-age=0, must-revalidate" --config wrangler.staging.toml --remote); \
	done; \
	echo "Uploaded the content images to the staging public bucket"

.PHONY: api-upload-content-images-production
api-upload-content-images-production: ## Upload experience covers + theme backgrounds to the production public bucket. Usage: make api-upload-content-images-production [CONTENT_IMAGES_DIR=./assets/content-images]
	@set -eu; \
	IMAGES="$(abspath $(CONTENT_IMAGES_DIR))"; \
	if [ ! -d "$$IMAGES" ]; then \
		echo "Error: content images directory not found: $$IMAGES"; \
		exit 1; \
	fi; \
	if [ -z "$$(find "$$IMAGES" -type f | head -n 1)" ]; then \
		echo "Error: no files under $$IMAGES — nothing to upload."; \
		exit 1; \
	fi; \
	echo "Uploading to the production public bucket (sonora-production-public-audio):"; \
	(cd "$$IMAGES" && find . -type f | sed 's|^\./||' | sort) | while IFS= read -r FILE; do \
		case "$$FILE" in \
			*.jpg|*.jpeg) TYPE=image/jpeg ;; \
			*.png) TYPE=image/png ;; \
			*.webp) TYPE=image/webp ;; \
			*) echo "Error: no content type for $$FILE (only .jpg, .jpeg, .png and .webp are content images)"; exit 1 ;; \
		esac; \
		echo "  $$TYPE  $$FILE"; \
		(cd $(API_DIR) && bunx wrangler r2 object put "sonora-production-public-audio/$$FILE" --file="$$IMAGES/$$FILE" --content-type="$$TYPE" --cache-control="public, max-age=0, must-revalidate" --config wrangler.toml --remote); \
	done; \
	echo "Uploaded the content images to the production public bucket"

# ── Self-hosted map assets: fetch + verify ──────
# The style publishes our own glyphs and sprite paths, so the bucket has to hold the
# files behind them: the font ranges of every stack the style names and the three
# files of the sprite base. The bytes are Protomaps' own assets, pinned by revision
# in packages/shared/src/map/glyphs.ts, and which of them are needed is read from the
# style — so this is event-driven, not periodic. Re-run fetch when the style names a
# new font stack, when GLYPH_RANGES widens, when the upstream revision is bumped, or
# for a fresh bucket; re-run verify after any of those, and after an upload.
#
# `fetch` downloads into $(MAP_ASSETS_DIR) (gitignored) and uploads nothing, so a
# human still decides when the bucket changes. `verify` probes the public urls the
# style would request and exits non-zero naming exactly what to upload, which is what
# a client sees as a 404 for every label and every icon.

STYLE_URL ?= $(API_STAGING_URL)/media/public/styles/v1.json
ORIGIN ?=

.PHONY: map-assets-fetch
map-assets-fetch: ## Download the glyphs + sprite the style names into $(MAP_ASSETS_DIR) (uploads nothing). [STYLE_URL=url|path] [MAP_ASSETS_DIR=path] [FORCE=1]
	bun run scripts/map-assets.ts fetch --style="$(STYLE_URL)" --out="$(MAP_ASSETS_DIR)" $(if $(FORCE),--force,)

# The upstream sheet has no lodging glyph, so the sprite we publish is the fetched one plus
# this repository's own two icons. It is a separate step on purpose: `fetch` stays a mirror
# of the pinned revision, and what we add to it is ours and testable on its own. Run it
# after `fetch`, before uploading, and `--check` (`ICONS_CHECK=1`) to confirm what is on disk.

.PHONY: map-assets-icons
map-assets-icons: ## Append this repository's own sprite icons to the fetched sheet, 1x and 2x. Usage: make map-assets-icons [MAP_ASSETS_DIR=./map-assets] [ICONS_CHECK=1]
	bun scripts/map-sprites/extend.ts --dir="$(MAP_ASSETS_DIR)/sprites" $(if $(ICONS_CHECK),--check,)

.PHONY: map-assets-verify
map-assets-verify: ## Probe the public glyphs + sprite urls the style requests; names what is missing. [STYLE_URL=url|path] [ORIGIN=url]
	bun run scripts/map-assets.ts verify --style="$(STYLE_URL)" $(if $(ORIGIN),--origin="$(ORIGIN)",)

# ── OSM reference ingestion (map documents) ──────
# Turns OSM objects the basemap schema cannot carry (named buildings, tourism,
# historic, amenities, shops) into one global reference document, with its i18n
# keys. Idempotent: the document key is derived from the region, so re-running
# replaces it instead of duplicating. Overpass is a shared community service, so
# the script sends one combined query, identifies itself and backs off on 429/502.

REGION ?= calamuchita

.PHONY: api-ingest-osm-dry-run
api-ingest-osm-dry-run: ## Preview the OSM reference ingestion: writes nothing anywhere. Usage: make api-ingest-osm-dry-run [REGION=calamuchita] [OUT=path.json] [LIST=1]
	@cd $(API_DIR) && bun src/scripts/ingest-osm-references.ts --region=$(REGION) --dry-run $(if $(OUT),--out=$(OUT),) $(if $(LIST),--list,)

.PHONY: api-ingest-osm-staging
api-ingest-osm-staging: ## Publish OSM references to the staging API. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. [REGION=calamuchita]
	@KEY="$${ADMIN_API_KEY:-}"; \
	if [ -z "$$KEY" ]; then \
		if exec 3</dev/tty 2>/dev/null; then \
			printf "Admin key (input hidden): " > /dev/tty; \
			read -s -u 3 KEY; \
			exec 3<&-; \
			printf "\n" > /dev/tty; \
		else \
			read -r KEY; \
		fi; \
	fi; \
	KEY=$$(printf '%s' "$$KEY" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$KEY" ]; then \
		echo "Error: no admin key provided."; \
		exit 1; \
	fi; \
	cd $(API_DIR) && ADMIN_API_KEY="$$KEY" bun src/scripts/ingest-osm-references.ts --region=$(REGION) --publish --api=$(API_STAGING_URL)

.PHONY: api-ingest-osm-production
api-ingest-osm-production: ## Publish OSM references to the production API. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. [REGION=calamuchita]
	@KEY="$${ADMIN_API_KEY:-}"; \
	if [ -z "$$KEY" ]; then \
		if exec 3</dev/tty 2>/dev/null; then \
			printf "Admin key (input hidden): " > /dev/tty; \
			read -s -u 3 KEY; \
			exec 3<&-; \
			printf "\n" > /dev/tty; \
		else \
			read -r KEY; \
		fi; \
	fi; \
	KEY=$$(printf '%s' "$$KEY" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$KEY" ]; then \
		echo "Error: no admin key provided."; \
		exit 1; \
	fi; \
	cd $(API_DIR) && ADMIN_API_KEY="$$KEY" bun src/scripts/ingest-osm-references.ts --region=$(REGION) --publish --api=$(API_PRODUCTION_URL)

.PHONY: api-create-coupon-staging
api-create-coupon-staging: ## Create a group trip coupon on staging. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. Usage: make api-create-coupon-staging EXP_ID="<id>" EMAIL="mail" STARTS="date" EXPIRES="date" NOTES="text" [MAX=1]
	@if [ -z "$(EXP_ID)" ] || [ -z "$(EMAIL)" ] || [ -z "$(STARTS)" ] || [ -z "$(EXPIRES)" ] || [ -z "$(NOTES)" ]; then \
		echo "Error: EXP_ID, EMAIL, STARTS, EXPIRES and NOTES parameters are required."; \
		echo "Example: make api-create-coupon-staging EXP_ID=\"<uuid>\" EMAIL=\"user@mail.com\" STARTS=\"2026-10-09T00:00:00-03:00\" EXPIRES=\"2026-12-31T23:59:59-03:00\" NOTES=\"Viaje Grupal\" MAX=3"; \
		exit 1; \
	fi; \
	NORM_STARTS=$$(date -u -d "$(STARTS)" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || bun -e 'const d = new Date(process.argv[1]); if (isNaN(d)) process.exit(1); console.log(d.toISOString())' "$(STARTS)"); \
	NORM_EXPIRES=$$(date -u -d "$(EXPIRES)" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || bun -e 'const d = new Date(process.argv[1]); if (isNaN(d)) process.exit(1); console.log(d.toISOString())' "$(EXPIRES)"); \
	if [ -z "$$NORM_STARTS" ] || [ -z "$$NORM_EXPIRES" ]; then \
		echo "Error: Invalid date format for STARTS or EXPIRES."; \
		exit 1; \
	fi; \
	PAYLOAD=$$(jq -n \
	  --arg email "$(EMAIL)" \
	  --arg startsAt "$$NORM_STARTS" \
	  --arg expiresAt "$$NORM_EXPIRES" \
	  --arg notes "$(NOTES)" \
	  --argjson maxDownloads "$(if $(MAX),$(MAX),1)" \
	  '{email: $$email, startsAt: $$startsAt, expiresAt: $$expiresAt, notes: $$notes, maxDownloads: $$maxDownloads}'); \
	ADMIN_KEY="$${ADMIN_API_KEY:-}"; \
	if [ -z "$$ADMIN_KEY" ]; then \
		if exec 3</dev/tty 2>/dev/null; then \
			printf "Admin key (input hidden): " > /dev/tty; \
			read -s -u 3 ADMIN_KEY; \
			exec 3<&-; \
			printf "\n" > /dev/tty; \
		else \
			read -r ADMIN_KEY; \
		fi; \
	fi; \
	ADMIN_KEY=$$(printf '%s' "$$ADMIN_KEY" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$ADMIN_KEY" ]; then \
		echo "Error: no admin key provided."; \
		exit 1; \
	fi; \
	curl -s -X POST $(API_STAGING_URL)/payments/experiences/$(EXP_ID)/coupons \
	  -H "Authorization: Bearer $$ADMIN_KEY" \
	  -H "Content-Type: application/json" \
	  -d "$$PAYLOAD"

.PHONY: api-create-coupon-production
api-create-coupon-production: ## Create a group trip coupon on production. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. Usage: make api-create-coupon-production EXP_ID="<id>" EMAIL="mail" STARTS="date" EXPIRES="date" NOTES="text" [MAX=1]
	@if [ -z "$(EXP_ID)" ] || [ -z "$(EMAIL)" ] || [ -z "$(STARTS)" ] || [ -z "$(EXPIRES)" ] || [ -z "$(NOTES)" ]; then \
		echo "Error: EXP_ID, EMAIL, STARTS, EXPIRES and NOTES parameters are required."; \
		echo "Example: make api-create-coupon-production EXP_ID=\"<uuid>\" EMAIL=\"user@mail.com\" STARTS=\"2026-10-09T00:00:00-03:00\" EXPIRES=\"2026-12-31T23:59:59-03:00\" NOTES=\"Viaje Grupal\" MAX=3"; \
		exit 1; \
	fi; \
	NORM_STARTS=$$(date -u -d "$(STARTS)" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || bun -e 'const d = new Date(process.argv[1]); if (isNaN(d)) process.exit(1); console.log(d.toISOString())' "$(STARTS)"); \
	NORM_EXPIRES=$$(date -u -d "$(EXPIRES)" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || bun -e 'const d = new Date(process.argv[1]); if (isNaN(d)) process.exit(1); console.log(d.toISOString())' "$(EXPIRES)"); \
	if [ -z "$$NORM_STARTS" ] || [ -z "$$NORM_EXPIRES" ]; then \
		echo "Error: Invalid date format for STARTS or EXPIRES."; \
		exit 1; \
	fi; \
	PAYLOAD=$$(jq -n \
	  --arg email "$(EMAIL)" \
	  --arg startsAt "$$NORM_STARTS" \
	  --arg expiresAt "$$NORM_EXPIRES" \
	  --arg notes "$(NOTES)" \
	  --argjson maxDownloads "$(if $(MAX),$(MAX),1)" \
	  '{email: $$email, startsAt: $$startsAt, expiresAt: $$expiresAt, notes: $$notes, maxDownloads: $$maxDownloads}'); \
	ADMIN_KEY="$${ADMIN_API_KEY:-}"; \
	if [ -z "$$ADMIN_KEY" ]; then \
		if exec 3</dev/tty 2>/dev/null; then \
			printf "Admin key (input hidden): " > /dev/tty; \
			read -s -u 3 ADMIN_KEY; \
			exec 3<&-; \
			printf "\n" > /dev/tty; \
		else \
			read -r ADMIN_KEY; \
		fi; \
	fi; \
	ADMIN_KEY=$$(printf '%s' "$$ADMIN_KEY" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$ADMIN_KEY" ]; then \
		echo "Error: no admin key provided."; \
		exit 1; \
	fi; \
	curl -s -X POST $(API_PRODUCTION_URL)/payments/experiences/$(EXP_ID)/coupons \
	  -H "Authorization: Bearer $$ADMIN_KEY" \
	  -H "Content-Type: application/json" \
	  -d "$$PAYLOAD"

.PHONY: api-deploy-staging-set-origin
api-deploy-staging-set-origin: ## Set ALLOWED_ORIGIN on staging Worker (interactive)
	@read -r -p "Paste the ALLOWED_ORIGIN for staging (e.g. https://sonora-staging.eas.host): " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put ALLOWED_ORIGIN --config wrangler.staging.toml

.PHONY: api-secret-list-staging
api-secret-list-staging: ## List secrets on staging Worker
	cd $(API_DIR) && bunx wrangler secret list --config wrangler.staging.toml

.PHONY: api-secret-list-production
api-secret-list-production: ## List secrets on production Worker
	cd $(API_DIR) && bunx wrangler secret list

.PHONY: api-secret-delete-staging
api-secret-delete-staging: ## Delete a secret from staging Worker (interactive)
	@read -r -p "Secret name to delete from staging: " NAME; \
	cd $(API_DIR) && bunx wrangler secret delete "$$NAME" --config wrangler.staging.toml

.PHONY: api-secret-delete-production
api-secret-delete-production: ## Delete a secret from production Worker (interactive)
	@read -r -p "Secret name to delete from production: " NAME; \
	cd $(API_DIR) && bunx wrangler secret delete "$$NAME"

.PHONY: api-deploy-staging-set-mp-webhook-secret
api-deploy-staging-set-mp-webhook-secret: ## Set MP_WEBHOOK_SECRET on staging Worker (interactive — paste the secret from MP dashboard)
	@read -r -p "Paste the MP_WEBHOOK_SECRET from MP dashboard: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put MP_WEBHOOK_SECRET --config wrangler.staging.toml

.PHONY: api-deploy-staging-set-mp-access-token
api-deploy-staging-set-mp-access-token: ## Set MP_ACCESS_TOKEN on staging Worker (interactive — paste the access token from MP dashboard)
	@read -r -p "Paste the MP_ACCESS_TOKEN from MP dashboard: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put MP_ACCESS_TOKEN --config wrangler.staging.toml

.PHONY: api-deploy-production-set-mp-webhook-secret
api-deploy-production-set-mp-webhook-secret: ## Set MP_WEBHOOK_SECRET on production Worker (interactive — paste the secret from MP dashboard)
	@read -r -p "Paste the MP_WEBHOOK_SECRET from MP dashboard: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put MP_WEBHOOK_SECRET

.PHONY: api-deploy-production-set-mp-access-token
api-deploy-production-set-mp-access-token: ## Set MP_ACCESS_TOKEN on production Worker (interactive — paste the access token from MP dashboard)
	@read -r -p "Paste the MP_ACCESS_TOKEN from MP dashboard: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put MP_ACCESS_TOKEN

.PHONY: api-deploy-staging-set-jwt-secret
api-deploy-staging-set-jwt-secret: ## Set JWT_SECRET on staging Worker (interactive)
	@read -r -p "Enter the JWT_SECRET: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put JWT_SECRET --config wrangler.staging.toml

.PHONY: api-deploy-production-set-jwt-secret
api-deploy-production-set-jwt-secret: ## Set JWT_SECRET on production Worker (interactive)
	@read -r -p "Enter the JWT_SECRET: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put JWT_SECRET

.PHONY: api-deploy-staging-set-client-api-key
api-deploy-staging-set-client-api-key: ## Set CLIENT_API_KEY on staging Worker (interactive)
	@read -r -p "Enter the CLIENT_API_KEY: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put CLIENT_API_KEY --config wrangler.staging.toml

.PHONY: api-deploy-production-set-client-api-key
api-deploy-production-set-client-api-key: ## Set CLIENT_API_KEY on production Worker (interactive)
	@read -r -p "Enter the CLIENT_API_KEY: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put CLIENT_API_KEY

.PHONY: api-deploy-production-set-origin
api-deploy-production-set-origin: ## Set ALLOWED_ORIGIN on production Worker (interactive)
	@read -r -p "Paste the ALLOWED_ORIGIN for production (e.g. https://sonora.eas.host): " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put ALLOWED_ORIGIN

.PHONY: api-deploy-staging-log-toggle
api-deploy-staging-log-toggle: ## Toggle API logging on staging interactively
	@read -r -p "Enable API logging on staging? (true/false): " ENABLED; \
	cd $(API_DIR) && printf '%s' "$$ENABLED" | bunx wrangler secret put ENABLE_API_LOGGING --config wrangler.staging.toml

.PHONY: api-deploy-production-log-toggle
api-deploy-production-log-toggle: ## Toggle API logging on production interactively
	@read -r -p "Enable API logging on production? (true/false): " ENABLED; \
	cd $(API_DIR) && printf '%s' "$$ENABLED" | bunx wrangler secret put ENABLE_API_LOGGING

