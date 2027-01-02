#!/bin/sh
# Run everything: site build, link check, worker tests.
set -e
cd "$(dirname "$0")/.."
python3 build.py >/dev/null
python3 check.py
node worker/lib.test.mjs
node --no-warnings worker/report/report.test.mjs
node worker/report/task.test.mjs
node --no-warnings worker/weekly/weekly.test.mjs
