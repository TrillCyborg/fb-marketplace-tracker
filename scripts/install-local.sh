#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
cd "$ROOT"
"$ROOT/scripts/build-local.sh"

APP_DIR="$HOME/Applications"
APP="$APP_DIR/FB Marketplace Tracker.app"
PLIST="$HOME/Library/LaunchAgents/dev.native_sdk.fb_marketplace_tracker.plist"
mkdir -p "$APP_DIR" "$HOME/Library/LaunchAgents"
rm -rf "$APP"
cp -R "$ROOT/.native/package/FB Marketplace Tracker.app" "$APP"

USER_ID="$(id -u)"
launchctl bootout "gui/$USER_ID" "$PLIST" 2>/dev/null || true
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>dev.native_sdk.fb_marketplace_tracker</string>
  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-a</string><string>$APP</string></array>
  <key>RunAtLoad</key><true/>
</dict></plist>
EOF
launchctl bootstrap "gui/$USER_ID" "$PLIST"
open -a "$APP"
print "Installed $APP"
print "LaunchAgent: $PLIST"
