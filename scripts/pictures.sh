#!/usr/bin/env bash
# Renews the reference screenshots of the branch you're on: starts the "Pictures" workflow for
# what's pushed, waits for it (about 5 minutes) and puts the pictures it made in place. Look at
# them before committing. Needs `gh`, signed in.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
branch=$(git branch --show-current)
sha=$(git rev-parse HEAD)
git fetch -q origin "$branch"
if [ "$sha" != "$(git rev-parse FETCH_HEAD)" ]; then
  echo "Push $branch first: the pictures are made from what's on GitHub." >&2
  exit 1
fi

find_run() {
  gh run list --workflow pictures.yml --branch "$branch" --commit "$sha" --limit 1 \
    --json databaseId --jq '.[0].databaseId // empty'
}
before=$(find_run)
gh workflow run pictures.yml --ref "$branch"
# The new run shows up in the list a few seconds later.
for _ in $(seq 20); do
  sleep 3
  run=$(find_run)
  [ -n "$run" ] && [ "$run" != "$before" ] && break
  run=
done
[ -n "$run" ] || { echo "The run didn't start." >&2; exit 1; }

result=0
gh run watch "$run" --exit-status --interval 15 >/dev/null || result=$?
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT
# There's nothing to download when no picture changed.
gh run download "$run" --pattern 'pictures-*' --dir "$made" 2>/dev/null || true
for part in "$made"/pictures-*/; do
  [ -d "$part" ] && cp -R "$part"apps .
done
git status --short -- apps/web/e2e/__screenshots__
if [ "$result" -ne 0 ]; then
  echo "Some tests failed: gh run view $run --log-failed" >&2
fi
exit "$result"
