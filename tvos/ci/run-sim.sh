#!/bin/bash
# Runs the Apple TV app in a simulated Apple TV, playing a whole game by itself (pretend players, made-up rounds),
# and takes a screenshot at each big moment the app asks for (see Autohost in BeatTheLineApp.swift).
#   tvos/ci/run-sim.sh <app bundle> <bundle id> <output folder> [extra launch arguments]
# With PHONES_URL and CODE set, real phones join too: headless Chrome on the phone page (ci/phones.js).
set -euo pipefail
APP=$1 ID=$2 OUT=$3; shift 3
mkdir -p "$OUT"
RT=$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; r=[x for x in json.load(sys.stdin)["runtimes"] if x["platform"]=="tvOS" and x["isAvailable"]]; print(r[-1]["identifier"])')
DT=$(xcrun simctl list devicetypes -j | python3 -c 'import json,sys; d=[x for x in json.load(sys.stdin)["devicetypes"] if x["name"].startswith("Apple TV 4K")]; print(d[-1]["identifier"])')
echo "runtime $RT, device $DT"
UDID=$(xcrun simctl create "Beat the Line TV" "$DT" "$RT")
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
xcrun simctl launch --terminate-running-process --stdout="$OUT/app.log" --stderr="$OUT/app.log" "$UDID" "$ID" -demo "$@"
SHOTS="$(xcrun simctl get_app_container "$UDID" "$ID" data)/Documents/shots"
PH=""
if [ -n "${PHONES_URL:-}" ]; then
  sleep 8 # the app signs in to PeerJS first
  OUT="$OUT" node "$(dirname "$0")/phones.js" "$CODE" "$PHONES_URL" 2 > "$OUT/phones.log" 2>&1 &
  PH=$!
fi
echo "waiting for the app's screenshot requests in $SHOTS"
END=$((SECONDS + 600)); DONE=0
while [ $SECONDS -lt $END ] && [ $DONE = 0 ]; do
  for w in "$SHOTS"/*.want; do
    [ -e "$w" ] || continue
    n=$(basename "$w" .want)
    [ -e "$SHOTS/$n.done" ] && continue
    xcrun simctl io "$UDID" screenshot --type=png "$OUT/$n.png" >/dev/null 2>&1 || true
    sips -s format jpeg -s formatOptions 82 "$OUT/$n.png" --out "$OUT/$n.jpg" >/dev/null 2>&1 && rm -f "$OUT/$n.png"
    touch "$SHOTS/$n.done"
    echo "screenshot $n at ${SECONDS}s"
    case $n in *-done) DONE=1;; esac
  done
  sleep 0.3
done
rm -f "$OUT"/*-done.jpg
ls "$OUT"
[ $DONE = 1 ] || { echo "the game didn't reach the end in time"; tail -50 "$OUT/app.log" || true; [ -n "$PH" ] && { kill $PH 2>/dev/null; cat "$OUT/phones.log"; }; exit 1; }
if [ -n "$PH" ]; then
  wait $PH && R=0 || R=$?
  echo "--- phones:"; cat "$OUT/phones.log"
  [ $R = 0 ] || { echo "the phones' checks failed"; exit 1; }
fi
