# ── One-time Data Migrations ─────────────────────
#
# Default: dry-run (safe). Pass LIVE=1 for live execution.
#
# Usage:
#   make db-migrate-local                                             # list available
#   make db-migrate-local MIGRATION=device-id                         # dry-run (default)
#   make db-migrate-local MIGRATION=device-id LIVE=1                  # live
#
# Targets: local | staging | production
    
MIGRATION ?=
LIVE ?=
ARGS ?= $(if $(LIVE),,--dry-run)

.PHONY: db-migrate-local
db-migrate-local: ## Run/select a one-time data migration (local DB)
	@cd $(API_DIR) && if [ -z "$(MIGRATION)" ]; then \
		DATABASE_URL='$(DATABASE_URL_LOCAL_CLEAN)' bun run scripts/migrations/_run-migration.ts; \
	else \
		DATABASE_URL='$(DATABASE_URL_LOCAL_CLEAN)' bun run scripts/migrations/_run-migration.ts $(MIGRATION) $(ARGS); \
	fi

.PHONY: db-migrate-staging
db-migrate-staging: ## Run/select a one-time data migration (staging Neon DB)
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_STAGING; . ../../$(LOAD_ENV) ; \
	if [ -z "$(MIGRATION)" ]; then \
		bun run scripts/migrations/_run-migration.ts; \
	else \
		bun run scripts/migrations/_run-migration.ts $(MIGRATION) $(ARGS); \
	fi

.PHONY: db-migrate-production
db-migrate-production: ## Run/select a one-time data migration (production Neon DB)
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_PRODUCTION; . ../../$(LOAD_ENV) ; \
	if [ -z "$(MIGRATION)" ]; then \
		bun run scripts/migrations/_run-migration.ts; \
	else \
		bun run scripts/migrations/_run-migration.ts $(MIGRATION) $(ARGS); \
	fi

# ── Backend API ───────────────────────────────

API_DIR = apps/api

.PHONY: api-install
api-install: ## Install backend API dependencies (Hono, Wrangler, Vitest) — uses --frozen-lockfile for reproducibility
	cd $(API_DIR) && bun install --frozen-lockfile

.PHONY: api-dev
api-dev: ## Run Hono API locally with wrangler dev (local simulation)
	cd $(API_DIR) && bun run dev

.PHONY: api-dev-remote-staging
api-dev-remote-staging: ## Run Hono API locally connected to remote staging R2/resources
	cd $(API_DIR) && bunx wrangler dev --remote --config wrangler.staging.toml

.PHONY: api-dev-staging
api-dev-staging: ## Run Hono API locally with wrangler dev connected to staging Neon DB
	cd $(API_DIR) && bunx wrangler dev --config wrangler.staging.toml --env-file .env.staging


# Per-device map renderer overrides. Recipes that carry the values are silent
# (@), so the hashes do not end up in a terminal log; pass them from a file or the
# environment if they also have to stay out of shell history. The lists are Cloudflare secrets: `wrangler
# secret put` replaces the whole value and Cloudflare never returns it, so these
# targets take the COMPLETE list every time — there is no way to append to a secret.
# Pass an empty value to clear a list. Device ids are the SHA-256 hashes the app
# sends, not raw device identifiers.
.PHONY: map-devices-staging map-devices-production
map-devices-staging: ## Set the map renderer device secrets for staging (ALLOW=h1,h2 BLOCK=h3)
	@if [ -z "$(ALLOW)$(BLOCK)" ]; then \
		echo "usage: make map-devices-staging ALLOW=hash1,hash2 BLOCK=hash3"; \
		echo "       pass an empty value to clear a list; the full list is required every time"; \
		exit 1; \
	fi
	@cd $(API_DIR) && printf '%s' '$(ALLOW)' | bunx wrangler secret put MAP_RENDERER_DEVICE_IDS --config wrangler.staging.toml
	@cd $(API_DIR) && printf '%s' '$(BLOCK)' | bunx wrangler secret put MAP_RENDERER_DEVICE_IDS_BLOCKED --config wrangler.staging.toml

map-devices-production: ## Set the map renderer device secrets for production (ALLOW=h1,h2 BLOCK=h3)
	@if [ -z "$(ALLOW)$(BLOCK)" ]; then \
		echo "usage: make map-devices-production ALLOW=hash1,hash2 BLOCK=hash3"; \
		echo "       pass an empty value to clear a list; the full list is required every time"; \
		exit 1; \
	fi
	@cd $(API_DIR) && printf '%s' '$(ALLOW)' | bunx wrangler secret put MAP_RENDERER_DEVICE_IDS --config wrangler.toml
	@cd $(API_DIR) && printf '%s' '$(BLOCK)' | bunx wrangler secret put MAP_RENDERER_DEVICE_IDS_BLOCKED --config wrangler.toml


