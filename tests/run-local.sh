#!/bin/bash
# Run the admin page against a COPY of the website on this computer, with a
# pretend GitHub (tests/fake-github.mjs), so testing never touches the
# group's real repository.
#
#   bash tests/run-local.sh          admin page on http://localhost:3007
#                                    copied website on http://localhost:8271
#   bash tests/run-local.sh --fresh  copy the website again first
#   bash tests/run-local.sh --practice  leave the GitHub token out, to see
#                                       what people see when it is missing
#
# Sign in with the test password below. These are test values for the
# pretend GitHub only, never the real ones: those go in .env.local and in
# Vercel, typed by whoever runs the site.
set -e
cd "$(dirname "$0")/.."

SITE="${WWIAG_SITE:-../../Websites/wwiag}"
COPY=".test-site"

if [ "$1" = "--fresh" ] || [ ! -f "$COPY/content.json" ]; then
  rm -rf "$COPY"
  mkdir -p "$COPY"
  # The site as it is on disk, without git, the old-site capture or tools.
  rsync -a --exclude .git --exclude _source --exclude tools --exclude data "$SITE/" "$COPY/"
  echo "Copied the website into $COPY"
fi

node tests/fake-github.mjs "$COPY" 8271 &
FAKE=$!
trap 'kill $FAKE 2>/dev/null' EXIT

export ADMIN_PASSWORD="wwiag-admin"
export TOKEN_SECRET="test-secret-for-the-pretend-github-only-0123456789abcdef"
[ "$1" = "--practice" ] || export GITHUB_TOKEN="test-token"
export GITHUB_REPO="local/wwiag-website-copy"
export GITHUB_API_URL="http://localhost:8271"
export SITE_URL="http://localhost:8271"

# A separate build folder, so this never collides with `npm run dev`.
export NEXT_DIST_DIR=".next-test"
npx next dev -p 3007
