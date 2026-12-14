#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
app='dist/macos/MD Terminator.app'
mkdir -p dist/macos
stage=$(mktemp -d dist/macos/.build-XXXXXX)
stage=$(cd "$stage" && pwd)
trap 'rm -rf "$stage"' EXIT
contents="$stage/MD Terminator.app/Contents"
mkdir -p "$contents/MacOS"
npm exec -- tsc
npm exec -- vite build --base ./ --outDir "$contents/Resources/web"
# Load the single bundled entry as a local classic script in WKWebView.
sed -i '' 's/type="module" crossorigin/defer/g; s/rel="stylesheet" crossorigin/rel="stylesheet"/g' "$contents/Resources/web/index.html"
swiftc -O -module-cache-path "${TMPDIR:-/tmp}/md-terminator-swift-modules" macos/*.swift -o "$contents/MacOS/MDTerminator"
bash macos/assets/icon.sh "$stage" "$contents/Resources/AppIcon.icns"
cp macos/Info.plist "$contents/"
codesign --force --sign - "$stage/MD Terminator.app"
codesign --verify --strict "$stage/MD Terminator.app"
if [[ -d "$app" ]]; then mv "$app" "$stage/previous.app"; fi
if ! mv "$stage/MD Terminator.app" "$app"; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" "$app"; fi
  exit 1
fi
echo "$PWD/$app"