.PHONY: api-test
api-test: ## Run backend API tests (Vitest)
	cd $(API_DIR) && bun run test

.PHONY: api-test-mp
api-test-mp: ## Run the integrated Mercado Pago payment status polling test (local API and DB)
	cd $(API_DIR) && DATABASE_URL="$(DATABASE_URL_LOCAL_CLEAN)" bun src/scripts/test-mp-polling.ts

.PHONY: api-test-mp-staging
api-test-mp-staging: ## Run the integrated Mercado Pago payment status polling test against staging Neon DB
	@DATABASE_URL="$$(grep DATABASE_URL $(API_DIR)/.env.staging | cut -d'=' -f2- | tr -d '"' | tr -d "'")" \
	cd $(API_DIR) && DATABASE_URL="$$DATABASE_URL" bun src/scripts/test-mp-polling.ts

.PHONY: api-typecheck
api-typecheck: ## Run TypeScript type check for the API via Turborepo
	bun turbo run typecheck --filter=@sonora/api

.PHONY: api-deploy
api-deploy: api-deploy-production ## Deploy Hono API to Cloudflare Workers (default = production, alias for api-deploy-production)

.PHONY: api-validate-wrangler-vars
api-validate-wrangler-vars: ## Fail if any secret name appears in wrangler.toml [vars]
	@for file in $(API_DIR)/wrangler.toml $(API_DIR)/wrangler.staging.toml; do \
		SECRETS="DATABASE_URL ADMIN_API_KEY MP_ACCESS_TOKEN MP_WEBHOOK_SECRET JWT_SECRET CLIENT_API_KEY ALLOWED_ORIGIN HMAC_SECRET MAP_RENDERER_DEVICE_IDS MAP_RENDERER_DEVICE_IDS_BLOCKED"; \
		IN_VARS=0; \
		while IFS= read -r line; do \
			case "$$line" in \
				\[vars\]*) IN_VARS=1 ;; \
				\[*\]*)   IN_VARS=0 ;; \
			esac; \
			if [ $$IN_VARS -eq 1 ]; then \
				COMPACT=$$(printf '%s' "$$line" | tr -d '[:space:]"' | tr -d "'"); \
				for secret in $$SECRETS; do \
					case "$$COMPACT" in \
						$$secret=*) \
							echo ""; \
							echo "✘ SECURITY BLOCKED: $$secret found in [vars] of $$file"; \
							echo "  Secrets must be set via 'wrangler secret put', not in wrangler.toml"; \
							echo ""; \
							exit 1 ;; \
					esac; \
				done; \
			fi; \
		done < "$$file"; \
	done
	@echo "✓ wrangler.toml [vars] — no secrets detected"

.PHONY: api-login
api-login: ## Authenticate wrangler with Cloudflare (opens browser)
	cd $(API_DIR) && bunx wrangler login

.PHONY: api-deploy-production
api-deploy-production: api-validate-wrangler-vars ## Deploy production Worker to Cloudflare (name: sonora-api, config: wrangler.toml) — deploy BEFORE an app build that reads map.regions
	cd $(API_DIR) && bunx wrangler deploy
	@echo ""
	@echo "=== Secrets (set individually) ==="
	@echo "  make api-deploy-production-set-db-url"
	@echo "  make api-deploy-production-set-admin-api-key"
	@echo "  make api-deploy-production-set-mp-access-token"
	@echo "  make api-deploy-production-set-mp-webhook-secret"
	@echo "  make api-deploy-production-set-jwt-secret"
	@echo "  make api-deploy-production-set-client-api-key"
	@echo ""

.PHONY: api-deploy-staging
api-deploy-staging: api-validate-wrangler-vars ## Deploy staging Worker to Cloudflare (name: sonora-api-staging, config: wrangler.staging.toml) — deploy BEFORE an app build that reads map.regions
	cd $(API_DIR) && bunx wrangler deploy --config wrangler.staging.toml
	@echo ""
	@echo "=== Secrets (set individually) ==="
	@echo "  make api-deploy-staging-set-db-url"
	@echo "  make api-deploy-staging-set-admin-api-key"
	@echo "  make api-deploy-staging-set-mp-access-token"
	@echo "  make api-deploy-staging-set-mp-webhook-secret"
	@echo "  make api-deploy-staging-set-jwt-secret"
	@echo "  make api-deploy-staging-set-client-api-key"
	@echo ""


