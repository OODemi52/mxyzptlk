#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
npm run tauri -- icon assets/mister-mxyzptlk.svg --output "$work/icons"
cp "$work/icons/"*.png "$work/icons/icon.ico" "$work/icons/icon.icns" src-tauri/icons/
