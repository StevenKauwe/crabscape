#!/usr/bin/env bash
# Exact assertions: accidental broad matches must not weaken either component's checks.
set -euo pipefail
cd "$(dirname "$0")/.."
check() {
  local expected="$1"; shift
  local actual
  actual=$(printf '%s\n' "$@" | bash tools/changes.sh)
  if [ "$actual" != "$expected" ]; then
    printf 'Classifier failed for %s\nExpected:\n%s\nActual:\n%s\n' "$*" "$expected" "$actual" >&2
    exit 1
  fi
}
all=$'docs_only=false\ncode=true\nart=true\nintroducer=true\nbridge=true\nking_ddd=true'
game=$'docs_only=false\ncode=true\nart=false\nintroducer=false\nbridge=false\nking_ddd=false'
bridge=$'docs_only=false\ncode=false\nart=false\nintroducer=false\nbridge=true\nking_ddd=false'
docs=$'docs_only=true\ncode=false\nart=false\nintroducer=false\nbridge=false\nking_ddd=false'
for path in tools/crabbridge/src/main.rs tools/crabbridge/Cargo.lock tools/test-build-crabbridge.sh tools/test-crabbridge-page.cjs; do check "$bridge" "$path"; done
for path in tools/crabbridge/frontend/src/lib.rs tools/crabbridge/web/remote.js tools/crabbridge/transport/auth/src/lib.rs tools/crabbridge/transport/Cargo.lock tools/crabbridge/transport/build.sh web/crabbridge/remote.js tools/build-crabbridge.sh tools/build-introducer-context.sh tools/test-introducer-context.sh; do check $'docs_only=false\ncode=false\nart=false\nintroducer=true\nbridge=true\nking_ddd=false' "$path"; done
for path in src/main.rs crates/sim/src/net.rs web/index.html tools/build-web.sh tools/install-speechworks.sh tools/test-speechworks-install.sh tools/speechworks-revision.txt; do check "$game" "$path"; done
for path in docs/design/vision.md README.md tools/crabbridge/README.md; do check "$docs" "$path"; done
for path in Cargo.toml Cargo.lock rust-toolchain.toml .github/workflows/ci.yml tools/changes.sh tools/test-changes.sh tools/check-component-gate.sh tools/test-component-gate.sh tools/previews.sh deny.toml unknown/new.rs; do check "$all" "$path"; done
check "$all" ''
pin=tools/install-king-ddd.py
standalone=$'docs_only=false\ncode=false\nart=false\nintroducer=false\nbridge=false\nking_ddd=true'
check "$standalone" "$pin" README.md docs/design/decisions.md assets/king-ddd/ATTRIBUTION.md
check "${bridge%false}true" "$pin" tools/crabbridge/src/main.rs
for path in src/king_ddd/ui.rs tools/kingworker/src/lib.rs assets/king-ddd/launch-quest.xlsx crates/king-ddd/src/lib.rs web/index.html; do
  check "$game" "$path"
  check "${game%false}true" "$path" "$pin"
done
check "$all" "$pin" .github/workflows/ci.yml
check $'docs_only=false\ncode=false\nart=false\nintroducer=true\nbridge=true\nking_ddd=false' tools/introducer/src/main.rs
check $'docs_only=false\ncode=true\nart=false\nintroducer=false\nbridge=true\nking_ddd=false' src/main.rs tools/crabbridge/src/main.rs
check $'docs_only=false\ncode=true\nart=true\nintroducer=false\nbridge=false\nking_ddd=false' assets/crab/crab.png
printf 'Component classifier tests passed\n'
