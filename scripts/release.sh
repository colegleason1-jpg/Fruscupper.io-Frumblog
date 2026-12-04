#!/usr/bin/env bash
set -euo pipefail

publish=false
if [[ ${1:-} == --publish ]]; then publish=true; shift; fi
if (( $# > 1 )) || { [[ $publish == true ]] && (( $# )); }; then
  echo 'Usage: npm run release:verify [-- <previous-commit>] or npm run release:publish' >&2
  exit 2
fi

repo=$(git rev-parse --show-toplevel)
cd "$repo"
if [[ -n $(git status --porcelain) ]]; then
  echo 'Commit the candidate first. Verification runs an exact Git revision.' >&2
  exit 1
fi
candidate=$(git rev-parse HEAD)
expected=$(git rev-parse --verify --quiet refs/remotes/origin/release/dogfood || true)
bootstrap=8040e22a96da78b37053226cc900e95a04e53ecf
base=$(git rev-parse --verify "${1:-${expected:-$bootstrap}}^{commit}")
git merge-base --is-ancestor "$base" "$candidate" || { echo 'Baseline is outside the candidate history.' >&2; exit 1; }

pg_bin=${FRUM_PG_BIN:-$(dirname "$(command -v initdb || true)")}
if [[ ! -x $pg_bin/initdb ]] && command -v pg_config >/dev/null; then pg_bin=$(pg_config --bindir); fi
if [[ ! -x $pg_bin/initdb || ! -x $pg_bin/pg_ctl ]]; then
  echo 'Set FRUM_PG_BIN to the directory containing the local Postgres 17 initdb and pg_ctl.' >&2
  exit 1
fi
pg_bin=$(cd "$pg_bin" && pwd -P)
pg_version=$("$pg_bin/postgres" --version)
if [[ $pg_version != *' 17.'* ]]; then echo "Expected Postgres 17 for this release, found $pg_version." >&2; exit 1; fi
if [[ $(bun --version) != 1.4.5 ]]; then echo 'This lockfile is verified with Bun 1.4.5.' >&2; exit 1; fi

git_dir=$(git rev-parse --path-format=absolute --git-common-dir)
receipts="$git_dir/frumartifacting/receipts"
scratch=$(mktemp -d /tmp/frum-internal-XXXXXXXX)
checkout="$scratch/product"
cleanup() {
  if [[ -f $scratch/db/postmaster.pid ]]; then "$pg_bin/pg_ctl" -D "$scratch/db" -m fast -w stop >/dev/null || true; fi
  git -C "$repo" worktree remove --force "$checkout" >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

git worktree add --quiet --detach "$checkout" "$candidate"
cd "$checkout"
export npm_config_offline=true npm_config_audit=false npm_config_fund=false
unset DATABASE_URL FRUM_TEST_DATABASE_URL
bun install --offline --frozen-lockfile
npm run gauges
bash scripts/check-baseline.sh "$base"

# An ephemeral port and a one-run password isolate parallel internal checks.
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))" > "$scratch/pgpass"
"$pg_bin/initdb" -D "$scratch/db" -U frum_fixture --encoding=UTF8 --no-locale \
  --auth-host=scram-sha-256 --auth-local=trust --pwfile="$scratch/pgpass" >/dev/null
for attempt in 1 2 3; do
  port=$(node -e "const s=require('node:net').createServer(); s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
  if "$pg_bin/pg_ctl" -D "$scratch/db" -l "$scratch/postgres.log" -o "-h 127.0.0.1 -k '' -p $port" -w start >/dev/null; then break; fi
  if [[ $attempt == 3 ]] || ! grep -q 'Address already in use' "$scratch/postgres.log"; then
    cat "$scratch/postgres.log" >&2
    exit 1
  fi
done
export FRUM_TEST_DATABASE_URL="postgres://frum_fixture:$(cat "$scratch/pgpass")@127.0.0.1:$port/postgres"
node --import tsx --test checks/browser.test.mjs
if git cat-file -e "$base:checks/browser.test.mjs" && ! git diff --quiet "$base" "$candidate" -- checks/browser.test.mjs; then
  previous=$(mktemp -d ./.frum-pg-previous-XXXXXXXX)
  git show "$base:checks/browser.test.mjs" > "$previous/browser.test.mjs"
  node scripts/previous-contract.mjs "$base" checks/browser.test.mjs "$previous/browser.test.mjs"
  node --import tsx --test "$previous/browser.test.mjs"
fi

node --import tsx scripts/release-receipt.mjs "$candidate" "$base" "$pg_version" > "$scratch/receipt.json"
mkdir -p "$receipts"
receipt_tmp=$(mktemp "$receipts/.receipt-XXXXXXXX")
cp "$scratch/receipt.json" "$receipt_tmp"
mv "$receipt_tmp" "$receipts/$candidate.json"
echo "Internal gauges passed. Receipt: $receipts/$candidate.json"

if [[ $publish == true ]]; then
  # Push only a fast-forward to the watched product stream. The operator promotes the tested commit.
  product_ref=refs/heads/recovery/dispatches-and-sprites
  git -C "$repo" push origin "$candidate:$product_ref"
  node scripts/verify-live.mjs "$candidate"
fi
