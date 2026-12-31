.PHONY: kill-metro
kill-metro: ## Kill any process running on Metro port 8081
	@echo "Killing process on port 8081..."
	@lsof -t -i:8081 | xargs kill -9 2>/dev/null || echo "Port 8081 is already free."

.PHONY: start
start: ## Launch Expo dev server
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web

.PHONY: start-wrangler
start-wrangler: ## Launch Expo dev server pointing to local wrangler (port 8787) for iOS/Web
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="http://localhost:8787" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web

.PHONY: start-wrangler-android
start-wrangler-android: ## Launch Expo dev server pointing to local wrangler (port 8787) for Android emulator
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="http://10.0.2.2:8787" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web

.PHONY: start-staging
start-staging: ## Launch Expo dev server pointing to remote staging API
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run start-web

.PHONY: start-headless
start-headless: ## Launch Expo dev server without interactive TTY
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" bun start-web

.PHONY: dev-web
dev-web: ## Launch Expo dev server for web
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" bun run web

.PHONY: web-worker-asset
web-worker-asset: ## Publish MapLibre's web worker, which the metro web build does not emit
	cd apps/mobile && bun scripts/copy-maplibre-worker.mjs
	@test -f apps/mobile/public/maplibre-gl-worker.js || { \
		echo "✘ the MapLibre worker asset is missing; the web map would fail to load"; \
		exit 1; \
	}

.PHONY: verify-web
verify-web: web-worker-asset ## Build web bundle and execute it to verify CJS interop (catches circular dependencies)
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" bun expo export --platform web
	@test -f apps/mobile/dist/maplibre-gl-worker.js || { \
		echo "✘ the MapLibre worker did not reach the export; the web map would fail to load"; \
		exit 1; \
	}
	node -e "require('fs').readdirSync('apps/mobile/dist/_expo/static/js/web').filter(f => f.endsWith('.js')).forEach(f => require('./apps/mobile/dist/_expo/static/js/web/' + f))"

