#!/bin/bash
# Install a per-user copy outside Documents so launchd needs no project access.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
label=work.idep.live-sketch
domain="gui/$(id -u)"
job="$domain/$label"
home="$HOME/Library/Application Support/IDEP Live Sketch"
plist="$HOME/Library/LaunchAgents/$label.plist"

if [[ ${1:-} == --uninstall ]]; then
  launchctl bootout "$job" 2>/dev/null || true
  rm -f "$plist"
  rm -rf "$home"
  exit
fi

mkdir -p "$home" "$HOME/Library/LaunchAgents"
stage=$(mktemp -d "$home/build.XXXXXX")
trap 'rm -rf "$stage"' EXIT
dest="$stage/idep-tools/live"
mkdir -p "$dest/runtime" "$stage/wireframe/server"
cp ../wireframe/server/handwriting.mjs "$stage/wireframe/server/"
cp live/{access,server,speech-reader,ink-reader,readers,realtime}.mjs "$dest/"
cp -R live/ui "$dest/"
node --input-type=module - "$dest/runtime" <<'JS'
import { prepare } from './live/prepare.mjs'
const { pencil, speech } = await prepare(process.argv[2], 8766)
if (!pencil || !speech) throw Error('Could not build both Mac readers.')
JS

# Keep credentials in the existing private file. The Local path never reads it.
spec="$stage/agent.plist"
plutil -create xml1 "$spec"
plutil -insert Label -string "$label" "$spec"
plutil -insert ProgramArguments -json '[]' "$spec"
plutil -insert ProgramArguments.0 -string "$(command -v node)" "$spec"
plutil -insert ProgramArguments.1 -string "$home/current/idep-tools/live/server.mjs" "$spec"
plutil -insert ProgramArguments.2 -json '"--installed"' "$spec"
plutil -insert EnvironmentVariables -json '{}' "$spec"
plutil -insert EnvironmentVariables.IDEP_CONFIG -string "$PWD/.env.local" "$spec"
plutil -insert EnvironmentVariables.IDEP_READERS -string "$PWD/live" "$spec"
plutil -insert RunAtLoad -bool YES "$spec"
plutil -insert KeepAlive -bool YES "$spec"
plutil -insert ThrottleInterval -integer 8 "$spec"
plutil -insert StandardErrorPath -string "$home/companion.log" "$spec"
plutil -lint "$spec"
if launchctl print "$job" >/dev/null 2>&1; then
  launchctl bootout "$job"
elif lsof -nP -iTCP:8766 -sTCP:LISTEN >/dev/null; then
  echo 'Port 8766 is in use. Stop the development server and retry.' >&2
  exit 1
fi
mv "$spec" "$plist"
rm -rf "$home/previous"
if [[ -d "$home/current" ]]; then mv "$home/current" "$home/previous"; fi
mv "$stage" "$home/current"
# bootout may still be releasing the label while the old process exits.
for ((i=0; i<20; i++)); do
  if launchctl bootstrap "$domain" "$plist" 2>"$home/bootstrap.log"; then
    rm -f "$home/bootstrap.log"
    break
  fi
  sleep 0.25
done
if ! launchctl print "$job" >/dev/null 2>&1; then
  cat "$home/bootstrap.log" >&2
  exit 1
fi
for ((i=0; i<50; i++)); do
  if curl --noproxy '*' -fs http://127.0.0.1:8766/health | grep -q '"service":"idep-live"'; then
    echo 'Live Sketch ready on http://127.0.0.1:8766/'
    rm -rf "$home/previous"
    exit
  fi
  sleep 0.25
done
echo "Check $home/companion.log" >&2
exit 1
