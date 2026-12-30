#!/bin/sh
# Look at the site on this Mac before it is published:  scripts/preview.sh   then open http://127.0.0.1:8931
# Press Control-C to stop. STAGED=1 lets the check pass while the release date is still missing.
cd "$(dirname "$0")/.." && python3 build.py >/dev/null && STAGED=1 python3 check.py && cd _site && exec python3 -m http.server 8931 --bind 127.0.0.1
