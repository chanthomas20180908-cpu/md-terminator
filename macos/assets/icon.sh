#!/bin/bash
set -eu
setdir="$1/AppIcon.iconset"
mkdir -p "$setdir"
swift -module-cache-path "${TMPDIR:-/tmp}/md-terminator-swift-modules" macos/assets/render-icon.swift macos/assets/AppIcon.svg "$1/master.png" >/dev/null
for size in 16 32 128 256 512; do
    for scale in 1 2; do
        suffix=""
        if [[ "$scale" == 2 ]]; then suffix="@2x"; fi
        pixels=$((size * scale))
        sips -z "$pixels" "$pixels" "$1/master.png" --out "$setdir/icon_${size}x${size}${suffix}.png" >/dev/null
    done
done
iconutil -c icns "$setdir" -o "$2"
