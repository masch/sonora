#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKG="${ROOT}/package.json"

# The packageManager field in package.json is the single source of the Bun
# version: setup-bun reads it in CI, and this check catches local drift.
# Parse package.json properly when Bun is available so a nested or similarly
# named key cannot be mistaken for the top-level pin. Without Bun, fall back to
# a text match only to build the diagnostics.
if command -v bun >/dev/null 2>&1; then
	raw="$(PKG_PATH="${PKG}" bun -e 'const value = JSON.parse(require("fs").readFileSync(process.env.PKG_PATH, "utf8")).packageManager; if (typeof value === "string") console.log(value);' 2>/dev/null || true)"
else
	raw="$(grep -oE '"packageManager"[[:space:]]*:[[:space:]]*"[^"]*"' "${PKG}" 2>/dev/null | head -n 1 | sed -E 's/.*:[[:space:]]*"([^"]*)"/\1/' || true)"
fi
if [ -z "${raw}" ]; then
	if grep -q '"packageManager"' "${PKG}" 2>/dev/null; then
		echo "ERROR: package.json has a \"packageManager\" field that is not a string." >&2
	else
		echo "ERROR: package.json has no \"packageManager\" field." >&2
	fi
	echo "Add \"packageManager\": \"bun@<major>.<minor>.<patch>\" so CI and local share one Bun version." >&2
	exit 1
fi

# Only an exact release pin works for CI and local: ranges and dist-tags would
# let the two install different releases.
if ! [[ "${raw}" =~ ^bun@[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
	echo "ERROR: package.json packageManager is \"${raw}\", which is not an exact bun@<major>.<minor>.<patch> pin." >&2
	echo "Use an exact version, not a range or dist-tag, so CI and local install the same release." >&2
	exit 1
fi
pinned="${raw#bun@}"

install_hint() {
	printf 'curl -fsSL https://bun.com/install | bash -s "bun-v%s"' "${1}"
}

if ! command -v bun >/dev/null 2>&1; then
	echo "ERROR: bun is not installed, but this repository pins Bun ${pinned}." >&2
	echo "Install it with: $(install_hint "${pinned}")" >&2
	exit 1
fi

current="$(bun --version)"
if [ "${current}" != "${pinned}" ]; then
	echo "ERROR: Bun ${current} is installed, but this repository pins Bun ${pinned} (package.json packageManager)." >&2
	echo "Install the pinned release with: $(install_hint "${pinned}")" >&2
	echo "Or bump the pin in package.json so CI and local move together." >&2
	exit 1
fi

echo "Bun ${current} matches the packageManager pin ${pinned}"
