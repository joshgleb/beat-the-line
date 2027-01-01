#!/usr/bin/env bash
# Every check before a release, in one go: tools/test/checkall.sh
# The opening on its own first (it times the beat with a stopwatch), then batches of four in parallel:
# the whole party in every mode and category, the join steps, the characters, the victory song, the Apple tap rules,
# and photos of every screen sideways and upright. Prints one line per check and a summary; exits 1 if anything failed.
here="$(cd "$(dirname "$0")" && pwd)"
out="${BTL_TEST_OUT:-${TMPDIR:-/tmp}/btl-test}"; mkdir -p "$out"; export BTL_TEST_OUT="$out"
fails=0; port=9100; results=()
check() { # port, name, test, settings...
  local port="$1" name="$2" t="$3"; shift 3
  local log="$out.all-$name.txt"
  timeout 900 "$here/run.sh" "$t" PORT=$port "$@" > "$log" 2>&1; local code=$?
  local why=""
  case "$t" in
    vis) local flags; flags=$(grep -v ' OK$' "$log" | grep -o '^\(tv\|phone\)-[a-z0-9-]*' | sort -u | tr '\n' ' ')
         [ "$(grep -c PAGEERROR "$log")" -gt 0 ] && { code=1; why="page errors"; }
         # phones at the size Safari really shows (its bars take a third of an SE): every phone screen must fit, no scrolling
         [[ "$name" == phones-* ]] && echo "$flags" | grep -q 'phone-' && { code=1; why="$why phone screens scroll or are cut off:"; }
         why="$why $(grep -c '^\(tv\|phone\)-[a-z0-9-]* OK$' "$log") screens OK${flags:+, look at: $flags}" ;;
    flowcheck) grep -q "errors: none" "$log" || { code=1; why="$(grep 'errors:' "$log")"; } ;;
    rostercheck) grep -q "errors: none" "$log" || code=1 ;;
  esac
  [ $code -ne 0 ] && why="$why $(grep -m3 '^FAIL' "$log" | cut -c1-160 | tr '\n' ' ')"
  echo "$([ $code -eq 0 ] && echo PASS || echo FAIL)  $name ($(tail -1 "$log" | cut -c1-60))${why:+ |$why}"
  return $code
}
batch() { local pids=(); while [ $# -gt 0 ]; do port=$((port + 1)); eval "check $port $1" & pids+=($!); shift; done; for p in "${pids[@]}"; do wait "$p" || fails=$((fails + 1)); done; } # each test its own port

echo "== the opening (alone)"; check 9100 opening introcheck || fails=$((fails + 1))
check 9099 opening-memory memcheck LIMIT=300 || fails=$((fails + 1)) # an iPhone that runs short of memory stops every sound
echo "== the whole party"
batch "party-kids party KIDS=1" "party-90s party CAT=main" "party-xmas-typed party CAT=xmas TYPE=1" "party-club-upright party CAT=club UP=1"
batch "party-80s party CAT=eighties" "party-rock party CAT=rock" "party-tv-hits party CAT=screen" "party-country party CAT=country" "party-kids-10-rounds party KIDS=1 ROUNDS=10"
batch "party-hiphop party CAT=hiphop" "party-punk party CAT=punk" "party-onehit party CAT=onehit" "party-kids-pop party KIDS=1 CAT=kidspop"
batch "party-toons party CAT=toons" "party-kids-cartoons party KIDS=1 CAT=cartoons"
echo "== joining, characters, songs"
batch "join-steps flowcheck BETA=1" "characters rostercheck BETA=1 SUB=/beta/ PH=430x932" "victory-song victorycheck" "apple-taps tap FAKEMK=fakemk-ios.js END=1 INTRO=1 KIDS=1 MK='{\"slowQueue\":2500,\"block\":1,\"playDelay\":900}'"
echo "== every screen"
batch "screens-sideways vis V=all1 BETA=1" "screens-upright vis V=all2 BETA=1 PORTRAIT=1" "screens-8-players vis V=all3 BETA=1 MANY=1" "reveal-podium buildcheck"
batch "phones-iphone-kids vis V=all4 BETA=1 PORTRAIT=1 KIDS=1 PHONEWH=390x664" "phones-iphone vis V=all5 BETA=1 PORTRAIT=1 PHONEWH=390x664" "phones-se vis V=all6 BETA=1 PORTRAIT=1 PHONEWH=375x553"
echo
[ $fails -eq 0 ] && echo "ALL CHECKS PASSED" || echo "$fails CHECK(S) FAILED (logs: $out.all-*.txt)"
exit $([ $fails -eq 0 ] && echo 0 || echo 1)
