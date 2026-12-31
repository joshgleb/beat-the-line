#!/bin/bash
# Real phones play a whole game against the Apple TV app's own game and link code, on a Mac (any Mac: no simulator).
# HostCheck hosts (the app's core, PeerHost and WebRTC.swift, without the screens); ci/phones.js joins it from
# headless Chrome on the phone page, through PeerJS's real server, and plays. One whole game per phone page given.
#   tvos/ci/hostcheck.sh <data.json> <output folder> <phone page url> [more urls]     (needs node with playwright)
set -euo pipefail
DATA=$1 ROOT=$2; shift 2
cd "$(dirname "$0")/.."
mkdir -p "$ROOT"
W=$(mktemp -d)
mkdir -p "$W/Sources/HostCheck"
cp Sources/Core/*.swift Sources/App/WebRTC.swift Tests/HostCheck/main.swift "$W/Sources/HostCheck/"
cp ci/hostcheck/Package.swift "$W/"
swift build -c release --package-path "$W" > "$ROOT/build.log" 2>&1 || { grep -E "error:" "$ROOT/build.log" | sort -u | head -60; tail -30 "$ROOT/build.log"; exit 1; }
FAILED=""
for URL in "$@"; do
  OUT="$ROOT/$(echo "$URL" | sed -E 's#^https?://##; s#[^A-Za-z0-9]+#-#g; s#-+$##')"
  mkdir -p "$OUT"
  echo "=== $URL"
  CODE="H$(printf '%03d' $((RANDOM % 1000)) | tr 0-9 A-HJK)"
  "$W/.build/release/HostCheck" "$DATA" "$CODE" 5 > "$OUT/host.log" 2>&1 &
  HP=$!
  for i in $(seq 1 60); do grep -q '^READY ' "$OUT/host.log" && break; kill -0 $HP 2>/dev/null || break; sleep 1; done
  CODE=$(grep '^READY ' "$OUT/host.log" | head -1 | awk '{print $2}' || true)
  if [ -z "$CODE" ]; then echo "the host never got a code"; cat "$OUT/host.log"; kill $HP 2>/dev/null || true; FAILED="$FAILED $URL"; continue; fi
  echo "host ready with code $CODE"
  OUT="$OUT" node ci/phones.js "$CODE" "$URL" 2 > "$OUT/phones.log" 2>&1 && PR=0 || PR=$?
  wait $HP && HR=0 || HR=$?
  echo "--- phones:"; cat "$OUT/phones.log"
  echo "--- host:"; cat "$OUT/host.log"
  [ $PR = 0 ] || echo "the phones' checks failed on $URL"
  [ $HR = 0 ] || echo "the host's checks failed on $URL"
  { [ $PR = 0 ] && [ $HR = 0 ]; } || FAILED="$FAILED $URL"
done
[ -z "$FAILED" ] || { echo "FAILED on:$FAILED"; exit 1; }
echo "all phone pages passed"
