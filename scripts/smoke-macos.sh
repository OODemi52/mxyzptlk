#!/bin/sh
# Only run on a fresh hosted runner. Never start a second mixer against an
# operator's saved devices. A working interface reports ready through Tauri
# after the mixer, routing, links and mute groups have all loaded.
set -eu
cd "$(dirname "$0")/.."
if [ "${GITHUB_ACTIONS:-}" != true ] || [ "${MIXER_RUNNER:-}" != github-hosted ] || [ -z "${RUNNER_TEMP:-}" ]; then
  echo "Packaged launch test requires a clean GitHub-hosted runner." >&2
  exit 2
fi

case "${1:-}" in
  x86_64-apple-darwin) cpu=x86_64; model=Intel ;;
  aarch64-apple-darwin) cpu=aarch64; model=Apple-Silicon ;;
  *) echo "Expected a supported Rust target." >&2; exit 2 ;;
esac
if [ "$cpu" = x86_64 ] && [ "$(uname -m)" = arm64 ] && ! /usr/bin/arch -x86_64 /usr/bin/true; then
  echo "::notice::Rosetta unavailable. The Intel kit passed static checks only."
  exit 0
fi
version=$(node -p 'require("./package.json").version')
stage=$(mktemp -d "$RUNNER_TEMP/mxyzptlk-smoke.XXXXXXXX")
pid=""
cleanup() {
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" 2>/dev/null || :
    wait "$pid" 2>/dev/null || :
  fi
  rm -r -- "$stage"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
ditto -x -k "artifacts/Mxyzptlk-$model-v$version.zip" "$stage"
kit="$stage/Mxyzptlk $model Rehearsal"
app="$kit/Mxyzptlk.app"
test -s "$kit/OPERATOR_GUIDE.md"
codesign --verify --deep --strict "$app"
mkdir -p "$stage/home/Library" "$stage/work"
cd "$stage/work"
export HOME="$stage/home" CFFIXED_USER_HOME="$stage/home"
logs="$HOME/Library/Logs/com.mxyzptlk.mixer"
RUST_LOG=info "$app/Contents/MacOS/mxyzptlk" >"$stage/launch.log" 2>&1 &
pid=$!
i=0
while [ "$i" -lt 45 ] && kill -0 "$pid" 2>/dev/null; do
  if grep -qsF 'Interface reported ready' "$logs"/mxyzptlk.log*; then
    grep -h -F 'Runtime environment' "$logs"/mxyzptlk.log* | grep -F "target_arch=\"$cpu\""
    grep -h -F 'program output remains safely unarmed' "$logs"/mxyzptlk.log*
    grep -h -F 'Interface reported ready' "$logs"/mxyzptlk.log*
    sleep 2
    kill -0 "$pid"
    if grep -qiE 'web content process terminated|interface recovered' "$logs"/mxyzptlk.log*; then
      echo "The packaged WebView restarted during launch." >&2
      exit 1
    fi
    echo "Launched the packaged $model app with an empty session."
    exit 0
  fi
  i=$((i+1))
  sleep 1
done
echo "The packaged $model interface did not finish startup." >&2
tail -n 25 "$stage/launch.log" "$logs"/mxyzptlk.log* 2>/dev/null || :
exit 1
