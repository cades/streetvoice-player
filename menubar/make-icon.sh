#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
mkdir -p Resources
xcrun actool AppIcon.icon --compile Resources --platform macosx --minimum-deployment-target 13.0 \
  --app-icon AppIcon --output-partial-info-plist "$(mktemp -d)/partial.plist" > /dev/null