.PHONY: verify-android
verify-android:
	rm -rf /tmp/sonora-android-bundle
	cd apps/mobile && APP_ENV=staging \
		APP_VERSION_NAME="$(if $(APP_VERSION_NAME),$(APP_VERSION_NAME),0.0.0-ci)" \
		bun expo export --platform android --output-dir /tmp/sonora-android-bundle
	@ls /tmp/sonora-android-bundle/_expo/static/js/android/*.hbc >/dev/null 2>&1 || { \
		echo "✘ the Android bundle was not produced"; \
		exit 1; \
	}

.PHONY: verify-ios
verify-ios:
	rm -rf /tmp/sonora-ios-bundle
	cd apps/mobile && APP_ENV=staging \
		APP_VERSION_NAME="$(if $(APP_VERSION_NAME),$(APP_VERSION_NAME),0.0.0-ci)" \
		bun expo export --platform ios --output-dir /tmp/sonora-ios-bundle
	@ls /tmp/sonora-ios-bundle/_expo/static/js/ios/*.hbc >/dev/null 2>&1 || { \
		echo "✘ the iOS bundle was not produced"; \
		exit 1; \
	}

.PHONY: dev-android-local
dev-android-local: ## Launch Expo dev server for Android pointing to local Node API (port 3000 via 10.0.2.2)
	cd apps/mobile && APP_ENV=development APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="http://10.0.2.2:3000" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run android-dev

.PHONY: dev-android
dev-android: ## Launch Expo dev server for Android (Expo Go)
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bun run android-dev

.PHONY: dev-android-staging
dev-android-staging: ## Launch Expo dev server for Android (Expo Go) pointing to staging API
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" EXPO_PUBLIC_BYPASS_GEOFENCE=true bun run android-dev

.PHONY: dev-android-native-production
dev-android-native-production: ## Launch Expo dev server for Android native build pointing to production API
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" EXPO_PUBLIC_BYPASS_GEOFENCE=true bunx expo start --dev-client --android -c

.PHONY: dev-android-native-staging
dev-android-native-staging: ## Launch Expo dev server for Android native build pointing to remote staging API
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" EXPO_PUBLIC_BYPASS_GEOFENCE=true bunx expo start --dev-client --android -c

.PHONY: dev-ios
dev-ios: ## Launch Expo dev server for iOS
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bun run ios

# ── Native ─────────────────────────────────────

.PHONY: rebuild-android-production
rebuild-android-production: ## Rebuild native Android project for production environment
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bunx expo run:android

.PHONY: rebuild-android-staging
rebuild-android-staging: ## Rebuild native Android project for staging environment
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" bunx expo run:android

.PHONY: rebuild-ios-device-staging
rebuild-ios-device-staging: ## Rebuild and run native iOS app on connected physical device (staging)
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" bunx expo run:ios --device

.PHONY: rebuild-ios-device-production
rebuild-ios-device-production: ## Rebuild and run native iOS app on connected physical device (production)
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bunx expo run:ios --device

.PHONY: rebuild-ios-staging
rebuild-ios-staging: ## Rebuild native iOS app for simulator (staging)
	cd apps/mobile && APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" bunx expo run:ios

.PHONY: rebuild-ios-production
rebuild-ios-production: ## Rebuild native iOS app for simulator (production)
	cd apps/mobile && APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bunx expo run:ios

.PHONY: rebuild-ios
rebuild-ios: rebuild-ios-staging ## Rebuild native iOS app (default: staging simulator)

.PHONY: prebuild
prebuild: ## Regenerate native project files without compiling
	bunx expo prebuild

.PHONY: doctor
doctor: ## Run React Doctor audit (full verbose scan)
	cd apps/mobile && CI=true bun run doctor --verbose --scope full -y --blocking warning

# shellcheck disable=SC1073,SC1050,SC1072
# If BASE is set (e.g. make doctor-diff BASE=main), compare against that ref
# so only regressions introduced by the current changes are reported.
DOCTOR_BASE_ARGS = $(if $(BASE),--base $(BASE),)

.PHONY: doctor-diff
doctor-diff: ## Run React Doctor audit on staged diff (regression check)
	cd apps/mobile && CI=true bun run doctor --verbose --scope changed $(DOCTOR_BASE_ARGS) --blocking warning

.PHONY: expo-doctor
expo-doctor: ## Run Expo Doctor to verify dependency compatibility
	cd apps/mobile && APP_VERSION_NAME="$(APP_VERSION_NAME)" bunx expo-doctor

# The policy floor is read from bunfig.toml, never defaulted: a silent fallback would keep a
# stale floor after a rename. Days round up, so the guard cannot accept an age below the
# configured floor, and a non-numeric answer is refused instead of skipping the comparison.
.PHONY: expo-upgrade
expo-upgrade: ## Check recommended versions and upgrade Expo SDK packages
	@ROOT=$$(pwd); \
	FLOOR=$$(bun -e "console.log(Bun.TOML.parse(await Bun.file('bunfig.toml').text())?.install?.minimumReleaseAge ?? '')" 2>/dev/null); \
	if ! printf '%s' "$$FLOOR" | grep -qE '^[0-9]+$$'; then \
		echo "✘ minimumReleaseAge is missing, or is not a whole number of seconds, in bunfig.toml."; \
		echo "  Restore it under [install] in bunfig.toml; AGENTS.md §10 forbids reducing it."; \
		exit 1; \
	fi; \
	FLOOR_DAYS=$$(( (FLOOR + 86399) / 86400 )); \
	read -r -p "Minimum release age in days (policy floor $$FLOOR_DAYS, default $$FLOOR_DAYS): " DAYS; \
	DAYS=$${DAYS:-$$FLOOR_DAYS}; \
	case "$$DAYS" in \
		''|*[!0-9]*) \
			echo "✘ $$DAYS is not a whole number of days."; \
			echo "  The release-age policy floor is $$FLOOR_DAYS day(s); enter at least that."; \
			exit 1; \
			;; \
	esac; \
	if [ "$$DAYS" -lt "$$FLOOR_DAYS" ]; then \
		echo "✘ $$DAYS day(s) is below the release-age policy floor of $$FLOOR_DAYS day(s)."; \
		echo "  That floor is minimumReleaseAge in bunfig.toml, and AGENTS.md §10 forbids reducing it."; \
		echo "  Re-run this target and accept at least $$FLOOR_DAYS day(s)."; \
		exit 1; \
	fi; \
	SECONDS=$$(( DAYS * 86400 )); \
	MOBILE="$$ROOT/apps/mobile"; \
	echo "Checking recommended versions..."; \
	OUTPUT=$$(cd "$$MOBILE" && APP_VERSION_NAME="$(APP_VERSION_NAME)" npx expo install --check 2>&1); \
	PACKAGES=$$(echo "$$OUTPUT" | sed -n 's/  \([^ ]*\)@[^ ]* - expected version: ~\?\([^ ]*\)/\1@\2/p'); \
	if [ -n "$$PACKAGES" ]; then \
		echo "Upgrading: $$PACKAGES"; \
		cd "$$MOBILE" && bun add --minimum-release-age $$SECONDS $$PACKAGES; \
	elif echo "$$OUTPUT" | grep -qE 'ERR_MODULE_NOT_FOUND|command not found'; then \
		echo "Packages not installed. Installing from package.json specs..."; \
		PKGSPECS=$$(node -e "const m=require('$$ROOT/apps/mobile/package.json'); \
			const p=Object.assign({}, m.devDependencies, m.dependencies); \
			Object.entries(p).filter(([n]) => n === 'expo' || n.startsWith('expo-') || n.startsWith('@expo/')) \
				.forEach(([n,v]) => process.stdout.write(n+'@'+v+' '))"); \
		echo "Installing: $$PKGSPECS"; \
		cd "$$MOBILE" && bun add --minimum-release-age $$SECONDS $$PKGSPECS; \
		echo "Re-checking recommended versions..."; \
		cd "$$ROOT" && PACKAGES=$$(cd "$$MOBILE" && APP_VERSION_NAME="$(APP_VERSION_NAME)" npx expo install --check 2>&1 | \
			sed -n 's/  \([^ ]*\)@[^ ]* - expected version: ~\?\([^ ]*\)/\1@\2/p'); \
		if [ -n "$$PACKAGES" ]; then \
			echo "Upgrading: $$PACKAGES"; \
			cd "$$MOBILE" && bun add --minimum-release-age $$SECONDS $$PACKAGES; \
		else \
			echo "All Expo packages up to date!"; \
		fi \
	else \
		echo "All Expo packages up to date!"; \
	fi

# ── Supply Chain Security ──────────────────────

.PHONY: socket-login socket-scan
socket-login: ## Authenticate with Socket.dev CLI (persists token locally)
	$(LOAD_SOCKET) bunx socket login

socket-scan: ## Run Socket.dev security scan and show report (requires: SOCKET_SECURITY_API_KEY + ORG in .env, API token scopes: full-scans:create, full-scans:list, security-policy:read)
	$(LOAD_SOCKET) export SOCKET_CLI_API_TOKEN="$$SOCKET_SECURITY_API_KEY"; bunx socket scan create \
		--json --no-interactive --org="$$SOCKET_CLI_ORG_SLUG" --report \
		--no-set-as-alerts-page --branch=$(shell git branch --show-current)

.PHONY: pin-deps
pin-deps: install ## Pin all workspace dependencies to exact versions from bun.lock
	bun run scripts/pin-deps.ts

.PHONY: deps-check
deps-check: ## Validate every workspace against the root bun catalog
	bun scripts/check-deps.ts

.PHONY: scripts-typecheck
scripts-typecheck: ## Type-check scripts/ incrementally with bun check
	bun check -i --project scripts/tsconfig.json

.PHONY: scripts-typecheck-force
scripts-typecheck-force: ## Type-check scripts/ bypassing the incremental cache
	bun check -i --force --project scripts/tsconfig.json

.PHONY: verify-openspec-archived
verify-openspec-archived: ## Verify completed OpenSpec changes in openspec/changes/ are archived in openspec/archived/
	bun run scripts/verify-openspec-archived.ts

# ── Utilities ─────────────────────────────────

.PHONY: install
install: ## Install all workspace dependencies and configure git hooks
	bun install
	git config core.hooksPath .githooks

.PHONY: lint
lint: ## Run linters across workspaces via Turborepo
	bun run lint

.PHONY: format
format: ## Format code with bun fmt
	bun fmt .

.PHONY: format-staged
format-staged: ## Format staged files only with bun fmt
	@bun fmt --staged

.PHONY: format-check
format-check: ## Check code formatting with bun fmt
	bun fmt --check .

.PHONY: format-check-staged
format-check-staged: ## Check formatting on staged files with bun fmt
	@bun fmt --staged --check

.PHONY: typecheck
typecheck: ## Run TypeScript type checks across workspaces and scripts via Turborepo
	bun run typecheck
	$(MAKE) scripts-typecheck

.PHONY: admin-dev
admin-dev: ## Launch Expo dev server for Admin Web
	cd apps/admin && EXPO_PUBLIC_API_URL="http://localhost:3000" bun run dev

.PHONY: admin-dev-staging
admin-dev-staging: ## Launch Expo dev server for Admin Web pointing to staging API
	cd apps/admin && EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" bunx expo start --web

.PHONY: sync-translations-staging
sync-translations-staging: ## Sync DB translations from staging back into .ts locale files (dry-run)
	cd apps/api && API_URL="$(API_STAGING_URL)" bun run scripts/sync-translations.ts --dry-run; \
	status=$$?; \
	if [ $$status -eq 1 ]; then \
		echo "ℹ️  Cambios detectados (exit 1 — esperado en dry-run, significa que hay diff)"; \
	elif [ $$status -ne 0 ]; then \
		exit $$status; \
	fi

.PHONY: sync-translations-staging-apply
sync-translations-staging-apply: ## Sync DB translations from staging: write changes to .ts files
	cd apps/api && API_URL="$(API_STAGING_URL)" bun run scripts/sync-translations.ts; \
	status=$$?; \
	if [ $$status -eq 1 ]; then \
		echo "✅ Archivos actualizados. Revisá el diff con 'git diff' antes de commitear."; \
	elif [ $$status -ne 0 ]; then \
		exit $$status; \
	fi

.PHONY: sync-translations-production
sync-translations-production: ## Sync DB translations from production back into .ts locale files (dry-run)
	cd apps/api && API_URL="$(API_PRODUCTION_URL)" bun run scripts/sync-translations.ts --dry-run; \
	status=$$?; \
	if [ $$status -eq 1 ]; then \
		echo "ℹ️  Cambios detectados (exit 1 — esperado en dry-run, significa que hay diff)"; \
	elif [ $$status -ne 0 ]; then \
		exit $$status; \
	fi



