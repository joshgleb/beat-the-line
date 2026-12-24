# Browser tests

These tests play real games in Chromium against a local copy of the site. Stand-in YouTube, Apple Music, lyrics and search services keep them offline and repeatable. Each test prints a line per check. Screenshots go to a scratch folder, never into the repo.

```
tools/test/run.sh <test> [NAME=value ...]
```

**Before every release, run them all:** `tools/test/checkall.sh` (about 15 minutes). It runs the opening on its own, then the party in every mode and category, the join steps, characters, victory song, tap rules and photos of every screen. It prints PASS or FAIL per check.

The tests need Node and Playwright with Chromium. The scratch folder is `$BTL_TEST_OUT`, or `$TMPDIR/btl-test` if that isn't set. Screenshots land in its `vis/` folder. Give each run its own `PORT` when you run several at once.

| Test | What it plays and checks |
|---|---|
| `party` | **The whole party, start to finish (Apple copy).** The opening with its music, then the host and three guests join step by step, then a whole game. Every round's song must really start from the right place, on a stand-in that acts like an iPhone and only starts a song from a tap. The reveal must name the answer and mark right and wrong on the TV and the phones. Then the lightning round, the winner's own victory song, Play again and Back to lobby, with no page errors. `KIDS=1`, `CAT=main\|club\|eighties\|rock\|screen\|xmas`, `TYPE=1` (typed answers), `ROUNDS=10`, `UP=1` (upright TV), `NOINTRO=1`. |
| `vis` | A full 5-round game, from home to the podium, with a lightning round. It photographs every screen on the TV and a phone, and flags text that is cut off, overlapping or off the screen. |
| `test4` | A full game's logic: answers, Fix a mistake, reports, music, the victory song. `BLOCKEND=1` checks the tap prompt when the phone blocks the victory song. |
| `tap` | The Apple Music copy on a stand-in iPhone: the songs wait for a tap and start from the right place. Run it with `FAKEMK=fakemk-ios.js END=1 MK='{"slowQueue":2500,"block":1,"playDelay":900}'`. Add `INTRO=1` to go through the opening first (its music must leave Apple's player untouched), and `KIDS=1` for a Kids game. |
| `introcheck` | The opening (Apple copy): Apple's 30-second preview played by the browser, never by MusicKit; the pictures on the beat; the music playing on at half volume under the home screen and lobby, and stopping when a game starts; slow, failed, muted, skipped and each-visit paths. Run it on its own: under heavy load the sound starts late and the beat check (a stopwatch from the tap) can fail while the pictures still follow the sound. |
| `buildcheck` | The reveal build-up and the podium build, frame by frame. Phones must wait for the TV, a tap must skip, and Next round must leave nothing behind. |
| `rostercheck` | The 12 characters, the swipeable picker, the step-by-step join, saves from older versions, category switching and rejoining. `PH=430x932` sets the phone size; add `BETA=1 SUB=/beta/` for the Apple copy. |
| `flowcheck` | Walks the join steps as the host (on the TV) and as a new player, one screenshot per step: name → character → victory song → I'm ready, with the phone's status line and the TV lineup (Picking… / Ready). Add `BETA=1` for the Apple copy. |
| `swipecheck` | Picker arrows, dots and real finger swipes. |
| `lyr` | Lyric line sizes on the TV. |
| `e2e-round` | One full round and the podium on the deployed preview, with the real connection between TV and phone. Only YouTube and lyrics use stand-ins. Set `BASE` to test another copy. |
| `e2e-final`, `e2e-prev` | A real join over the internet against the deployed preview, or the live site with `BASE=https://joshgleb.github.io/beat-the-line/`. |
| `live` | The live pages load with the right version and no errors. |
| `memcheck` | **The opening's picture memory**, moment by moment, at iPhone resolution. When an iPhone runs short of memory, iOS shuts down the helper that plays every sound, so the music dies. That's what cut the opening's song at the hand-off when all 12 cuts stayed in the page (about 600 MB). `LIMIT=300` fails above 300 MB; `LIST=1` names what holds it. |
| `e2e-apple` | **After publishing:** the deployed Apple copy with nothing stood in. Apple's real preview plays for the opening, a phone joins over the real internet connection step by step, and the TV shows it ready. `BASE=` the copy to test (default: the preview's Apple copy). |

## Screen sizes

Each test takes one size per run. Defaults: the TV is a sideways phone at 852×393 and phones are 390×844.

| Setting | Size |
|---|---|
| `WH=805x362` | Safari sideways, with its bars |
| `WH=667x375` | iPhone SE sideways |
| `MAX=1` | Pro Max sideways, 932×430 |
| `PORTRAIT=1` | TV held upright |
| `NOTCH=1` | Adds a camera notch |

## Other settings

- `MANY=1`: 8 players
- `KIDS=1`: a kids game
- `MC=1`: pick-from-four answers
- `BETA=1`: the Apple Music copy
- `CAT=<category>`: one of `main`, `eighties`, `club`, `rock`, `screen`, `xmas`
- `CHAROFF=n`: changes which characters the phones pick

## Before a release

Run all of these and expect no errors.

- `vis` with:
  - `NOTCH=1 MANY=1`
  - `BETA=1 MC=1 WH=805x362 CAT=rock`
  - `PORTRAIT=1 MANY=1`
  - `KIDS=1 MAX=1`
  - `WH=375x667 CAT=xmas`
- `test4`, then `test4 KIDS=1`, then `test4 BLOCKEND=1`
- `tap` (with the settings above)
- `buildcheck`
- `rostercheck`

Expected flag: with 8 players on an upright TV, the final score list scrolls. That shows up as `tv-6-end` CLIPPED. It is not a bug.

After publishing, run `e2e-final` against the real site.

`sheet.py out.png <columns> <width> a.png b.png …` puts screenshots side by side for review.
