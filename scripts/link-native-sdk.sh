#!/bin/zsh
set -euo pipefail

ROOT="${0:A:h:h}"
SDK_ROOT="${NATIVE_SDK_PATH:-$(npm root -g)/@native-sdk/cli}"

[[ -f "$SDK_ROOT/build.zig" ]] || {
  print -u2 "Native SDK was not found at: $SDK_ROOT"
  print -u2 "Install it with: npm install -g @native-sdk/cli"
  exit 1
}

mkdir -p "$ROOT/vendor"
ln -sfn "$SDK_ROOT" "$ROOT/vendor/native-sdk"
print "Linked Native SDK: $SDK_ROOT"
