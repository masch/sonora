# ──────────────────────────────────────────────
# Makefile — sonora (Expo SDK 57)
# All targets delegate to `bun` (project manager).
#
# Targets live in make/*.mk, included in dependency order. Variables shared by
# every include stay here.
# ──────────────────────────────────────────────

# Interactive recipes rely on bash builtins (`read -s -u 3`): GNU make defaults to /bin/sh, and
# on dash-based systems the hidden read fails, so the shell is fixed here. Every recipe already
# assumes bash-compatible constructs.
SHELL := bash

# Make includes no .env file at all. An included file lands in Make's variable database, and a
# Make variable ends up in the recipe text: Make echoes recipes, prints them under `make -n` and
# dumps them under `make -p`. Every secret is read inside the recipe's own shell by
# scripts/load-env.sh (see LOAD_ENV and the LOAD_* prefixes below), which exports it into the
# child's environment only.

# `EXPO_NO_DOCTOR` is read by the Expo CLI, not by the EAS local build: the build's doctor
# step is gated by `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP`, and while doctor runs it shells out
# to `npm explain` for every package, which cannot read this repository's Bun catalogue.
# Both are exported because each CLI reads its own.
export EXPO_NO_DOCTOR = 1
export EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP = 1


MOBILE_BUNDLE_ID = org.masch.sonora.app
MOBILE_BUNDLE_ID_STAGING = org.masch.sonora.staging.app

EAS_CLI_VERSION = 20.1.0

ANDROID_HOME ?= $(HOME)/dev/android/sdk
ANDROID_NDK_HOME ?= $(ANDROID_HOME)/ndk/27.1.12297006
ANDROID_EMULATOR = $(ANDROID_HOME)/emulator/emulator
ANDROID_AVDMANAGER = $(ANDROID_HOME)/cmdline-tools/latest/bin/avdmanager
ANDROID_FIRST_AVD = $(shell $(ANDROID_EMULATOR) -list-avds | head -n 1)
AVD_NAME ?= Pixel_API_34
AVD_PACKAGE ?= system-images;android-34;google_apis;x86_64
AVD_DEVICE ?= pixel_7
API_STAGING_URL ?= https://sonora-api-staging.sonora-api.workers.dev
API_PRODUCTION_URL ?= https://sonora-api.sonora-api.workers.dev

APP_VERSION_NAME ?= 99.99.99
APP_VERSION_CODE ?= 0
.DEFAULT_GOAL := start

# ── Target groups ─────────────────────────────
# Ordered explicitly so parse-time variables keep their original definition order.

-include make/mobile.mk
-include make/api.mk
-include make/map.mk
-include make/ci.mk
-include make/deploy.mk

# ── Help ──────────────────────────────────────

.PHONY: help
help: ## Print this help message
	@echo "Usage: make [target]"
	@echo ""
	@echo "Targets:"
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_.-]+:.*?## / {if (length($$1) > max) max = length($$1); targets[$$1] = $$2} END {for (t in targets) printf "  \033[36m%-" (max + 2) "s\033[0m %s\n", t, targets[t]}' $(MAKEFILE_LIST) | sort
