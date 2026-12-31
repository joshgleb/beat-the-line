#!/bin/bash
# Real phones play a whole game against the Apple TV app's own game and link code, on a Mac (any Mac: no simulator).
# HostCheck hosts (the app's core, PeerHost and WebRTC.swift, without the screens); ci/phones.js joins it from
# headless Chrome on the phone page, through PeerJS's real server, and plays.
#   tvos/ci/hostcheck.sh <data.json> <phone page url> <output folder>     (needs node with playwright)
set -euo pipefail
DATA=$1 URL=$2 OUT=$3
cd "$(dirname "$0")/.."
mkdir -p "$OUT"
W=$(mktemp -d)
mkdir -p "$W/Sources/HostCheck"
cp Sources/Core/*.swift Sources/App/WebRTC.swift Tests/HostCheck/main.swift "$W/Sources/HostCheck/"
cp ci/hostcheck/Package.swift "$W/"
swift build -c release --package-path "$W" > "$OUT/build.log" 2>&1 || { grep -E "error:" "$OUT/build.log" | sort -u | head -60; tail -30 "$OUT/build.log"; exit 1; }
CODE="H$(printf '%03d' $((RANDOM % 1000)) | tr 0-9 A-HJK)"
"$W/.build/release/HostCheck" "$DATA" "$CODE" 5 > "$OUT/host.log" 2>&1 &
HP=$!
for i in $(seq 1 60); do grep -q '^READY ' "$OUT/host.log" && break; kill -0 $HP 2>/dev/null || break; sleep 1; done
CODE=$(grep '^READY ' "$OUT/host.log" | head -1 | awk '{print $2}' || true)
[ -n "$CODE" ] || { echo "the host never got a code"; cat "$OUT/host.log"; kill $HP 2>/dev/null; exit 1; }
echo "host ready with code $CODE"
OUT="$OUT" node ci/phones.js "$CODE" "$URL" 2 > "$OUT/phones.log" 2>&1 && PR=0 || PR=$?
wait $HP && HR=0 || HR=$?
echo "--- phones:"; cat "$OUT/phones.log"
echo "--- host:"; cat "$OUT/host.log"
[ $PR = 0 ] || echo "the phones' checks failed"
[ $HR = 0 ] || echo "the host's checks failed"
[ $PR = 0 ] && [ $HR = 0 ]
