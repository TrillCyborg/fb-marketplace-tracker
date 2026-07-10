#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
APP="${1:-$ROOT/.native/package/FB Marketplace Tracker.app}"
PLIST="$APP/Contents/Info.plist"

[[ -d "$APP" ]] || { print -u2 "Missing app bundle: $APP"; exit 1; }
[[ "$(/usr/libexec/PlistBuddy -c 'Print :LSUIElement' "$PLIST")" == "true" ]] || { print -u2 "LSUIElement is not true"; exit 1; }
[[ -x "$APP/Contents/Resources/assets/runtime/node" ]] || { print -u2 "Bundled Node runtime is not executable"; exit 1; }
[[ -x "$APP/Contents/Resources/assets/helper/bin/cli.js" ]] || { print -u2 "Bundled helper is missing"; exit 1; }
codesign --verify --deep --strict "$APP"
print "Package verified: $APP"
