#!/usr/bin/env bash
# Regression checks for the Bun pin single-source contract (issue #199).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT}/scripts/check-bun.sh"
REAL_BUN="$(command -v bun)"
fail=0
tmp="$(mktemp -d)"
trap 'rm -rf "${tmp}"' EXIT

make_repo() {
	# $1 = repo dir, $2 = package.json object
	mkdir -p "${1}/scripts"
	cp "${SCRIPT}" "${1}/scripts/check-bun.sh"
	printf '%s\n' "${2}" > "${1}/package.json"
}

make_bun() {
	# $1 = bin dir, $2 = version to print
	mkdir -p "${1}"
	printf '#!/usr/bin/env bash\nif [ "${1:-}" = "-e" ]; then exec "%s" "$@"; fi\necho %s\n' "${REAL_BUN}" "${2}" > "${1}/bun"
	chmod +x "${1}/bun"
}

make_nobun_path() {
	# A PATH with the shell utilities check-bun.sh needs and no bun, so the
	# missing-Bun case does not depend on the host not having bun in /usr/bin.
	local dir="${tmp}/nobin-bin" cmd target
	mkdir -p "${dir}"
	for cmd in env bash sh dirname grep sed head; do
		target="$(command -v "${cmd}" 2>/dev/null || true)"
		[ -n "${target}" ] && ln -sf "${target}" "${dir}/${cmd}"
	done
	rm -f "${dir}/bun"
	printf '%s' "${dir}"
}

assert_ok() {
	local name="${1}" out
	shift
	if out="$("$@" 2>&1)"; then
		printf 'ok   %s\n' "${name}"
	else
		printf 'FAIL %s (expected success, got: %s)\n' "${name}" "${out}"
		fail=1
	fi
}

assert_fail_with() {
	local name="${1}" pattern="${2}"
	shift 2
	local out rc=0
	out="$("$@" 2>&1)" || rc=$?
	if [ "${rc}" -eq 0 ]; then
		printf 'FAIL %s (expected failure, output: %s)\n' "${name}" "${out}"
		fail=1
	elif ! grep -qE "${pattern}" <<<"${out}"; then
		printf 'FAIL %s (message lacks %s: %s)\n' "${name}" "${pattern}" "${out}"
		fail=1
	else
		printf 'ok   %s\n' "${name}"
	fi
}

# Matching pin passes.
make_repo "${tmp}/match" '{"packageManager":"bun@1.5.0"}'
make_bun "${tmp}/bin-1.5.0" "1.5.0"
assert_ok "matches pin" env PATH="${tmp}/bin-1.5.0:/usr/bin:/bin" "${tmp}/match/scripts/check-bun.sh"

# Mismatched bun fails and names both versions plus the install hint.
make_repo "${tmp}/drift" '{"packageManager":"bun@1.5.0"}'
make_bun "${tmp}/bin-1.4.4" "1.4.4"
assert_fail_with "drift fails actionably" "1\.4\.4.*pins Bun 1\.5\.0" \
	env PATH="${tmp}/bin-1.4.4:/usr/bin:/bin" "${tmp}/drift/scripts/check-bun.sh"
drift_out="$(env PATH="${tmp}/bin-1.4.4:/usr/bin:/bin" "${tmp}/drift/scripts/check-bun.sh" 2>&1 || true)"
hints="$(grep -c 'curl -fsSL' <<<"${drift_out}" || true)"
if [ "${hints}" -eq 1 ]; then
	printf 'ok   %s\n' "drift prints install hint once"
else
	printf 'FAIL drift prints install hint once (found %s copies)\n' "${hints}"
	fail=1
fi

# Missing bun fails with the pinned version and install hint.
make_repo "${tmp}/nobun" '{"packageManager":"bun@1.5.0"}'
nobun_path="$(make_nobun_path)"
assert_fail_with "missing bun fails actionably" "not installed.*1\.5\.0" \
	env PATH="${nobun_path}" "${tmp}/nobun/scripts/check-bun.sh"

# Missing packageManager field has its own diagnostic.
make_repo "${tmp}/nopin" '{"name":"x"}'
assert_fail_with "missing pin names the field" "no \"packageManager\" field" \
	env PATH="${tmp}/bin-1.5.0:/usr/bin:/bin" "${tmp}/nopin/scripts/check-bun.sh"

# A non-bun packageManager names the value and the expected shape.
make_repo "${tmp}/npm" '{"packageManager":"npm@10.0.0"}'
assert_fail_with "non-bun pin names value" 'npm@10\.0\.0.*bun@<major>\.<minor>\.<patch>' \
	env PATH="${tmp}/bin-1.5.0:/usr/bin:/bin" "${tmp}/npm/scripts/check-bun.sh"

# Ranges and dist-tags are rejected as not an exact pin.
for spec in "bun@latest" "bun@^1.5.0"; do
	dir="${tmp}/spec-${spec//[^a-zA-Z0-9]/_}"
	make_repo "${dir}" "{\"packageManager\":\"${spec}\"}"
	assert_fail_with "rejects ${spec}" "not an exact bun@<major>\.<minor>\.<patch> pin" \
		env PATH="${tmp}/bin-1.5.0:/usr/bin:/bin" "${dir}/scripts/check-bun.sh"
done

if [ "${fail}" -ne 0 ]; then
	echo "check-bun self-test FAILED"
	exit 1
fi
echo "check-bun self-test passed"
