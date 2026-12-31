#!/bin/bash
# DOES THE WEBSITE'S SIMULATOR DO WHAT THE APP DOES?
#
# What it is for: flies the simulator on the home page and the real app code (~/AltitudeAlert4) through the same flights, and compares
#   everything they show and say, ten times a second: every scene, and 40 flights where someone presses keys at random.
# When to use it: after a change to assets/sim-rules.js or sim-flight.js, and when the app's alert or VNAV rules change.
# How to run it: tests/sim/compare.sh        It takes under a minute. It changes nothing in the app's project.
# What it prints: PASS and how much was compared, or the first difference, with the simulator's line first and the app's second.
set -e
cd "$(dirname "$0")"; A="${APP:-$HOME/AltitudeAlert4}"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
swiftc -O "$A/Shared/WatchState.swift" "$A/Shared/WatchHints.swift" "$A"/App/{WatchFeed,Engine,Nav,NavData,PlanFile,SavedPlans,Procs,XPFormat,Reviews,LocalBaro,TempCheck,Oxygen,Urgent,SoundLine,Idle,Pass,Version3,Poses}.swift main.swift -o "$T/app"
node fly.js log "$T/in" "$T/sim" "${1:-40}"
"$T/app" "$T/in" "$T/real"
if cmp -s "$T/sim" "$T/real"; then
  echo "PASS  $(wc -l < "$T/sim" | tr -d ' ') steps, $(cut -f14 "$T/sim" | tr ';' '\n' | grep -vE '^(checkOver|hush)$' | grep -c .) alerts, and not one difference"
else
  N=$(cmp "$T/sim" "$T/real" | sed 's/.*line //'); echo "FAIL  first difference at step $N, of $(diff "$T/sim" "$T/real" | grep -c '^<')"
  sed -n "$((N > 1 ? N - 1 : 1)),${N}p" "$T/sim"; echo "--- the app:"; sed -n "$((N > 1 ? N - 1 : 1)),${N}p" "$T/real"; exit 1
fi
