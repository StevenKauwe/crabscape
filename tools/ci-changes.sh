#!/usr/bin/env bash
# Event-to-range selection, separate from path classification for hermetic tests.
set -euo pipefail
classify() { printf '%s\n' "$1" | bash "$(dirname "$0")/changes.sh"; }
all() { classify ''; }
case "${EVENT_NAME:-}" in
  workflow_dispatch)
    if [ "${KING_DDD_ONLY:-}" = true ]; then
      if [ "${GITHUB_REF:-}" != refs/heads/main ] || [ "${PREVIEW_ONLY:-}" = true ]; then
        echo 'A standalone King DDD redeploy requires main and no preview.' >&2
        exit 1
      fi
      classify tools/install-king-ddd.py
    else
      all
    fi
    exit ;;
  pull_request) before=HEAD^1; after=HEAD ;;
  push)
    before=${BEFORE_SHA:-}; after=${AFTER_SHA:-}
    # GitHub sends all-zero before for a new ref. Never mistake it for a docs-only change.
    if [[ ! "$before" =~ ^[0-9a-fA-F]{40}$ || ! "$after" =~ ^[0-9a-fA-F]{40}$ || "$before" =~ ^0+$ ]]; then all; exit; fi
    ;;
  *) all; exit ;;
esac
if ! git cat-file -e "$before^{commit}" 2>/dev/null || ! git cat-file -e "$after^{commit}" 2>/dev/null; then all; exit; fi
# A move into a documentation path must still account for the source deletion.
paths=$(git diff --no-renames --name-only "$before" "$after") || { all; exit; }
classify "$paths"
