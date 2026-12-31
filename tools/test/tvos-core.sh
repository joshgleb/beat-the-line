#!/bin/bash
# Checks the Apple TV app's game core against the web game (answer judging, lyrics timing, phone messages)
# and plays whole games with pretend phones. Needs Swift 5.9+ (any OS). Add --live to also sign in to PeerJS.
set -euo pipefail
cd "$(dirname "$0")/../.."
T=$(mktemp -d)
node tools/make-tvos-data.js "$T/data.json"
node tools/test/tvos-fixtures.js "$T/fixtures.json"
(cd tvos && swift build -c release --product CoreCheck --scratch-path "$T/build" 2>&1 | tail -3)
"$T/build/release/CoreCheck" "$T/data.json" "$T/fixtures.json" "$@"
