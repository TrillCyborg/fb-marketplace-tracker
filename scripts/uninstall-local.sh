#!/bin/zsh
set -euo pipefail

APP="$HOME/Applications/FB Marketplace Tracker.app"
PLIST="$HOME/Library/LaunchAgents/dev.native_sdk.fb_marketplace_tracker.plist"
USER_ID="$(id -u)"
launchctl bootout "gui/$USER_ID" "$PLIST" 2>/dev/null || true
rm -f "$PLIST"
rm -rf "$APP"
print "Removed local FB Marketplace Tracker installation"
