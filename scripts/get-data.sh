#!/bin/sh
# Fetch only the League of Legends part of the hackathon data repo, next to (not inside) this project.
set -eu
DEST="${STL_DATA_DIR:-../stl-hackathon-2026-grid-starter}"
if [ -d "$DEST/.git" ]; then
  echo "Data repo already at $DEST"
  exit 0
fi
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/cloud9esports/stl-hackathon-2026-grid-starter "$DEST"
cd "$DEST"
git sparse-checkout init --no-cone
printf '/README.md\n/AGENTS.md\n/LICENSE.md\n/meta/\n/lol/\n' > .git/info/sparse-checkout
git checkout -q HEAD
echo "League of Legends data ready in $DEST ($(ls lol | wc -l | tr -d ' ') files)"
