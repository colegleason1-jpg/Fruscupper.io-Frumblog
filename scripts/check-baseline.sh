#!/usr/bin/env bash
set -euo pipefail

base=${1:?Supply the previous accepted product commit.}
git rev-parse --verify --quiet "${base}^{commit}" > /dev/null
if ! git cat-file -e "${base}:checks"; then
  echo 'This revision predates the recovery gauges. Run the candidate suite to establish its first baseline.'
  exit 0
fi

# Keep the previous contracts one level below the candidate root so relative imports load candidate code.
suite=$(mktemp -d ./.frum-previous-XXXXXXXX)
trap 'rm -rf -- "$suite"' EXIT
git archive "$base" checks | tar -x --strip-components=1 -C "$suite"
node --import tsx --test "$suite"/*.test.mjs
