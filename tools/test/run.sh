#!/usr/bin/env bash
# Runs one of the browser tests from a scratch folder (screenshots go to <scratch>/vis, never into the repo).
#   tools/test/run.sh <test> [NAME=value ...]      e.g.  tools/test/run.sh vis PORT=8981 NOTCH=1 MANY=1
# Needs Node and Playwright with Chromium. Scratch folder: $BTL_TEST_OUT, else $TMPDIR/btl-test.
set -e
here="$(cd "$(dirname "$0")" && pwd)"; t="${1:?which test? see tools/test/README.md}"; shift
work="${BTL_TEST_OUT:-${TMPDIR:-/tmp}/btl-test}"; mkdir -p "$work/vis"; cd "$work"
case "$t" in
  vis|test4|e2e-prev|e2e-final|e2e-apple|live) script="$here/$t.js" ;;
  tap) cat "$here/tapbase.js" "$here/tap.js" > tap-run.js; script="$work/tap-run.js" ;;
  introcheck|victorycheck|party|memcheck) cat "$here/tapbase.js" "$here/$t.js" > "$t-run.js"; script="$work/$t-run.js" ;;
  lyr|rostercheck|buildcheck|swipecheck|e2e-round|flowcheck) cat "$here/lyrbase.js" "$here/$t.js" > "$t-run.js"; script="$work/$t-run.js" ;;
  *) echo "unknown test: $t (see tools/test/README.md)"; exit 1 ;;
esac
exec env BTL_TEST_DIR="$here" "$@" node "$script"
