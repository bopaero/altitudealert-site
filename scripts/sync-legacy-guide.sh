#!/bin/sh
# Copy guide/guide.html to altitudealertguide.bopaero.com (repo bopaero/altitudealert-userguide),
# which AltitudeAlert 3.4.x downloads. Safe to run any time; does nothing if already in sync.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
gh repo clone bopaero/altitudealert-userguide "$TMP/ug" -- -q
# Guard: the app saves whatever this URL serves, so refuse anything that isn't the full guide.
grep -q '<nav class="toc">' "$ROOT/guide/guide.html" || { echo "guide.html doesn't look like the full guide; not syncing"; exit 1; }
if cmp -s "$ROOT/guide/guide.html" "$TMP/ug/index.html"; then echo "already in sync"; exit 0; fi
cp "$ROOT/guide/guide.html" "$TMP/ug/index.html"
cd "$TMP/ug"
git add index.html
git commit -qm "Sync user guide from altitudealert-site ($(cd "$ROOT" && git rev-parse --short HEAD))"
git push -q
echo "synced to altitudealertguide.bopaero.com"
