# ── EAS Deploy ───────────────────────────────

EAS_CLI_VERSION ?=

.PHONY: eas-whoami
eas-whoami: ## Verify EAS authentication (uses EXPO_TOKEN from .env)
	$(LOAD_EXPO) bunx eas-cli@$(EAS_CLI_VERSION) whoami

.PHONY: eas-list
eas-list: ## List recent EAS builds
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build:list

.PHONY: eas-init
eas-init: ## Initialize EAS for this project (first-time setup)
	$(LOAD_EXPO) bunx eas-cli@$(EAS_CLI_VERSION) init

# production vs preview:
#   production → signed APK for Google Play (uses production keystore)
#   preview    → test APK for sideloading (internal distribution, no Play Store)

.PHONY: eas-build-android
eas-build-android: eas-whoami ## Build Play Store APK via EAS cloud (needs production keystore)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile production --wait

.PHONY: eas-build-android-preview
eas-build-android-preview: eas-whoami ## Build test APK for sideload via EAS cloud (internal distribution)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile preview --wait

.PHONY: eas-build-android-local
eas-build-android-local: eas-whoami ## Build Play Store APK locally (needs Android SDK + production keystore)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile production --local --wait

.PHONY: eas-build-android-preview-local
eas-build-android-preview-local: eas-whoami ## Build test APK for sideload locally (interactive, prompts for APP_VERSION_CODE)
	@read -r -p "Enter APP_VERSION_CODE (or leave empty for default): " vc; \
	$(LOAD_EXPO) cd apps/mobile && APP_VERSION_CODE=$$vc bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile preview --local

.PHONY: eas-build-android-release-ci-unsigned
eas-build-android-release-ci-unsigned: ## Build unsigned APK + AAB from single prebuild+Gradle
	cd apps/mobile && \
	  npx expo prebuild --platform android --clean && \
	  cd android && \
	  ./gradlew -Dorg.gradle.jvmargs="-Xmx4096m -XX:MaxMetaspaceSize=1024m" :app:assembleRelease :app:bundleRelease && \
	  cd .. && \
	  (zip -d android/app/build/outputs/bundle/release/app-release.aab "META-INF/*.SF" "META-INF/*.RSA" "META-INF/*.DSA" 2>/dev/null || true) && \
	  mv android/app/build/outputs/apk/release/app-release.apk $(if $(OUTPUT_APK),$(OUTPUT_APK),sonora-release-unsigned.apk) && \
	  mv android/app/build/outputs/bundle/release/app-release.aab $(if $(OUTPUT_AAB),$(OUTPUT_AAB),sonora-release-unsigned.aab) && \
	  cp android/app/build/outputs/mapping/release/mapping.txt $(if $(OUTPUT_MAPPING),$(OUTPUT_MAPPING),sonora-release-mapping.txt) && \
	  (cp android/app/build/outputs/native-debug-symbols/release/native-debug-symbols.zip $(if $(OUTPUT_NATIVE_SYMBOLS),$(OUTPUT_NATIVE_SYMBOLS),sonora-release-native-debug-symbols.zip) 2>/dev/null || true)

## Installs the EAS local build plugin outside npm and prints where it landed.
##
## eas-cli launches that plugin with `npx -y eas-cli-local-build-plugin@<version>`, and npm
## cannot read this repository's root manifest: `catalog:` is a Bun specifier with no npm
## resolver, so the launch dies before the build starts. The CLI takes
## `EAS_LOCAL_BUILD_PLUGIN_PATH` and uses it verbatim instead (eas-cli 20.1.0,
## build/build/local.js), which removes npm from that step by configuration rather than by
## intercepting it. The plugin version tracks EAS_CLI_VERSION because the two are released
## in lockstep.
##
## Every local build target below depends on this one and carries the variable, so the fix
## reaches them from a single place — including a local build this repository has not
## added yet — and no workflow has to know about it. The plugin version tracks
## EAS_CLI_VERSION because the two are released in lockstep.
.PHONY: eas-local-build-plugin
eas-local-build-plugin:
	@bun add -g eas-cli-local-build-plugin@$(EAS_CLI_VERSION) >&2

