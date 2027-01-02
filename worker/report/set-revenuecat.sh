#!/bin/bash
# Raymond runs this in Warp:  ~/altitudealert-site/worker/report/set-revenuecat.sh
#
# What it is for: gives the report Worker in Cloudflare a RevenueCat key, so the daily email can include RevenueCat's numbers.
# It first tries the key with RevenueCat, and sends it to Cloudflare only if it works. The key isn't shown while you paste
# it and isn't saved on this Mac. RevenueCat's answers (totals only, no key) are kept in ~/Library/Caches/altitudealert-report
# so that Claude can check how they are written.
# When to use it: once, and again if the key is ever replaced.
set -u
cd "$(dirname "$0")" || exit 1
stop() { echo; echo "STOPPED: $1"; echo "It is safe to run this again."; exit 1; }

read -r -p "RevenueCat project ID: " project; project=${project//[[:space:]]/}
[[ $project =~ ^(proj)?[A-Za-z0-9]{6,40}$ ]] || stop "that doesn't look like a project ID."
[[ $project == proj* ]] || project="proj$project"   # the web address shows it without "proj", the service wants it with
read -r -s -p "RevenueCat secret key (nothing shows while you paste): " key; echo; key=${key//[[:space:]]/}
[[ $key =~ ^sk_[A-Za-z0-9_]{10,}$ ]] || stop "a RevenueCat secret key starts with sk_."

out="$HOME/Library/Caches/altitudealert-report"; mkdir -p "$out" && chmod 700 "$out"
base="https://api.revenuecat.com/v2/projects/$project"
day=$(date -u -v-1d +%F); prev=$(date -u -v-2d +%F)
# The key goes to curl through its input, not on the command line, where other programs could see it.
ask() {
  local code; code=$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -sS -m 30 -K - -o "$out/$1.json" -w '%{http_code}' "$base/$2")
  [ "$code" = 200 ] || stop "RevenueCat answered $code for $1. Nothing was sent to Cloudflare."
  echo "  $1: works"
}
echo; echo "Trying the key with RevenueCat …"
ask overview "metrics/overview?currency=USD"
ask revenue "metrics/revenue?start_date=$day&end_date=$day&currency=USD&revenue_type=revenue"
ask proceeds "metrics/revenue?start_date=$day&end_date=$day&currency=USD&revenue_type=proceeds"
ask actives_new "charts/actives_new?start_date=$prev&end_date=$day&resolution=0&currency=USD"
ask trials_new "charts/trials_new?start_date=$prev&end_date=$day&resolution=0&currency=USD"

put() { echo "Sending $1 …"; wrangler secret put "$1" >/dev/null 2>&1 || stop "Cloudflare didn't accept $1."; }
echo
printf %s "$project" | put REVENUECAT_PROJECT || exit 1
printf %s "$key" | put REVENUECAT_KEY || exit 1
echo; echo "ALL SET. Tell Claude: the RevenueCat key is in."
