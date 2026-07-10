#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
cd "$ROOT"

PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm --prefix helper ci --ignore-scripts
npm --prefix helper test
native check
native test
"$ROOT/scripts/prepare-runtime.sh"
native build --yes

BINARY="$ROOT/zig-out/bin/fb-marketplace-tracker"
[[ -x "$BINARY" ]] || { print -u2 "Native SDK did not produce $BINARY"; exit 1; }

OUTPUT="$ROOT/.native/package/FB Marketplace Tracker.app"
rm -rf "$OUTPUT"
mkdir -p "${OUTPUT:h}"
PACKAGE_ROOT="$ROOT/.native/package-root"
rm -rf "$PACKAGE_ROOT"
mkdir -p "$PACKAGE_ROOT"
rsync -a --exclude runtime "$ROOT/assets/" "$PACKAGE_ROOT/assets/"
native package --target macos --output "$OUTPUT" --binary "$BINARY" --assets "$PACKAGE_ROOT" --signing none

# Native SDK's asset streamer has a small-file limit on this machine. Copy
# the local Node binary into the finished bundle after packaging, then sign the
# complete bundle. This still keeps the runtime inside Contents/Resources.
mkdir -p "$OUTPUT/Contents/Resources/assets/runtime"
cp "$ROOT/assets/runtime/node" "$OUTPUT/Contents/Resources/assets/runtime/node"
chmod 755 "$OUTPUT/Contents/Resources/assets/helper/bin/cli.js"

PLIST="$OUTPUT/Contents/Info.plist"
if /usr/libexec/PlistBuddy -c 'Set :LSUIElement true' "$PLIST" 2>/dev/null; then
  true
else
  /usr/libexec/PlistBuddy -c 'Add :LSUIElement bool true' "$PLIST"
fi
chmod 755 "$OUTPUT/Contents/Resources/assets/runtime/node"
codesign --force --deep --sign - "$OUTPUT"
codesign --verify --deep --strict "$OUTPUT"

print "Built and ad-hoc signed: $OUTPUT"
