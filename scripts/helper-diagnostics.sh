#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
if [[ -x "$HOME/Applications/FB Marketplace Tracker.app/Contents/Resources/assets/runtime/node" ]]; then
  NODE="$HOME/Applications/FB Marketplace Tracker.app/Contents/Resources/assets/runtime/node"
  HELPER="$HOME/Applications/FB Marketplace Tracker.app/Contents/Resources/assets/helper/bin/cli.js"
else
  NODE="$(command -v node)"
  HELPER="$ROOT/helper/bin/cli.js"
fi
exec "$NODE" "$HELPER" diagnostics
