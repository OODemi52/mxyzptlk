#!/bin/sh
# Build from the locked dependencies and inspect the app as delivered.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  x86_64-apple-darwin) cpu=x86_64; model=Intel ;;
  aarch64-apple-darwin) cpu=arm64; model=Apple-Silicon ;;
  *) echo "Usage: $0 {x86_64|aarch64}-apple-darwin" >&2; exit 2 ;;
esac
target=$1
version=$(node -p 'require("./package.json").version')
name="Mxyzptlk-$model-v$version"
if [ -n "${RELEASE_TAG:-}" ] && [ "$RELEASE_TAG" != "v$version" ]; then
  echo "Release tag $RELEASE_TAG does not match v$version" >&2
  exit 1
fi
mkdir -p artifacts
for suffix in zip dmg sha256; do
  file="artifacts/$name.$suffix"
  if [ -e "$file" ] || [ -L "$file" ]; then
    echo "Move the existing $file aside before repackaging this version." >&2
    exit 1
  fi
done

revision=$(git rev-parse --short=12 HEAD 2>/dev/null || printf 'unversioned')
if [ "$revision" != unversioned ] && [ -n "$(git status --porcelain)" ]; then
  revision="$revision (local changes)"
fi
export VITE_MIXER_BUILD="v$version · $model · $revision"
CI=true npm run tauri -- build --target "$target" --bundles app,dmg -- --locked
if find dist -iname '*react-scan*' | grep -q . || grep -riqE '(react-scan|auto\.global\.js|react-grab\.com)' dist; then
  echo "React Scan must stay out of release assets." >&2
  exit 1
fi
bundle="src-tauri/target/$target/release/bundle"
app="$bundle/macos/Mxyzptlk.app"
set -- "$bundle/dmg/Mxyzptlk_${version}_"*.dmg
test "$#" -eq 1
dmg=$1
test -s "$dmg"
hdiutil verify "$dmg"

stage=$(mktemp -d artifacts/.pack.XXXXXXXX)
trap 'rm -r -- "$stage"' EXIT
kit="$stage/Mxyzptlk $model Rehearsal"
mkdir -p "$kit/scripts"
ditto "$app" "$kit/Mxyzptlk.app"
printf 'Mxyzptlk %s\nTarget %s\n' "$VITE_MIXER_BUILD" "$target" > "$kit/BUILD_INFO.txt"
cp MAC_INSTALL.md OPERATOR_GUIDE.md HEADSET_DEMO.md REHEARSAL.md PRODUCTION_CHECKLIST.md "$kit/"
cp scripts/soak.sh "$kit/scripts/"
ditto -c -k --sequesterRsrc --keepParent "$kit" "$stage/$name.zip"
ditto -x -k "$stage/$name.zip" "$stage/check"
cmp "$kit/BUILD_INFO.txt" "$stage/check/${kit##*/}/BUILD_INFO.txt"
app="$stage/check/${kit##*/}/Mxyzptlk.app"
plist="$app/Contents/Info.plist"
test "$(lipo -archs "$app/Contents/MacOS/mxyzptlk")" = "$cpu"
test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$version"
test -n "$(plutil -extract NSMicrophoneUsageDescription raw "$plist")"
cmp src-tauri/icons/icon.icns "$app/Contents/Resources/icon.icns"
codesign --verify --deep --strict "$app"
codesign -d --entitlements - --xml "$app" > "$stage/entitlements.plist"
test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.device.audio-input' "$stage/entitlements.plist")" = true
cp "$dmg" "$stage/$name.dmg"
(cd "$stage" && shasum -a 256 "$name.zip" "$name.dmg" > "$name.sha256")
ln "$stage/$name.zip" "$stage/$name.dmg" "$stage/$name.sha256" artifacts/
(cd artifacts && shasum -a 256 -c "$name.sha256")
