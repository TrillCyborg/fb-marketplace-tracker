#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
cd "$ROOT"

command -v node >/dev/null || { print -u2 "Node.js is required to stage the helper runtime"; exit 1; }

rm -rf assets/helper assets/runtime
mkdir -p assets/helper assets/runtime

rsync -a --delete \
  --exclude node_modules \
  --exclude test \
  --exclude '*.log' \
  helper/ assets/helper/

PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm --prefix assets/helper ci --omit=dev --ignore-scripts
cp "$(command -v node)" assets/runtime/node
chmod 755 assets/runtime/node
chmod 755 assets/helper/bin/cli.js
chmod 700 assets/helper

print "Staged helper and Node runtime in assets/"
