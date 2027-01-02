---
name: btl-design
description: Beat the Line's approved visual and motion direction. Use it before changing anything players see in Beat the Line: screens, styles, animation, artwork, characters, sounds, the picker, the reveal or the podium. It takes precedence over generic design guidance.
---

# Beat the Line design standards

The game should feel like a premium televised music show: cinematic, editorial, like professionally produced album art. It should not look like a generic web app or a neon arcade.

## Artwork (approved; don't replace without the owner's agreement)
- **Characters:** exactly 12, in `art/roster.js`, in this order:
  1. Boy Band Singer
  2. Party Dancer
  3. DJ
  4. Cowboy
  5. Pop Star
  6. Girl Power
  7. Grunge Rocker
  8. Diva
  9. Hair Metal Rocker
  10. Disco King
  11. Country Queen
  12. Punk Rebel

  Each has one painted 384×512 WebP portrait in `art/c/`, the same in every category, and a kid version in `art/ck/` (same ID, same look as a kid) that Kids games show. Never add category variants, cartoon avatars, emoji faces or generated stand-ins. A player who hasn't picked shows the "?" card.
- **Stage backgrounds:** each category has its own in `art/bg/`, in a sideways and an upright (`-up`) version, plus the lightning, final and winner moments. `art.js` crossfades between them.
- **Making the art files:** `tools/make-art.py` builds them from the masters. Portraits are copied unchanged; backgrounds are resized.
- **In the interface:** show portraits through `ART.img()` or `LOOK.card/thumb`, cropped high enough that hats, hair and faces stay in view (`object-position: 50% 8%`). Labels, outlines and controls are drawn by the page, never baked into the art.

## Colour and type
- **Base tokens** (`stage.css :root`): `--bg #100e19`, `--surface`, `--line #ffffff1a`, `--ink #f8f7ff`, `--muted #aaa5bd`, `--gold #ffd894`, `--gold-hi #ffe7aa`.
- **Category colours:** each category (`body[data-theme]`: main, eighties, club, rock, screen, xmas, kids) sets `--accent`, `--second`, `--glow` and `--hot`. New UI takes its colours from these variables, never hard-coded hex.
- **Gold means winning:** the leader, the podium, the final round. Keep it for those.
- **Right and wrong:** `--right` (green) and `--wrong` (red), the same in every category, for the reveal's ✓/✗ badges, row tints and points. Plain meaning beats the category colours there.
- **Type:** Inter, hosted with the app. "BTL Display" (900 italic) is for headlines, answers, scores and names on brush bands. "BTL Text" (500–800) is for everything else. Use tabular numbers for scores, and few sizes: let the hierarchy come from weight and space.
- **Ending:** the first-version palette (hot pink buttons, lime, cyan glows, neon confetti) is being phased out. Don't add more of it; prefer each category's accent and gold, and ivory (`#fff6e0`) for highlights.

## Motion
- **The opening (Apple copy, `intro.js`):** beat-timed to the song (137 BPM, `--b` is one beat); the pictures follow the song's real position. Skippable, each time the app is opened (not on a reload), never for QR joins, tests or reduced motion.
- **Purpose:** every animation helps tell the moment (who answered, what the line was, who moved up, who won) or confirms a tap. No decoration loops on content.
- **Durations:** taps 100–200 ms; screen fades about 350 ms; entrances 350–700 ms with a slight overshoot (`cubic-bezier(.2,.8,.2,1.2)` family).
- **Big moments are short sequences that never block the host:**
  - **Reveal** (about 2.5 s): "Time's up!", then the answer stamps in, then right and wrong run row by row in last round's order, then the rows slide to their new places. After the final round the rows stay in place with no totals, places or leader (TV and phones): nothing gives the winner away before the podium (the owner's request).
  - **Podium** (a slow build, the owner's request: about 5 s for 3 players, 9 s for 7): everyone below the stands comes up one at a time from last place, then 3rd, then 2nd, a breath with a drum roll, then the winner. The winner's victory song, and its "Ana's victory song" label, start only with the winner. (Apple TV app; the web TV still runs the short version.)
  - **Final round card** (Apple TV, about 4 s, on the gold horizon as the Final Countdown plays): "Final round" rises out of the horizon's bright point, small to big (the point flashes as it leaves), "Double points" stamps in, "Everything to play for." fades up, then the scores, the song and Start round. Start round has the remote throughout, so a click or ⏯ starts the round at any point.
  - **Lightning round:** when bets close, "Bets are in! Here comes the question…" for 2 s with no buttons on the phones (a late bet tap must never land on an answer); then the question and its own clock. Don't wait (and ⏯) is ignored for the question's first 2 s, and the phones ignore answer taps for 0.7 s after they appear.
  - The host can always skip: tap the screen, or press Next round or a button.
  - The phones wait for the TV (`game.hold` and `suspense` in the state) so nothing is spoiled.
- **Speed:** animate only `transform`, `translate`, `opacity` and colour, so it stays smooth on the mirrored phone. No new blur or backdrop-filter, and no layout-changing animation.
- **Reduced motion:** honour `prefers-reduced-motion`; build-ups jump straight to the end.
- **Confetti:** sits behind words and buttons (`z-index:-1`), mostly gold and ivory with a touch of the category colour. Christmas confetti is snow.

## Sound and touch
- Sounds are short, quiet and original, made in code (`tone()` in common.js) unless the owner supplies licensed audio. They sit under the music and never replace it.
- Vibration works on Android only (iPhones ignore `navigator.vibrate`). Never rely on it to carry information.

## Never
- Generic gaming graphics, stock photos, logos or real people's likenesses, laser-crowd imagery.
- Unnecessary gradients, neon glows, frosted-glass cards everywhere, emoji as decoration, repeated generic AI-looking patterns.
- Loading screens or intros that stand between players and the game. Anything optional must be skippable from its first frame.
- Text over busy art without a dim or panel behind it.

## Before calling a visual change done
1. It works on every TV size in CLAUDE.md, sideways and upright, with 2 and 8 players, in a kids game, and in the Apple Music copy.
2. `tools/test/run.sh vis …` (the release set in `tools/test/README.md`) passes with no new flags.
3. You looked at the screenshots yourself: nothing cut off, nothing overlapping, nothing spoiled early.
4. It still feels fast: the host can move on at every step.
