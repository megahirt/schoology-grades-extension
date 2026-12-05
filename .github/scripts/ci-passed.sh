#!/usr/bin/env bash
# ci-passed.sh — the release's check that CI passed on the tagged commit.
#
#   ci-passed.sh <sha> <check name>...
#
# For each check name (a CI job: `test`, `safari`), the newest check run of
# that name on <sha> from GitHub Actions must have succeeded (another app
# posting a check of the same name doesn't count). Pull requests don't need Safari
# to merge (its macOS runners are slow and sometimes flaky), so this is
# where a Safari failure stops a release: before any build or upload.
#
# A check that is still running, never ran, or failed stops the release
# with what to do. A re-run of a CI job is a newer check run, so re-running
# a failed or cancelled job and then the release's failed jobs is enough.
#
# Needs GH_TOKEN (the job's token, with checks: read) and GITHUB_REPOSITORY.
set -euo pipefail

sha="${1:?usage: ci-passed.sh <sha> <check name>...}"
shift
[[ $# -gt 0 ]] || { echo "usage: ci-passed.sh <sha> <check name>..." >&2; exit 2; }

failed=0
for name in "$@"; do
  # The newest run is the highest id (a queued re-run has no start time
  # yet, so not by start time); "-" when there is no run of that name.
  latest=$(gh api "repos/$GITHUB_REPOSITORY/commits/$sha/check-runs?check_name=$name&filter=all&per_page=100" \
    -q '[.check_runs[] | select(.app.slug == "github-actions")] | sort_by(.id) | reverse | (.[0] // {}) | "\(.status // "-") \(.conclusion // "-") \(.html_url // "-")"')
  read -r status conclusion url <<<"$latest"
  if [[ "$status" == "-" ]]; then
    echo "::error::CI's '$name' check never ran on ${sha:0:7}. Tag a commit on main whose CI run finished."
    failed=1
  elif [[ "$status" != "completed" ]]; then
    echo "::error::CI's '$name' check is still running on ${sha:0:7} ($url). When it passes, re-run this release's failed jobs."
    failed=1
  elif [[ "$conclusion" != "success" ]]; then
    echo "::error::CI's '$name' check ended '$conclusion' on ${sha:0:7} ($url). Re-run it (or fix it); when it passes, re-run this release's failed jobs."
    failed=1
  else
    echo "CI's '$name' check passed on ${sha:0:7}."
  fi
done
exit "$failed"
