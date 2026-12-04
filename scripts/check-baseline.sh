#!/usr/bin/env bash
set -euo pipefail

base=${1:?Supply the previous accepted product commit.}
git rev-parse --verify --quiet "${base}^{commit}" > /dev/null

# Previous feature assertions import the candidate modules alongside their original source paths.
# The release runner uses a disposable, detached checkout.
suite=$(mktemp -d ./.frum-previous-XXXXXXXX)
previous_units=()
cleanup() {
  for file in "${previous_units[@]}"; do rm -f -- "$file"; done
  rm -rf -- "$suite"
}
trap cleanup EXIT
while IFS= read -r -d '' file; do
  case "$file" in
    src/*.test.ts)
      directory=$(dirname "$file")
      mkdir -p "$directory"
      copy="$directory/$(basename "$suite")-$(basename "$file")"
      previous_units+=("$copy")
      git show "$base:$file" > "$copy"
      node scripts/previous-contract.mjs "$base" "$file" "$copy"
      ;;
  esac
done < <(git ls-tree -r -z --name-only "$base" -- src)
if (( ${#previous_units[@]} )); then node --import tsx --test "${previous_units[@]}"; fi
if git cat-file -e "${base}:checks" 2>/dev/null; then
  git archive "$base" checks | tar -x --strip-components=1 -C "$suite"
  if [[ -f "$suite/browser.test.mjs" ]]; then node scripts/previous-contract.mjs "$base" checks/browser.test.mjs "$suite/browser.test.mjs"; fi
  node --import tsx --test "$suite"/*.test.mjs
fi