EAS_LOCAL_BUILD_TARGETS := \
	eas-build-android-preview-ci \
	eas-build-android-aab-ci \
	eas-build-android-local \
	eas-build-android-preview-local \
	eas-build-ios-simulator-ci \
	eas-build-ios-device-ci

$(EAS_LOCAL_BUILD_TARGETS): eas-local-build-plugin
$(EAS_LOCAL_BUILD_TARGETS): export EAS_LOCAL_BUILD_PLUGIN_PATH = $(shell bun pm bin -g)/eas-cli-local-build-plugin

.PHONY: eas-build-android-preview-ci
eas-build-android-preview-ci: eas-whoami ## Build test APK for sideload in CI (kept for local dev, use eas-build-android-release-ci for production)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile preview --local $(if $(OUTPUT_APK),--output="$(OUTPUT_APK)")

.PHONY: eas-build-android-aab-ci
eas-build-android-aab-ci: eas-whoami ## Build signed AAB (kept for backward compat, use eas-build-android-release-ci for production)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p android --profile aab --local $(if $(OUTPUT_AAB),--output="$(OUTPUT_AAB)")

.PHONY: eas-build-ios-simulator-ci
eas-build-ios-simulator-ci: eas-whoami ## Build iOS app for simulator in CI
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p ios --profile simulator --local $(if $(OUTPUT_APP),--output="$(OUTPUT_APP)")

.PHONY: eas-build-ios-device-ci
eas-build-ios-device-ci: eas-whoami ## Build signed iOS IPA for physical device in CI
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) build -p ios --profile preview --local $(if $(OUTPUT_IPA),--output="$(OUTPUT_IPA)")

.PHONY: eas-upload-apk
eas-upload-apk: eas-whoami ## Upload a local APK to EAS (usage: make eas-upload-apk APK=path/to/file.apk)
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) submit -p android --path "$(APK)"

.PHONY: eas-build-web-production
eas-build-web-production: eas-whoami web-worker-asset ## Export web app and deploy to EAS Hosting production
	cd apps/mobile && export APP_ENV=production APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" && bun run export:web
	@test -f apps/mobile/dist/maplibre-gl-worker.js || { \
		echo "✘ the MapLibre worker did not reach the export; nothing was deployed"; \
		exit 1; \
	}
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) deploy --prod

.PHONY: eas-build-web-staging
eas-build-web-staging: eas-whoami web-worker-asset ## Export web app and deploy to EAS Hosting staging (alias: staging)
	cd apps/mobile && export APP_ENV=staging APP_VERSION_NAME="$(APP_VERSION_NAME)" EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" && bun run export:web
	@test -f apps/mobile/dist/maplibre-gl-worker.js || { \
		echo "✘ the MapLibre worker did not reach the export; nothing was deployed"; \
		exit 1; \
	}
	$(LOAD_EXPO) cd apps/mobile && bunx eas-cli@$(EAS_CLI_VERSION) deploy --alias staging

.PHONY: eas-build-admin-production
eas-build-admin-production: eas-whoami ## Export admin web app and deploy to EAS Hosting production
	$(LOAD_EXPO) cd apps/admin && APP_ENV=production EXPO_PUBLIC_API_URL="$(API_PRODUCTION_URL)" bun run export:web && bunx eas-cli@$(EAS_CLI_VERSION) deploy --prod

.PHONY: eas-build-admin-staging
eas-build-admin-staging: eas-whoami ## Export admin web app and deploy to EAS Hosting staging
	$(LOAD_EXPO) cd apps/admin && APP_ENV=staging EXPO_PUBLIC_API_URL="$(API_STAGING_URL)" bun run export:web && bunx eas-cli@$(EAS_CLI_VERSION) deploy --alias staging