.PHONY: api-r2-buckets-staging
api-r2-buckets-staging: ## Create R2 audio buckets for staging environment
	cd $(API_DIR) && bunx wrangler r2 bucket create sonora-staging-private-audio --config wrangler.staging.toml
	cd $(API_DIR) && bunx wrangler r2 bucket create sonora-staging-public-audio --config wrangler.staging.toml
	cd $(API_DIR) && bunx wrangler r2 bucket dev-url enable sonora-staging-public-audio --config wrangler.staging.toml


.PHONY: api-r2-buckets-production
api-r2-buckets-production: ## Create R2 audio buckets for production environment
	cd $(API_DIR) && bunx wrangler r2 bucket create sonora-production-private-audio
	cd $(API_DIR) && bunx wrangler r2 bucket create sonora-production-public-audio
	cd $(API_DIR) && bunx wrangler r2 bucket dev-url enable sonora-production-public-audio


# ── KV Namespaces ────────────────────────────────

KV_CONFIG_STAGING = wrangler.staging.toml
KV_CONFIG_PRODUCTION = wrangler.toml

.PHONY: api-kv-staging
api-kv-staging: ## Create RATE_LIMIT_STORE KV namespace for staging
	@cd $(API_DIR) && \
		ID=$$(bunx wrangler kv namespace create "RATE_LIMIT_STORE" --config wrangler.staging.toml 2>&1 | grep -oP 'id = "\K[^"]+') && \
		echo "$$ID" || \
		bunx wrangler kv namespace list --config wrangler.staging.toml 2>/dev/null | \
		bun -e "const j=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); const n=j.find(x=>x.title==='RATE_LIMIT_STORE'); if(n) console.log(n.id);"
	@echo "→ Paste that ID in apps/api/wrangler.staging.toml under [[kv_namespaces]]"

.PHONY: api-kv-production
api-kv-production: ## Create RATE_LIMIT_STORE KV namespace for production
	@cd $(API_DIR) && \
		ID=$$(bunx wrangler kv namespace create "RATE_LIMIT_STORE" 2>&1 | grep -oP 'id = "\K[^"]+') && \
		echo "$$ID" || \
		bunx wrangler kv namespace list 2>/dev/null | \
		bun -e "const j=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); const n=j.find(x=>x.title==='RATE_LIMIT_STORE'); if(n) console.log(n.id);"
	@echo "→ Paste that ID in apps/api/wrangler.toml under [[kv_namespaces]]"

.PHONY: api-kv-list-staging
api-kv-list-staging: ## List staging KV namespaces
	cd $(API_DIR) && bunx wrangler kv namespace list --config wrangler.staging.toml

.PHONY: api-kv-list-production
api-kv-list-production: ## List production KV namespaces
	cd $(API_DIR) && bunx wrangler kv namespace list

.PHONY: api-upload-audio-staging
api-upload-audio-staging: ## Upload an audio file to staging R2. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. Usage: make api-upload-audio-staging FILE="path/to/file.mp3" KEY="experiences/name.mp3"
	@if [ -z "$(FILE)" ] || [ -z "$(KEY)" ]; then \
		echo "Error: FILE and KEY parameters are required. Example: make api-upload-audio-staging FILE=\"/path/to/audio.mp3\" KEY=\"experiences/audio.mp3\""; \
		exit 1; \
	fi; \
	KEY="$${ADMIN_API_KEY:-}"; \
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
	curl -sS -X POST $(API_STAGING_URL)/audio/upload \
	  -H "Authorization: Bearer $$KEY" \
	  -F "key=$(KEY)" \
	  -F "file=@$(FILE)"

.PHONY: api-upload-audio-production
api-upload-audio-production: ## Upload an audio file to production R2. Prompts for the key (hidden); set ADMIN_API_KEY to skip the prompt in CI. Usage: make api-upload-audio-production FILE="path/to/file.mp3" KEY="experiences/name.mp3"
	@if [ -z "$(FILE)" ] || [ -z "$(KEY)" ]; then \
		echo "Error: FILE and KEY parameters are required. Example: make api-upload-audio-production FILE=\"/path/to/audio.mp3\" KEY=\"experiences/audio.mp3\""; \
		exit 1; \
	fi; \
	KEY="$${ADMIN_API_KEY:-}"; \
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
	curl -sS -X POST $(API_PRODUCTION_URL)/audio/upload \
	  -H "Authorization: Bearer $$KEY" \
	  -F "key=$(KEY)" \
	  -F "file=@$(FILE)"

