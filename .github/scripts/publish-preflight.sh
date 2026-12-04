#!/usr/bin/env bash
# publish-preflight.sh — first step of every publish-<store>.yml `check` job.
#
#  - VERSION is X.Y.Z (no leading zeros, no "v").
#  - The GitHub Release vX.Y.Z exists (its files are what gets uploaded).
#  - The `release-approval` environment has required reviewers. Without
#    them GitHub would let the `approve` job through, or create the
#    environment on the fly with no protection, and the upload would run
#    with nobody's approval. So stop here instead.
#
# Needs GH_TOKEN (the job's token, with actions: read) and VERSION.
set -euo pipefail

if ! [[ "${VERSION:-}" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "::error::Version '${VERSION:-}' is not X.Y.Z (e.g. 1.8.0, no leading v or zeros)."
  exit 1
fi

if ! gh release view "v$VERSION" --repo "$GITHUB_REPOSITORY" --json tagName -q .tagName >/dev/null 2>&1; then
  echo "::error::There is no GitHub Release v$VERSION. The Release workflow makes it from the tag; publish after that."
  exit 1
fi

rules=$(gh api "repos/$GITHUB_REPOSITORY/environments/release-approval" -q '[.protection_rules[]?.type] | join(",")' 2>/dev/null || true)
if [[ ",$rules," != *",required_reviewers,"* ]]; then
  echo "::error::The release-approval environment is missing or has no required reviewers. Create it (Settings → Environments → New environment: release-approval) with the owner as a required reviewer, then re-run this job."
  exit 1
fi

echo "Publishing $VERSION: the GitHub Release exists and release-approval needs a reviewer."
