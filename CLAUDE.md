# Beat the Line: notes for Claude

Beat the Line is a party music game. A song plays, it stops just before a line, and players race to finish the lyric. The "TV device" hosts the game: usually an iPhone held sideways and mirrored to an Apple TV. Players join on their own phones by QR code or a 4-letter code.

It is a plain-JavaScript web app (PWA) with no build step, served by GitHub Pages.

## Where things live
- **Screens and app code:**
  - `index.html` holds every screen: home, lobby, round and end on the TV; join and game on the phone.
  - `tv.js` is the host: lobby, rounds, reveal build-up, lightning round, podium build, victory song.
  - `phone.js` is the player.
  - `common.js` has shared helpers, `APP_VERSION`, `tone()` sounds and the screen wake lock.
  - `net.js` handles PeerJS links. `?local=1` swaps in BroadcastChannel for tests.
- **Looks and art:**
  - `looks.js` draws player cards and thumbnails, and holds the victory songs (`WIN_SETS`, keyed by character id).
  - `art.js` + `art/roster.js` hold the 12 characters, the swipeable picker and the stage backgrounds.
  - `style.css` is layout; `stage.css` is the look (themes, motion). `sw.js` is the offline cache (network-first; artwork cache-first).
- **Content:** `songs*.js` is the question library (`songs-apple.js` is beta only), `videos.js` holds saved YouTube matches, and `trivia.js` has the lightning-round questions.
- **Generated, never edit by hand:**
  - `beta/` is the Apple Music copy, made by `tools/make-beta.js`.
  - `next/` (on `main` only) is the preview, made by `tools/make-next.js`.
  - `art/` is made by `tools/make-art.py` from the master artwork, which is not in the repo.
- **Tests:** `tools/test/` holds the browser tests; see its README.

## Branches and releases
- **Branches:** `redesign` is the work branch. `main` is what GitHub Pages serves: live at `/beat-the-line/`, Apple beta at `/beat-the-line/beta/`, preview at `/beat-the-line/next/` and `/next/beta/`.
- **Preview release:**
  1. Commit on `redesign`.
  2. Build the preview into a `main` worktree: `node tools/make-next.js <main-worktree>/next`.
  3. Commit only `next/` on `main` ("Preview: …"), then push both branches.
  4. **The Apple TV app's guests use the preview's phone page** (its QR code opens `/next/beta/?join=CODE`; the app
     is on the `tvos` branch, see `tvos/README.md`). A preview that changes what the phone sends or expects
     (`phone.js`, `net.js`, the state messages) must keep working with the app: the `tvos` workflow's host check
     plays a whole game against the online preview page, so run it after publishing.
- **Live release** (only when the owner says so):
  1. Bump `const V = "btl-vN"` in `sw.js` and `APP_VERSION` in `common.js`, keeping them equal.
  2. Run `node tools/make-beta.js`, then commit on `redesign`.
  3. Merge `redesign` into `main` and rebuild `next/`.
  4. Push both branches.
  5. Check that `/beat-the-line/sw.js` serves the new version, and run `tools/test/run.sh live`.
- **After every release,** post the links (live and beta, or preview and preview beta) with the version number.
- **Before every release (preview or live):** run `tools/test/checkall.sh` and fix every FAIL first. It plays the whole party, start to finish, in every mode and category. The owner has had to report the same problems more than once (songs not starting, the victory song, the opening's music, the join steps). Nothing ships until those checks pass.
- **Before every commit:** `! grep -rlE "AIza[S]y|BEGIN [P]RIVATE" . --exclude-dir=.git` (the brackets keep this file from matching itself). Keys never go in this repo; the YouTube key and the Apple signing key stay outside it.

## Rules that don't change
- **Characters:** exactly 12, from `art/roster.js`, with the IDs and order of the delivered `characters.json`. One portrait each, the same in every category; Kids games show each character's kid version (`art/ck/`, same IDs, the owner's request). No category variants, no cartoon avatars. Two players may pick the same character.
- **Questions:** original, short, simple and relatable. Never show the song name before a round.
- **TV first:**
  - sideways phones: 852×393, 932×430, about 805×362 in Safari, 667×375 on an SE
  - players' phones: 375×667 to 430×932 screens, but Safari's bars leave about 390×664 on an iPhone 14 and 375×553 on an SE.
    The phone's game screen fits that exactly and never scrolls or moves (the owner's rule); the character shrinks into the room left.
    `checkall.sh` checks every phone screen at those sizes (phones-*)
  - nothing cut off or overlapping; check with `tools/test` before calling anything done
- **iPhone audio:** it only starts from a tap. Music must start inside the host's tap, or the game shows a tap prompt (`needTap`). Never move a song's start out of the tap that triggers it.
- **iPhone memory:** each picture on screen, and each element mid-animation, is a full-size bitmap (3 pixels per point). When memory runs short, iOS shuts down the helper process that plays every sound, so Apple's songs and Web Audio stop together. Keep only what's on screen in the page; `tools/test/run.sh memcheck` measures it. The opening once held all 12 cuts for the whole intro (about 600 MB), and its music died at the hand-off.
- **The opening (`intro.js`, Apple copy) never uses MusicKit.** Its music is Apple's 30-second preview, played with Web Audio. MusicKit dropped the opening song about 10 s in and was then left unable to start the game's first song. MusicKit is for the game's songs only.
- **Accuracy over load speed.** No new runtime libraries without a strong reason; the browser's own features come first.
- **Look, motion and artwork:** follow the `btl-design` skill (`.claude/skills/btl-design/SKILL.md`). Never replace approved artwork without a reason the owner agrees to.
- **Scope:** don't rebuild working features, and don't add features just because they're possible.