.PHONY: api-upload-public-audio-staging
api-upload-public-audio-staging: ## Upload audio to staging public bucket. Usage: make api-upload-public-audio-staging FILE="path/to/file.mp3" KEY="experiences/name.mp3"
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-staging-public-audio/$(KEY) --file=$(FILE) --config wrangler.staging.toml --remote
	@echo "Uploaded to staging public bucket: sonora-staging-public-audio/$(KEY)"

.PHONY: api-upload-public-audio-production
api-upload-public-audio-production: ## Upload audio to production public bucket. Usage: make api-upload-public-audio-production FILE="path/to/file.mp3" KEY="experiences/name.mp3"
	@cd $(API_DIR) && bunx wrangler r2 object put sonora-production-public-audio/$(KEY) --file=$(FILE) --remote
	@echo "Uploaded to production public bucket: sonora-production-public-audio/$(KEY)"

# ── Backend API — Test deployed Workers ─────────────

.PHONY: api-test-staging
api-test-staging: ## Test staging Worker health (GET /health)
	curl -s -o /dev/null -w "HTTP %{http_code} — %{time_total}s\n" '$(API_STAGING_URL)/health'

.PHONY: api-test-staging-verbose
api-test-staging-verbose: ## Test staging Worker with full response (GET /health)
	curl -i '$(API_STAGING_URL)/health'

.PHONY: api-test-production
api-test-production: ## Test production Worker health (GET /health)
	curl -s -o /dev/null -w "HTTP %{http_code} — %{time_total}s\n" '$(API_PRODUCTION_URL)/health'

.PHONY: api-logs-staging
api-logs-staging: ## Tail staging Worker logs, one line per request (Ctrl+C to stop)
	cd $(API_DIR) && bunx wrangler tail --format pretty --config wrangler.staging.toml

.PHONY: api-logs-production
api-logs-production: ## Tail production Worker logs, one line per request (Ctrl+C to stop)
	cd $(API_DIR) && bunx wrangler tail --format pretty

.PHONY: api-secrets-staging
api-secrets-staging: ## List staging Worker secrets (names only)
	cd $(API_DIR) && bunx wrangler secret list --config wrangler.staging.toml

.PHONY: api-secrets-production
api-secrets-production: ## List production Worker secrets (names only)
	cd $(API_DIR) && bunx wrangler secret list

.PHONY: api-test-staging-db
api-test-staging-db: ## Test staging DB connection (GET /health/db)
	curl -s '$(API_STAGING_URL)/health/db' | jq .

.PHONY: api-test-production-db
api-test-production-db: ## Test production DB connection (GET /health/db)
	curl -s '$(API_PRODUCTION_URL)/health/db' | jq .

# ── Backend API — Database ──────────────────────

.PHONY: api-db-up
api-db-up: ## Start Postgres (Podman)
	podman compose -f $(API_DIR)/docker-compose.yml up -d
	@until podman compose -f $(API_DIR)/docker-compose.yml exec -T postgres pg_isready -U sonora -d sonora >/dev/null 2>&1; do \
		sleep 0.5; \
	done

.PHONY: api-db-down
api-db-down: ## Stop Postgres (Podman)
	podman compose -f $(API_DIR)/docker-compose.yml down

.PHONY: api-db-generate
api-db-generate: ## Generate Drizzle migration from schema changes
	cd $(API_DIR) && bun run db:generate

.PHONY: api-db-migrate
api-db-migrate: api-db-up ## Apply pending Drizzle migrations
	cd $(API_DIR) && bun run db:migrate

.PHONY: api-db-seed
api-db-seed: api-db-migrate ## Seed default trips data in local Postgres
	cd $(API_DIR) && bun run db:seed

# ── Neon cloud DB ─────────────────────────────────────────────────────────────
# Cloud credentials never become Make variables: recipes read apps/api/.env through
# scripts/load-env.sh, so no secret reaches a recipe line, `make -n` output or a `make -p` dump.
# An ambient variable always wins, which is how CI injects its secrets.

LOAD_ENV = scripts/load-env.sh

# The loader contract is the only thing keeping credentials out of Make's output, and two of its
# failure modes are shell-specific (dash drops arguments to a sourced file), so the suites run in
# CI from a real POSIX shell instead of only on a developer's machine.
.PHONY: test-scripts
test-scripts: ## Run the shell suites that pin the env loader contract
	@sh scripts/__tests__/load-env.test.sh
	@sh scripts/__tests__/no-secrets-in-make-output.test.sh
	@bun test scripts/__tests__/test-changed.test.ts

