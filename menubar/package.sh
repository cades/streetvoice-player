#!/usr/bin/env bash
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: $0 <version>" >&2
  exit 1
fi
version="$1"

cd "$(dirname "$0")"
build_flags=(-c release --arch arm64 --arch x86_64)
swift build "${build_flags[@]}"
binaries="$(swift build "${build_flags[@]}" --show-bin-path)"

app=build/StreetVoice.app
rm -rf build
mkdir -p "$app/Contents/MacOS"
cp "$binaries/StreetVoiceMenuBar" "$app/Contents/MacOS/"
sed "s/__VERSION__/$version/g" Info.plist > "$app/Contents/Info.plist"
mkdir -p "$app/Contents/Resources"
cp Resources/Assets.car Resources/AppIcon.icns "$app/Contents/Resources/"
codesign --force --sign - "$app"
ditto -c -k --keepParent "$app" build/StreetVoice.app.zip