# ── Firebase App Distribution ────────────

# Firebase project App IDs
FIREBASE_APP_ID_PRODUCTION := 1:967054219260:android:61a953910f951dee060479
FIREBASE_APP_ID_STAGING    := 1:967212589494:android:d73fef12d655a13914e117

# Service account key path — auto-sets GOOGLE_APPLICATION_CREDENTIALS if file exists
FIREBASE_SA_KEY_PATH ?= apps/mobile/firebase-sa-key.json
ifneq ($(wildcard $(FIREBASE_SA_KEY_PATH)),)
export GOOGLE_APPLICATION_CREDENTIALS := $(abspath $(FIREBASE_SA_KEY_PATH))
endif
# APK path — auto-picks the newest build-*.apk (override: FIREBASE_APK_PATH=dist/app-release.apk)
FIREBASE_APK_PATH ?= $(shell ls -t apps/mobile/build-*.apk apps/mobile/android/app/build/outputs/apk/release/*.apk 2>/dev/null | head -1)
# Firebase App Distribution groups
FIREBASE_GROUP_DEV      := dev-team
FIREBASE_GROUP_SONORA   := sonora-team

# Dynamic App ID lookup based on APP_ENV (defaults to staging)
APP_ENV ?= staging
ifeq ($(APP_ENV),production)
  FIREBASE_TARGET_APP_ID := $(FIREBASE_APP_ID_PRODUCTION)
else
  FIREBASE_TARGET_APP_ID := $(FIREBASE_APP_ID_STAGING)
endif

# Release notes — dynamically generates multiline list of the last 3 commit messages
FIREBASE_RELEASE_NOTES_CMD = $$(git log -3 --pretty=format:'- %s' 2>/dev/null | tr -d '\"'\''')
FIREBASE_RELEASE_NOTES ?= $(FIREBASE_RELEASE_NOTES_CMD)

.PHONY: firebase-login-ci
firebase-login-ci: ## Firebase CI login — generates a token for FIREBASE_TOKEN in .env
	$(LOAD_FIREBASE) bun --filter @sonora/mobile firebase-cli login:ci

.PHONY: firebase-distribute
firebase-distribute: ## Upload APK to Firebase App Distribution. Requires: GROUPS. Optional: APP_ENV (staging|production), FIREBASE_RELEASE_NOTES
	@if [ -z "$(GROUPS)" ]; then echo "Error: GROUPS parameter is required (e.g. GROUPS=dev-team)"; exit 1; fi
	$(LOAD_FIREBASE) bun --filter @sonora/mobile firebase-cli appdistribution:distribute "$(abspath $(FIREBASE_APK_PATH))" \
		--app "$(FIREBASE_TARGET_APP_ID)" \
		--groups "$(GROUPS)" \
		--release-notes "$$FIREBASE_RELEASE_NOTES" \
		--non-interactive

# ── Staging distribution ──────────────────────────────────────────────────────

.PHONY: firebase-distribute-staging-dev
firebase-distribute-staging-dev: ## [staging] Upload APK to dev-team group
	$(MAKE) firebase-distribute APP_ENV=staging GROUPS="$(FIREBASE_GROUP_DEV)"

.PHONY: firebase-distribute-staging-sonora
firebase-distribute-staging-sonora: ## [staging] Upload APK to sonora-team group
	$(MAKE) firebase-distribute APP_ENV=staging GROUPS="$(FIREBASE_GROUP_SONORA)"

.PHONY: firebase-distribute-staging-all
firebase-distribute-staging-all: ## [staging] Upload APK to dev-team + sonora-team
	$(MAKE) firebase-distribute APP_ENV=staging GROUPS="$(FIREBASE_GROUP_DEV),$(FIREBASE_GROUP_SONORA)"

# ── Production distribution ───────────────────────────────────────────────────

.PHONY: firebase-distribute-prod-dev
firebase-distribute-prod-dev: ## [production] Upload APK to dev-team group
	$(MAKE) firebase-distribute APP_ENV=production GROUPS="$(FIREBASE_GROUP_DEV)"

.PHONY: firebase-distribute-prod-sonora
firebase-distribute-prod-sonora: ## [production] Upload APK to sonora-team group
	$(MAKE) firebase-distribute APP_ENV=production GROUPS="$(FIREBASE_GROUP_SONORA)"

.PHONY: firebase-distribute-prod-all
firebase-distribute-prod-all: ## [production] Upload APK to dev-team + sonora-team
	$(MAKE) firebase-distribute APP_ENV=production GROUPS="$(FIREBASE_GROUP_DEV),$(FIREBASE_GROUP_SONORA)"

# ── Emulator ───────────────────────────────

.PHONY: android-stop
android-stop: ## Stop the standalone production app on the emulator
	@echo "🛑 Stopping app ($(MOBILE_BUNDLE_ID))..."
	adb shell am force-stop $(MOBILE_BUNDLE_ID)

.PHONY: android-stop-staging
android-stop-staging: ## Stop the standalone staging app on the emulator
	@echo "🛑 Stopping staging app ($(MOBILE_BUNDLE_ID_STAGING))..."
	adb shell am force-stop $(MOBILE_BUNDLE_ID_STAGING)

.PHONY: android-stop-go
android-stop-go: ## Stop Expo Go on the emulator
	@echo "🛑 Stopping Expo Go..."
	adb shell am force-stop host.exp.exponent

.PHONY: android-clear
android-clear: ## Clear all data and cache of the production app on the emulator
	@echo "🧹 Clearing app data and storage ($(MOBILE_BUNDLE_ID))..."
	adb shell pm clear $(MOBILE_BUNDLE_ID)
	-adb shell rm -rf /sdcard/Android/data/$(MOBILE_BUNDLE_ID) /sdcard/Android/media/$(MOBILE_BUNDLE_ID) 2>/dev/null || true

.PHONY: android-clear-staging
android-clear-staging: ## Clear all data and cache of the staging app on the emulator
	@echo "🧹 Clearing staging app data and storage ($(MOBILE_BUNDLE_ID_STAGING))..."
	adb shell pm clear $(MOBILE_BUNDLE_ID_STAGING)
	-adb shell rm -rf /sdcard/Android/data/$(MOBILE_BUNDLE_ID_STAGING) /sdcard/Android/media/$(MOBILE_BUNDLE_ID_STAGING) 2>/dev/null || true

.PHONY: android-clear-go
android-clear-go: ## Clear all data and cache of Expo Go on the emulator
	@echo "🧹 Clearing Expo Go data..."
	adb shell pm clear host.exp.exponent

.PHONY: android-logs-crash
android-logs-crash: ## View the last Android native crash stack trace from logcat
	@echo "📋 Fetching latest Android native crash logs..."
	adb logcat -d -s AndroidRuntime:E

.PHONY: android-logs-crash-follow
android-logs-crash-follow: ## Clear logcat buffer and wait to capture the next native crash in real time
	@echo "👀 Listening for Android native crashes (Ctrl+C to stop)..."
	adb logcat -c && adb logcat -s AndroidRuntime:E

.PHONY: android-trigger-bg-go
android-trigger-bg-go: ## Trigger background fetch task in Expo Go on the emulator (replaces 999 with the job ID if needed)
	@echo "🔔 Triggering background fetch task in Expo Go..."
	@JOB_ID=$$(adb shell dumpsys jobscheduler | grep "host.exp.exponent" | grep -oE "JOB #[a-zA-Z0-9_/]+/[0-9]+" | head -n 1 | cut -d/ -f2); \
	if [ -n "$$JOB_ID" ]; then \
		echo "Found Expo Go background job ID: $$JOB_ID"; \
		adb shell cmd jobscheduler run --force host.exp.exponent $$JOB_ID; \
	else \
		echo "No active background job found for host.exp.exponent. Make sure the app ran at least once and is minimized."; \
	fi

.PHONY: android-trigger-bg
android-trigger-bg: ## Trigger background fetch task for the standalone app on the emulator
	@echo "🔔 Triggering background fetch task for standalone app..."
	@JOB_ID=$$(adb shell dumpsys jobscheduler | grep "$(MOBILE_BUNDLE_ID)" | grep -oE "JOB #[a-zA-Z0-9_/]+/[0-9]+" | head -n 1 | cut -d/ -f2); \
	if [ -n "$$JOB_ID" ]; then \
		echo "Found standalone background job ID: $$JOB_ID"; \
		adb shell cmd jobscheduler run --force $(MOBILE_BUNDLE_ID) $$JOB_ID; \
	else \
		echo "No active background job found for $(MOBILE_BUNDLE_ID)."; \
	fi

.PHONY: android-trigger-bg-staging
android-trigger-bg-staging: ## Trigger background fetch task for the staging app on the emulator
	@echo "🔔 Triggering background fetch task for staging app..."
	@JOB_ID=$$(adb shell dumpsys jobscheduler | grep "$(MOBILE_BUNDLE_ID_STAGING)" | grep -oE "JOB #[a-zA-Z0-9_/]+/[0-9]+" | head -n 1 | cut -d/ -f2); \
	if [ -n "$$JOB_ID" ]; then \
		echo "Found staging background job ID: $$JOB_ID"; \
		adb shell cmd jobscheduler run --force $(MOBILE_BUNDLE_ID_STAGING) $$JOB_ID; \
	else \
		echo "No active background job found for $(MOBILE_BUNDLE_ID_STAGING)."; \
	fi

.PHONY: android-create-avd
android-create-avd: ## Create default Android Virtual Device (AVD)
	@echo "Creating AVD $(AVD_NAME)..."
	@echo "no" | $(ANDROID_AVDMANAGER) create avd -n "$(AVD_NAME)" -k "$(AVD_PACKAGE)" -d "$(AVD_DEVICE)" --force

.PHONY: android-start
android-start: ## Launch Android emulator in background
	@echo "📱 Starting the emulator: $(ANDROID_FIRST_AVD)..."
	$(ANDROID_EMULATOR) @$(ANDROID_FIRST_AVD) &

.PHONY: android-reset
android-reset: ## Reset the emulator with wipe data
	@echo "🚀 Resetting the emulator: $(ANDROID_FIRST_AVD)..."
	$(ANDROID_EMULATOR) @$(ANDROID_FIRST_AVD) -wipe-data &

.PHONY: android-restart
android-restart: android-stop ## Restart the emulator
	@echo "🔄 Restarting the emulator: $(ANDROID_FIRST_AVD)..."
	@sleep 1
	$(ANDROID_EMULATOR) @$(ANDROID_FIRST_AVD) &

.PHONY: android-kill
android-kill: ## Kill the emulator (force)
	@echo "💀 Killing the emulator (force): $(ANDROID_FIRST_AVD)..."
	-pkill -9 emulator || true
	-pkill -9 qemu-system || true

# ── Maintenance ───────────────────────────────

.PHONY: clean
clean: ## Remove build artifacts and node_modules
	rm -rf node_modules .expo web-build dist

.PHONY: eas-clean
eas-clean: clean ## Clean local build artifacts — EAS cache + APKs + Podman EAS images + Expo caches
	rm -f *.apk *.aab *.ipa
	rm -rf ~/.eas-build ~/.expo/expo-go ~/.expo/android-apk-cache
	-podman image prune -a --filter="reference=*eas*" -f 2>/dev/null || true

.PHONY: eas-clean-full
eas-clean-full: eas-clean ## Clean EVERYTHING (including global Gradle cache + prebuild) — shared across ALL Android projects
	rm -rf ~/.gradle/caches
	rm -rf android/

.PHONY: reset
reset: clean install ## Full reset — clean + reinstall