# Recipe prefixes for the mobile tokens: each one sources the helper into the recipe's own shell,
# so the value reaches the CLI through the environment and never through a Make variable. The `?`
# keys are optional on purpose: a missing token leaves the variable unset and the CLI's own
# authentication error stays the failure mode, exactly as when the token was merely exported, and
# an ambient value (CI) always wins over the file.
LOAD_EXPO = set -- apps/mobile/.env '?EXPO_TOKEN'; . $(LOAD_ENV) ;
LOAD_FIREBASE = set -- apps/mobile/.env '?FIREBASE_TOKEN'; . $(LOAD_ENV) ;
LOAD_SOCKET = set -- apps/mobile/.env '?SOCKET_SECURITY_API_KEY' '?SOCKET_CLI_ORG_SLUG'; . $(LOAD_ENV) ;

# Not a secret: the documented local development database.
DATABASE_URL_LOCAL_CLEAN := postgres://sonora:sonora@localhost:5432/sonora

.PHONY: api-db-migrate-staging
api-db-migrate-staging: ## Apply Drizzle migrations to staging Neon DB
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_STAGING; . ../../$(LOAD_ENV) && exec bun run db:migrate

.PHONY: api-db-migrate-production
api-db-migrate-production: ## Apply Drizzle migrations to production Neon DB
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_PRODUCTION; . ../../$(LOAD_ENV) && exec bun run db:migrate

.PHONY: api-db-migrate-ci
api-db-migrate-ci: ## Apply Drizzle migrations using DATABASE_URL from env (for CI)
	cd $(API_DIR) && DATABASE_URL="$${DATABASE_URL}" bun run db:migrate

.PHONY: api-db-seed-ci
# The base entry fails closed on SEED_ENV: an empty value is refused, an absent one is allowed
# for local dev. Both must therefore be exported as empty strings, never left unset — `export X`
# alone drops the variable instead of emptying it.
api-db-seed-ci: ## Seed DB using DATABASE_URL from env (for CI); forwards SEED_ENV guard
	@cd $(API_DIR) || exit 1; DATABASE_URL="$${DATABASE_URL-}"; SEED_ENV="$${SEED_ENV-}"; \
	export DATABASE_URL SEED_ENV; exec bun src/db/seed.ts

.PHONY: api-db-seed-ci-staging
# CI only: the staging worker's secret arrives in the environment. It deliberately does NOT fall
# back to a developer's local file, so a runner with a stale file can never seed the real staging
# database by accident. Use `api-db-seed-staging` from a laptop instead.
api-db-seed-ci-staging: ## Seed staging DB using DATABASE_URL from env (for CI); SEED_ENV must be staging
	@cd $(API_DIR) || exit 1; \
	if [ -z "$${DATABASE_URL-}" ]; then \
		echo "api-db-seed-ci-staging reads DATABASE_URL from the environment only, on purpose: a runner with a stale local file must never seed staging by accident." >&2; \
		echo "From a laptop, use: make api-db-seed-staging" >&2; \
		exit 1; \
	fi; \
	DATABASE_URL="$${DATABASE_URL-}"; SEED_ENV="$${SEED_ENV-}"; \
	export DATABASE_URL SEED_ENV; exec bun src/db/seed-staging.ts

.PHONY: api-db-seed-staging
api-db-seed-staging: ## Seed staging Neon DB with staging-only data
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_STAGING; . ../../$(LOAD_ENV) && \
	SEED_ENV=staging exec bun src/db/seed-staging.ts

.PHONY: api-db-seed-production
api-db-seed-production: ## Seed production Neon DB with base data
	@cd $(API_DIR) || exit 1; set -- .env DATABASE_URL=DATABASE_URL_PRODUCTION; . ../../$(LOAD_ENV) && \
	SEED_ENV=production exec bun src/db/seed.ts

.PHONY: api-deploy-staging-full
api-deploy-staging-full: api-deploy-staging api-db-seed-staging ## Deploy staging Worker + seed Neon DB
	@echo "✓ Staging deploy + seed complete"

.PHONY: api-deploy-production-full
api-deploy-production-full: api-deploy-production api-db-seed-production ## Deploy production Worker + seed Neon DB
	@echo "✓ Production deploy + seed complete"

# ── Wrangler secrets — interactive (paste the value, never from .env) ──

