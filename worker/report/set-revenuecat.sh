#!/bin/bash
# Raymond runs this in Warp:  ~/altitudealert-site/worker/report/set-revenuecat.sh
#
# What it is for: gives the report Worker in Cloudflare a RevenueCat key, so the daily email can include RevenueCat's numbers.
# It first tries the key with RevenueCat, and sends it to Cloudflare only if the key works. The key isn't shown while you paste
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
bad=0
ask() {
  local code; code=$(printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -sS -g -m 30 -K - -o "$out/$1.json" -w '%{http_code}' "$base/$2")
  if [ "$code" = 200 ]; then echo "  $1: works"; return 0; fi
  echo "  $1: refused ($code)"; bad=1; return 1
}
echo; echo "Trying the key with RevenueCat …"
rm -f "$out"/*.json
ask overview "metrics/overview?currency=USD" || stop "the key doesn't work. Nothing was sent to Cloudflare."
days="start_date=$prev&end_date=$day&resolution=0&currency=USD"
ask revenue "charts/revenue?$days&selectors=%7B%22revenue_type%22%3A%22revenue%22%7D"
ask proceeds "charts/revenue?$days&selectors=%7B%22revenue_type%22%3A%22proceeds%22%7D"
ask actives_new "charts/actives_new?$days"
ask trials_new "charts/trials_new?$days"
# How RevenueCat names the choices for the revenue chart. Only for checking.
ask revenue_options "charts/revenue/options"

put() { echo "Sending $1 …"; wrangler secret put "$1" >/dev/null 2>&1 || stop "Cloudflare didn't accept $1."; }
echo
printf %s "$project" | put REVENUECAT_PROJECT || exit 1
printf %s "$key" | put REVENUECAT_KEY || exit 1
echo; echo "ALL SET. The RevenueCat key is in Cloudflare."
[ $bad = 0 ] || echo "Some numbers were refused above. That's fine: Claude can read which ones."
