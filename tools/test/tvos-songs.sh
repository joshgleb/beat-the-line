#!/bin/bash
# Loads real games the way the Apple TV app does (lrclib's synced lyrics + Apple's catalog), in every category,
# then looks up every victory song. Needs Swift 5.9+ and the web beta's Apple Music developer token:
#   AM_TOKEN=<token> tools/test/tvos-songs.sh [rounds]      (ONLY=main-2 or ONLY=wins runs one part)
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -n "${AM_TOKEN:-}" ] || { echo "set AM_TOKEN to the Apple Music developer token (it isn't kept in the repo)"; exit 2; }
T=$(mktemp -d)
node tools/make-tvos-data.js "$T/data.json"
(cd tvos && swift build -c release --product SongCheck --scratch-path "$T/build" 2>&1 | tail -3)
"$T/build/release/SongCheck" "$T/data.json" "$@"
