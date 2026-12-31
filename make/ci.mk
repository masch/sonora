# ── Test ──────────────────────────────────────

.PHONY: test-front
test-front: ## Run frontend tests (Jest with jest-expo preset, one-shot)
	cd apps/mobile && bun run jest --passWithNoTests --watchAll=false

.PHONY: test-back
test-back: ## Run backend API tests (Vitest, alias for api-test)
	$(MAKE) api-test

.PHONY: test-shared
test-shared: ## Run shared package tests (Bun)
	cd packages/shared && bun run test

.PHONY: test-admin
test-admin: ## Run admin app tests (Jest, one-shot)
	cd apps/admin && bun run jest --passWithNoTests --watchAll=false

.PHONY: test
test: ## Run all tests (frontend + backend + shared + admin) via Turborepo
	bun run test

.PHONY: test-ci
test-ci: ## Run all workspace tests via Turborepo (cached, quiet; for pre-commit/CI)
	bun turbo run test --output-logs=errors-only

.PHONY: test-changed
test-changed: ## Run only tests affected by uncommitted changes (local loop)
	bun run scripts/test-changed.ts

.PHONY: check-affected
check-affected: ## Run lint, typecheck and tests for packages changed against origin/main
	bun turbo run lint typecheck test --filter=...[origin/main]

.PHONY: doctor-ci
doctor-ci: ## Run React Doctor audit (diff scan, for pre-commit, blocking on warnings)
	cd apps/mobile && CI=true bun run doctor --scope changed -y --blocking warning --verbose

.PHONY: precommit-logs
precommit-logs: ## Show temp files from last pre-commit run
	@LAST=$$(ls -dt "$${TMPDIR:-/tmp}"/sonora-precommit-*/ 2>/dev/null | head -1); \
	if [ -z "$$LAST" ]; then \
	  echo "No pre-commit logs found"; \
	else \
	  for f in "$$LAST"*.log; do \
	    echo "=== $$(basename $$f) ==="; \
	    cat "$$f"; \
	    echo ""; \
	  done; \
	fi

.PHONY: precommit-logs-watch
precommit-logs-watch: ## Follow logs from last pre-commit run in real-time
	@LAST=$$(ls -dt "$${TMPDIR:-/tmp}"/sonora-precommit-*/ 2>/dev/null | head -1); \
	if [ -z "$$LAST" ]; then \
	  echo "No pre-commit logs found"; \
	else \
	  tail -f -n +1 "$$LAST"*.log; \
	fi

# ── CI ────────────────────────────────────────

.PHONY: coverage
coverage: ## Run test coverage for all four workspaces (Jest mobile/admin, bun test api/shared)
	@echo "── api ──"
	cd apps/api && bun test --coverage
	@echo "── shared ──"
	cd packages/shared && bun test --coverage
	@echo "── mobile ──"
	cd apps/mobile && bun run jest --passWithNoTests --watchAll=false --coverage
	@echo "── admin ──"
	cd apps/admin && bun run jest --passWithNoTests --watchAll=false --coverage

.PHONY: validate
validate: format-staged lint typecheck doctor-ci test gga ## Run full development gate (tests + lint + typecheck + gga + react-doctor diff scan)

.PHONY: api-validate
api-validate: api-test api-typecheck ## Run API tests + typecheck

.PHONY: check-static
check-static: lint typecheck ## Run lint + typecheck

.PHONY: check
check: format-check lint typecheck test 
	$(MAKE) expo-doctor || echo "[WARN] expo-doctor checks failed (may be false positives from bun cache layout)"

# ── Review ─────────────────────────────────────

.PHONY: gga
gga: ## Run GGA (Gentleman Guardian Angel) code review on staged files
	gga run

.PHONY: gga-full
gga-full: ## Run GGA review on ALL matching source files (stages, reviews, unstages)
	@FILES="$$(git ls-files '*.ts' '*.tsx' '*.js' '*.jsx')"; \
	for f in $$FILES; do echo "" >> $$f; done; \
	git add $$FILES; \
	gga run; \
	EXIT_CODE=$$?; \
	git checkout -- $$FILES; \
	exit $$EXIT_CODE

GH ?= $(shell which gh 2>/dev/null || echo $(HOME)/dev/linux/dotfiles/bin/gh)

.PHONY: pr-review
pr-review: ## Trigger CodeRabbit full review on current branch PR
	$(GH) pr comment --body "@coderabbitai full review"

.PHONY: pr-review-inc
pr-review-inc: ## Trigger CodeRabbit incremental review on current branch PR
	$(GH) pr comment --body "@coderabbitai review"

