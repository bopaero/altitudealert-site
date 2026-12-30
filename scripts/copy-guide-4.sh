#!/bin/sh
# Copy the version 4 user guide from the app project (~/AltitudeAlert4/Guide) into guide4/.
# Run it after Guide/build.py in the app project, then ./worker/test.sh here.
# guide4/ is a copy: never edit it by hand. build.py serves it at /guide/.
# The version 3 guide (guide/guide.html) stays as it is: 3.4.x downloads it.
set -e
SRC="$HOME/AltitudeAlert4/Guide"; DST="$(cd "$(dirname "$0")/.." && pwd)/guide4"
[ -f "$SRC/version3.html" ] || { echo "no built guide in $SRC"; exit 1; }
mkdir -p "$DST"
# only what a browser needs: pages, search list, sounds, fonts and pictures
rsync -a --delete --exclude '*.py' --exclude template.html --exclude __pycache__ --exclude .DS_Store "$SRC/" "$DST/"
echo "guide4/ is up to date: $(ls "$DST"/*.html | wc -l | tr -d ' ') pages"
