#!/bin/sh
# One command from the hackathon data repo to the board's data file:
#   STL_DATA_DIR=../stl-hackathon-2026-grid-starter npm run data
# Output goes to data/derived/ (gitignored). Nothing from the data repo is ever committed.
set -eu
DATA="${STL_DATA_DIR:-../stl-hackathon-2026-grid-starter}"
if [ ! -f "$DATA/lol/series.csv" ]; then
  echo "No data at $DATA. Run: sh scripts/get-data.sh   (or set STL_DATA_DIR)" >&2
  exit 2
fi
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/python -m pip install -q zstandard
fi
.venv/bin/python -I pipeline/extract.py --data-dir "$DATA" --out data/derived/games.json
.venv/bin/python -I pipeline/build.py --games data/derived/games.json --out data/derived/scout.json
# The counts stated in METHODOLOGY.md must match this build.
.venv/bin/python -I -m unittest discover -s pipeline/tests -p "test_published.py"