.PHONY: api-deploy-staging-set-db-url
api-deploy-staging-set-db-url: ## Set DATABASE_URL on staging Worker (interactive)
	@read -r -p "Paste the DATABASE_URL for staging: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put DATABASE_URL --config wrangler.staging.toml

.PHONY: api-deploy-production-set-db-url
api-deploy-production-set-db-url: ## Set DATABASE_URL on production Worker (interactive)
	@read -r -p "Paste the DATABASE_URL for production: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put DATABASE_URL

.PHONY: api-deploy-staging-set-admin-api-key
api-deploy-staging-set-admin-api-key: ## Set ADMIN_API_KEY on staging Worker (interactive, input hidden)
	@if exec 3</dev/tty 2>/dev/null; then \
		printf "ADMIN_API_KEY for staging (input hidden): " > /dev/tty; \
		read -s -u 3 SECRET; \
		exec 3<&-; \
		printf "\n" > /dev/tty; \
	else \
		read -r SECRET; \
	fi; \
	SECRET=$$(printf '%s' "$$SECRET" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$SECRET" ]; then echo "Error: no ADMIN_API_KEY provided."; exit 1; fi; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put ADMIN_API_KEY --config wrangler.staging.toml

.PHONY: api-deploy-production-set-admin-api-key
api-deploy-production-set-admin-api-key: ## Set ADMIN_API_KEY on production Worker (interactive, input hidden)
	@if exec 3</dev/tty 2>/dev/null; then \
		printf "ADMIN_API_KEY for production (input hidden): " > /dev/tty; \
		read -s -u 3 SECRET; \
		exec 3<&-; \
		printf "\n" > /dev/tty; \
	else \
		read -r SECRET; \
	fi; \
	SECRET=$$(printf '%s' "$$SECRET" | tr -d '\r\n\033' | sed 's/\[200~//g; s/\[201~//g; s/^ *//; s/ *$$//; s/^"//; s/"$$//; s/^'\''//; s/'\''$$//'); \
	if [ -z "$$SECRET" ]; then echo "Error: no ADMIN_API_KEY provided."; exit 1; fi; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put ADMIN_API_KEY

.PHONY: api-deploy-staging-set-hmac-secret
api-deploy-staging-set-hmac-secret: ## Set HMAC_SECRET on staging Worker (interactive)
	@read -r -p "Paste the HMAC_SECRET for staging: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put HMAC_SECRET --config wrangler.staging.toml

.PHONY: api-deploy-production-set-hmac-secret
api-deploy-production-set-hmac-secret: ## Set HMAC_SECRET on production Worker (interactive)
	@read -r -p "Paste the HMAC_SECRET for production: " SECRET; \
	cd $(API_DIR) && printf '%s' "$$SECRET" | bunx wrangler secret put HMAC_SECRET

.PHONY: api-db-backup
api-db-backup: ## Dump database, encrypt with GPG, upload to Cloudflare R2, and prune old backups (>90 days)
	@set -- $(API_DIR)/.env '?DATABASE_URL' '?BACKUP_ENCRYPTION_KEY' '?CLOUDFLARE_API_TOKEN' '?CLOUDFLARE_ACCOUNT_ID'; . $(LOAD_ENV) ; \
	DB_URL="$(DB_URL)"; \
	if [ -z "$$DB_URL" ]; then \
	  DB_URL="$$DATABASE_URL"; \
	fi; \
	if [ -z "$$DB_URL" ]; then \
	  read -r -p "Enter DATABASE_URL: " DB_URL; \
	fi; \
	if [ -z "$$DB_URL" ]; then echo "Error: DATABASE_URL is required"; exit 1; fi; \
	KEY="$$BACKUP_ENCRYPTION_KEY"; \
	if [ -z "$$KEY" ]; then \
	  read -r -sp "Enter BACKUP_ENCRYPTION_KEY (GPG passphrase): " KEY; echo ""; \
	fi; \
	if [ -z "$$KEY" ]; then echo "Error: BACKUP_ENCRYPTION_KEY is required"; exit 1; fi; \
	DATE_TAG=$$(date +%Y-%m-%d); \
	BACKUP_FILE="sonora-db-$$DATE_TAG.sql.gz.gpg"; \
	TEMP_DIR=$$(mktemp -d); \
	TEMP_FILE="$$TEMP_DIR/$$BACKUP_FILE"; \
	echo "Dumping database..."; \
	export PATH="/usr/lib/postgresql/18/bin:$$PATH"; \
	pg_dump --clean --if-exists --inserts --no-owner --no-acl "$$DB_URL" \
	  | gzip \
	  | gpg --symmetric --cipher-algo AES256 --batch --passphrase "$$KEY" \
	  > "$$TEMP_FILE"; \
	FILE_SIZE=$$(stat -c%s "$$TEMP_FILE" 2>/dev/null || stat -f%z "$$TEMP_FILE" 2>/dev/null || echo 0); \
	if [ "$$FILE_SIZE" -lt 100 ]; then \
	  echo "Error: Database backup file is empty or invalid ($$FILE_SIZE bytes). Aborting."; \
	  rm -rf "$$TEMP_DIR"; \
	  exit 1; \
	fi; \
	echo "Uploading to R2 ($$FILE_SIZE bytes)..." && \
	bun --cwd apps/api wrangler r2 object put "sonora-db-backups/db/$$BACKUP_FILE" --file "$$TEMP_FILE" --remote && \
	TOKEN="$$CLOUDFLARE_API_TOKEN"; \
	ACCOUNT="$$CLOUDFLARE_ACCOUNT_ID"; \
	if [ -n "$$TOKEN" ] && [ -n "$$ACCOUNT" ]; then \
	  echo "Cleaning up backups older than 90 days from R2..." && \
	  CUTOFF=$$(date -d "90 days ago" +%Y-%m-%d); \
	  curl -s -H "Authorization: Bearer $$TOKEN" \
	    "https://api.cloudflare.com/client/v4/accounts/$$ACCOUNT/r2/buckets/sonora-db-backups/objects?prefix=db/&delimiter=/" \
	    | jq -r '.. .key? // empty' \
	    | while read -r key; do \
	        DATE_PART=$$(echo "$$key" | grep -oP '\d{4}-\d{2}-\d{2}'); \
	        if [ -n "$$DATE_PART" ] && [ "$$DATE_PART" \< "$$CUTOFF" ]; then \
	          echo "Deleting old backup: $$key"; \
	          bun --cwd apps/api wrangler r2 object delete "sonora-db-backups/$$key" --remote; \
	        fi \
	      done; \
	else \
	  echo "Skipping pruning of old backups (CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID not set)"; \
	fi; \
	rm -rf "$$TEMP_DIR"; \
	echo "Backup process finished."

.PHONY: api-db-restore
api-db-restore: ## Download and restore database backup from R2. Usage: make api-db-restore DATE="2026-07-13" [DB_URL="postgresql://..."]
	@set -- $(API_DIR)/.env '?DATABASE_URL' '?BACKUP_ENCRYPTION_KEY'; . $(LOAD_ENV) ; \
	KEY="$$BACKUP_ENCRYPTION_KEY"; \
	if [ -z "$$KEY" ]; then \
	  read -r -sp "Enter BACKUP_ENCRYPTION_KEY (GPG passphrase): " KEY; echo ""; \
	fi; \
	if [ -z "$$KEY" ]; then echo "Error: BACKUP_ENCRYPTION_KEY is required"; exit 1; fi; \
	TARGET_DATE="$(DATE)"; \
	if [ -z "$$TARGET_DATE" ]; then \
	  TARGET_DATE=$$(date +%Y-%m-%d); \
	  echo "No DATE specified. Using today's date ($$TARGET_DATE). Usage: make api-db-restore DATE=YYYY-MM-DD"; \
	fi; \
	TARGET_DB_URL="$(DB_URL)"; \
	if [ -z "$$TARGET_DB_URL" ]; then \
	  TARGET_DB_URL="$$DATABASE_URL"; \
	fi; \
	if [ -z "$$TARGET_DB_URL" ]; then \
	  read -r -p "Enter DATABASE_URL to restore into: " TARGET_DB_URL; \
	fi; \
	if [ -z "$$TARGET_DB_URL" ]; then \
	  echo "Error: DATABASE_URL is required"; exit 1; \
	fi; \
	BACKUP_FILE="sonora-db-$$TARGET_DATE.sql.gz.gpg"; \
	TEMP_DIR=$$(mktemp -d); \
	TEMP_FILE="$$TEMP_DIR/$$BACKUP_FILE"; \
	echo "Downloading backup $$BACKUP_FILE from R2..."; \
	bun --cwd apps/api wrangler r2 object get "sonora-db-backups/db/$$BACKUP_FILE" --file "$$TEMP_FILE" --remote || { rm -rf "$$TEMP_DIR"; exit 1; }; \
	echo "Decrypting and restoring to database..."; \
	PSQL_CMD="psql"; \
	if command -v psql >/dev/null 2>&1; then \
	  PSQL_CMD="psql"; \
	elif command -v podman >/dev/null 2>&1; then \
	  PSQL_CMD="podman run -i --rm --network host postgres:18-alpine psql"; \
	elif command -v docker >/dev/null 2>&1; then \
	  PSQL_CMD="docker run -i --rm --network host postgres:18-alpine psql"; \
	else \
	  echo "Error: psql, podman, or docker is required to restore"; rm -rf "$$TEMP_DIR"; exit 1; \
	fi; \
	( \
	  echo "DROP SCHEMA IF EXISTS sonora CASCADE;"; \
	  echo "DROP SCHEMA IF EXISTS sonora_db_migrations CASCADE;"; \
	  gpg --decrypt --batch --passphrase "$$KEY" "$$TEMP_FILE" | gunzip \
	) | $$PSQL_CMD "$$TARGET_DB_URL" || { rm -rf "$$TEMP_DIR"; exit 1; }; \
	rm -rf "$$TEMP_DIR"; \
	echo "Restore completed successfully."

.PHONY: api-db-studio
api-db-studio: ## Launch Drizzle Studio (GUI for local DB)
	cd $(API_DIR) && bun run db:studio

# ── psql shell targets (amigables) ──
# Uses .psqlrc-sonora for \x auto, null display, cleaner prompt, etc.

PSQLRC_SONORA := $(CURDIR)/$(API_DIR)/.psqlrc-sonora

.PHONY: api-db-shell
api-db-shell: ## Open psql shell to local Postgres (amigable)
	podman cp $(PSQLRC_SONORA) sonora-postgres:/tmp/.psqlrc-sonora && \
		podman compose -f $(API_DIR)/docker-compose.yml exec \
			-e PSQLRC=/tmp/.psqlrc-sonora \
			postgres psql -U sonora -d sonora

.PHONY: api-db-shell-staging
api-db-shell-staging: ## Open psql shell to Neon staging DB (amigable)
	@set -- $(API_DIR)/.env DATABASE_URL=DATABASE_URL_STAGING; . $(LOAD_ENV) ; \
	podman run -it --rm \
		-v $(PSQLRC_SONORA):/root/.psqlrc:Z \
		postgres:18-alpine psql "$$DATABASE_URL"

.PHONY: api-db-shell-production
api-db-shell-production: ## Open psql shell to Neon production DB (amigable)
	@set -- $(API_DIR)/.env DATABASE_URL=DATABASE_URL_PRODUCTION; . $(LOAD_ENV) ; \
	podman run -it --rm \
		-v $(PSQLRC_SONORA):/root/.psqlrc:Z \
		postgres:18-alpine psql "$$DATABASE_URL"

.PHONY: api-dev-local
api-dev-local: ## Run Hono API locally with Docker Postgres
	cd $(API_DIR) && bun run dev:local

.PHONY: api-dev-full
api-dev-full: api-db-seed api-dev-local ## Start Postgres, migrate, seed, and run Hono API locally

.PHONY: dev-all
dev-all: api-db-seed ## Start Postgres, migrate, seed, and run API + Mobile concurrently (port 3000)
	bunx concurrently --kill-others -n "api,mobile" -c "cyan,magenta" \
		"cd $(API_DIR) && bun run dev:local" \
		"cd apps/mobile && APP_VERSION_NAME=\"$(APP_VERSION_NAME)\" EXPO_PUBLIC_API_URL=\"http://localhost:3000\" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web"

.PHONY: dev-all-android
dev-all-android: api-db-seed ## Start Postgres, migrate, seed, and run API + Android emulator concurrently (port 3000 via 10.0.2.2)
	bunx concurrently --kill-others -n "api,mobile" -c "cyan,magenta" \
		"cd $(API_DIR) && bun run dev:local" \
		"cd apps/mobile && APP_VERSION_NAME=\"$(APP_VERSION_NAME)\" EXPO_PUBLIC_API_URL=\"http://10.0.2.2:3000\" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run android-dev"

.PHONY: dev-all-wrangler
dev-all-wrangler: ## Run API with Wrangler and Mobile concurrently (port 8787)
	bunx concurrently --kill-others -n "wrangler,mobile" -c "cyan,magenta" \
		"cd $(API_DIR) && bun run dev" \
		"cd apps/mobile && APP_VERSION_NAME=\"$(APP_VERSION_NAME)\" EXPO_PUBLIC_API_URL=\"http://localhost:8787\" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web"


