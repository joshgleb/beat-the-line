#!/bin/bash
# Records a review video of a set's lights (the Pop-Punk trial): a short game played by itself on the simulated Apple
# TV that ci/run-sim.sh left running (Autohost's -clip mode), from picking the music to the podium.
#   tvos/ci/record-clip.sh <app bundle> <bundle id> <output .mp4> [category, default punk]
# The simulator's video has no sound, and an Intel Mac's simulator draws fewer frames than a real Apple TV.
set -euo pipefail
APP=$1 ID=$2 OUT=$3 CAT=${4:-punk}
mkdir -p "$(dirname "$OUT")"
UDID=$(xcrun simctl list devices booted -j | python3 -c 'import json,sys; d=[x for l in json.load(sys.stdin)["devices"].values() for x in l if x["state"]=="Booted"]; print(d[0]["udid"] if d else "")')
if [ -z "$UDID" ]; then
  RT=$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; r=[x for x in json.load(sys.stdin)["runtimes"] if x["platform"]=="tvOS" and x["isAvailable"]]; print(r[-1]["identifier"])')
  DT=$(xcrun simctl list devicetypes -j | python3 -c 'import json,sys; d=[x for x in json.load(sys.stdin)["devicetypes"] if x["name"].startswith("Apple TV 4K")]; print(d[-1]["identifier"])')
  UDID=$(xcrun simctl create "Beat the Line TV" "$DT" "$RT")
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b >/dev/null
fi
# a fresh start: nothing kept from the last game (its music, its players)
xcrun simctl terminate "$UDID" "$ID" 2>/dev/null || true
xcrun simctl uninstall "$UDID" "$ID" 2>/dev/null || true
xcrun simctl install "$UDID" "$APP"
RAW="$(dirname "$OUT")/raw-$$.mp4"
# The recording stops (and its file is written) on Ctrl-C (SIGINT). simctl itself, not xcrun (which would take the
# signal and leave simctl recording), in its own process group (job control on: a script's background commands
# otherwise ignore Ctrl-C).
# An Apple TV's screen is the simulator's "external" display; the recorder says "Recording started" once it has it.
SIMCTL=$(xcrun -f simctl)
REC=""
for DISP in external internal; do
  set -m
  "$SIMCTL" io "$UDID" recordVideo --codec=h264 --display=$DISP --force "$RAW" > "$OUT.rec.log" 2>&1 &
  REC=$!
  set +m
  for _ in $(seq 1 10); do grep -qi "started" "$OUT.rec.log" && break; kill -0 $REC 2>/dev/null || break; sleep 1; done
  if grep -qi "started" "$OUT.rec.log"; then echo "recording the $DISP display"; break; fi
  echo "the $DISP display didn't record:"; cat "$OUT.rec.log"
  kill -INT -- -$REC 2>/dev/null || kill -TERM $REC 2>/dev/null || true; sleep 1; REC=""
done
[ -n "$REC" ] || exit 1
CODE="Z$(printf '%03d' $((RANDOM % 1000)) | tr 0-9 A-HJK)"
xcrun simctl launch --terminate-running-process --stdout="$OUT.log" --stderr="$OUT.log" "$UDID" "$ID" -demo -pretend 5 -autohost 5 -cat "$CAT" -clip 1 -code "$CODE"
DONE="$(xcrun simctl get_app_container "$UDID" "$ID" data)/Documents/shots/clip-done"
END=$((SECONDS + 240))
while [ $SECONDS -lt $END ] && [ ! -e "$DONE" ]; do sleep 1; done
[ -e "$DONE" ] && echo "the game reached the podium at ${SECONDS}s" || echo "the game didn't reach the podium in time: keeping what was recorded"
sleep 1
kill -INT -- -$REC 2>/dev/null || kill -INT $REC 2>/dev/null || true
for _ in $(seq 1 30); do kill -0 $REC 2>/dev/null || break; sleep 1; done # it finishes writing the file
kill -0 $REC 2>/dev/null && { echo "the recorder didn't stop: ending it"; kill -TERM -- -$REC 2>/dev/null || true; sleep 2; }
echo "--- the recorder said:"; cat "$OUT.rec.log"
[ -s "$RAW" ] || { echo "no video was written"; exit 1; }
xcrun simctl terminate "$UDID" "$ID" 2>/dev/null || true
# smaller, to keep and to send: 1280 wide
if command -v ffmpeg >/dev/null; then
  ffmpeg -loglevel error -y -i "$RAW" -vf "scale=1280:-2,fps=30" -c:v libx264 -preset veryfast -crf 27 -pix_fmt yuv420p -movflags +faststart -an "$OUT" && rm -f "$RAW"
elif avconvert --preset Preset1280x720 --source "$RAW" --output "$OUT" --replace >/dev/null 2>&1; then
  rm -f "$RAW"
else
  mv "$RAW" "$OUT"
fi
ls -l "$OUT"
