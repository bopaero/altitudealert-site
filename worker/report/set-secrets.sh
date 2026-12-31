#!/bin/bash
# Raymond runs this in Warp:  ~/altitudealert-site/worker/report/set-secrets.sh
#
# What it is for: gives the report Worker in Cloudflare its Apple key and settings. The key goes straight from the file to
#   Cloudflare. It is never shown, copied or written anywhere else, and nothing here is saved on this Mac.
# When to use it: once at the start, and again if the Apple key is ever replaced. Running it again simply overwrites.
set -u
cd "$(dirname "$0")" || exit 1
stop() { echo; echo "STOPPED: $1"; echo "It is safe to run this again."; exit 1; }

# The newest App Store Connect key. Apple names them AuthKey_<key ID>.p8, so the key ID comes from the name.
file=$(ls -t "$HOME"/Backups/AuthKey_*.p8 "$HOME"/Downloads/AuthKey_*.p8 "$HOME"/Desktop/AuthKey_*.p8 2>/dev/null | head -1)
[ -n "$file" ] || stop "no file named AuthKey_….p8 in Backups, Downloads or Desktop."
id=$(basename "$file" .p8); id=${id#AuthKey_}; id=${id%% *}   # "AuthKey_ABC (1).p8" is still key ABC
[[ $id =~ ^[A-Z0-9]{8,14}$ ]] || stop "the file name doesn't hold a key ID as expected."
grep -q "BEGIN PRIVATE KEY" "$file" || stop "that file isn't an Apple key."
echo "Key file: $file"
echo "Key ID:   $id   (must match the Key ID in App Store Connect)"
read -r -p "Is that the new key? (y/n) " a; [[ $a == [yY]* ]] || stop "nothing was sent."

echo; read -r -p "Issuer ID (on the same page, above the list of keys): " issuer; issuer=${issuer//[[:space:]]/}
[[ $issuer =~ ^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$ ]] || stop "that doesn't look like an Issuer ID (8-4-4-4-12 letters and numbers)."
read -r -p "Vendor number: " vendor; vendor=${vendor//[[:space:]]/}
[[ $vendor =~ ^[0-9]{6,12}$ ]] || stop "a vendor number has only digits."
read -r -p "Email address for the daily report: " to; to=${to//[[:space:]]/}
[[ $to =~ ^[^@]+@[^@]+\.[^@]+$ ]] || stop "that doesn't look like an email address."

# An empty value would be accepted by Cloudflare without a word, so every value is checked above before anything is sent.
put() { echo "Sending $1 …"; wrangler secret put "$1" >/dev/null 2>&1 || stop "Cloudflare didn't accept $1."; }
echo
put ASC_KEY < "$file"
printf %s "$id" | put ASC_KEY_ID || exit 1
printf %s "$issuer" | put ASC_ISSUER_ID || exit 1
printf %s "$vendor" | put VENDOR_NUMBER || exit 1
printf %s "$to" | put REPORT_TO || exit 1
printf %s "altitudealert-report@bopaeroservices.com" | put REPORT_FROM || exit 1
echo; echo "ALL SET. All 6 settings are in Cloudflare. Now store the key file in your password manager."
