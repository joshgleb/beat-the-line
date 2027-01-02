# Beat the Line on Apple TV

The Apple TV app hosts the game on the TV. Guests still join on their phones' browsers (the web game's phone page,
by QR code or the 4-letter code), and the songs play through the Apple TV's own Apple Music.

**Guests' phone page:** the QR code opens the preview's Apple copy, `/beat-the-line/next/beta/?join=CODE`
(`joinBase` in `tools/make-tvos-data.js`). That is the phone page the app was made with: it holds each guest's result
back while the TV builds up the reveal and the podium. The live `/beta/` page (v35) also joins and plays, but shows
results on the phones straight away, and on a first visit it reloads itself a few seconds in, wiping the name a new
guest is typing (fixed in v45). Change `joinBase` to `/beta/` once the live game has the same phone page.

## How it fits together
- **`Sources/Core/`: the game itself.** It uses only Foundation, so it also builds and runs on Linux.
  - `Game.swift` and `GamePlay.swift` port the web game's `tv.js`: the lobby, rounds, scoring, the reveal build-up, the
    lightning round, the podium and the victory songs.
  - `Answers.swift` judges answers like `common.js`.
  - `Lyrics.swift` finds the line in synced lyrics (lrclib.net).
  - `Catalog.swift` picks the Apple Music recording that matches the lyrics' timing.
  - `PeerHost.swift` and `BinaryPack.swift` speak PeerJS 1.5.5, the same as `net.js`, so the phone page needs no
    changes.
- **`Sources/App/`: the Apple TV parts.**
  - The SwiftUI screens, driven by the Siri Remote.
  - The phones' WebRTC links (LiveKit's build of Google's WebRTC).
  - Apple Music playback and search (MusicKit signs the requests, so no developer token is kept in the app).
  - The game's sounds, made in code like `tone()`.
- **Content comes from the web game.** `tools/make-tvos-data.js` writes `Resources/data.json` from `songs*.js`,
  `trivia.js`, `art/roster.js` and `looks.js` at build time, so both versions ask the same questions. The artwork is
  bundled from `art/`, and the fonts are the game's Inter, converted to TTF. Each music tile on the "Pick your
  music" step has its own lettering (`Resources/Fonts/themes`, open-licence fonts from Google Fonts, licences beside
  them).
- **Before a game, three steps** (`SetupViews.swift`, then `LobbyView.swift`): who's playing, the music, then the
  join screen with the code, players, settings and Start game. The songs are found in the background while people
  join (and during the podium, for Play again), so Start game goes straight to Round 1. Menu goes back a step.
- **Icon and Top Shelf images** (`Resources/Assets.xcassets`) are made from the stage art and the title type by
  `tools/make-tvos-icons.py`.

## Checks
- **`tools/test/tvos-core.sh`**, on any computer with Swift. It checks the core against the web game's own code:
  - about 12,000 answer judgments
  - where the line falls in about 280 lyric sheets
  - PeerJS's message bytes

  Then it plays whole games with pretend phones in four setups: grown-ups, multiple choice, kids and Christmas.
- **`tools/test/tvos-songs.sh`**, on any computer with Swift and the web beta's Apple Music developer token in
  `AM_TOKEN` (it isn't kept in the repo). The app's own code loads a real 10-song game from lrclib and Apple's catalog
  in every category and level, as the Apple TV does before a game, then looks up all 72 victory songs and the music for
  every lightning-round question (`ONLY=lightning` runs just that part).
- **No Mac needed.** There is no Xcode project in the repo. `project.yml` describes it, and
  [XcodeGen](https://github.com/yonaskolb/XcodeGen) makes it on one of GitHub's Macs (`.github/workflows/tvos.yml`).
  Each push to the `tvos` branch:
  1. runs the core check on Linux, including a real sign-in to PeerJS's server
  2. builds the app for a real Apple TV
  3. plays a whole game in the Apple TV simulator with 7 pretend players (`-demo -pretend 7 -autohost 7`)
  4. has real phones play a whole game against the app's own game and link code (`ci/hostcheck.sh`):
     `Tests/HostCheck` hosts like the app does (the core, `PeerHost` and `WebRTC.swift`, without the screens), and
     `ci/phones.js` joins it from headless Chrome through PeerJS's real server. One game on each of two phone
     pages: this checkout's, and the one the QR code opens (online)
  5. keeps screenshots of each big moment on the `tvos-screens` branch, one folder per kind of Mac
  6. when the commit's message says `[clip]` (or the workflow is started by hand with **clip** ticked), records a
     review video of the Pop-Punk stage lights (`ci/record-clip.sh`, the app's `-clip` mode: a short game from picking
     the music to the podium), kept with the screenshots as `clips/punk-lights.mp4`. No sound: the simulator records none

  Intel Macs can't run WebRTC in the Apple TV simulator, so there the simulator runs `BeatTheLineLook`: the same
  screens, without phone links. The phone links are checked by step 4 instead.
- **GitHub is often short of Apple-silicon Macs**, so pushes use an Intel Mac. Starting the workflow by hand from the
  Actions tab also runs an Apple-silicon Mac, where 2 real phones join the app itself in the simulator.

## TestFlight (installing on a real Apple TV)
The workflow's `testflight` job builds the app and uploads it to App Store Connect. Start it from the Actions tab:
**Apple TV app → Run workflow**, tick **testflight**. It archives unsigned, and the upload signs it with Apple's
cloud-managed distribution certificate through the App Store Connect API key, so there are no certificates to look
after and no Apple TV has to be registered. Set up once (all done):
1. **App ID** `io.github.joshgleb.beattheline` (developer.apple.com → Identifiers), with **MusicKit** ticked under
   App Services (the app's Apple Music requests are signed by MusicKit through this).
2. **The app in App Store Connect**: "Beat the Line: Party Game" (plain "Beat the Line" was taken on the store; the
   name under the icon on the Apple TV is still "Beat the Line"), tvOS, that bundle ID, SKU `beattheline`.
3. **An App Store Connect API key** with the Admin role (Users and Access → Integrations → Team Keys).
4. **Four repository secrets** (Settings → Secrets and variables → Actions): `ASC_KEY_ID`, `ASC_ISSUER_ID`,
   `ASC_KEY_P8` (the whole text of the downloaded .p8 file) and `APPLE_TEAM_ID`. They never go in the code.
5. **TestFlight group "Home"** (internal, automatic distribution), with the owner in it: every processed build
   goes to it.
6. **TestFlight** on the Apple TV, signed in with the same Apple account.

After the upload, the job waits while App Store Connect checks and processes the build (`ci/asc-wait.js`, which only
reads): it fails with Apple's reasons if the build is refused, and passes once the build is in testing for the Home
group, about 15 minutes after the upload. TestFlight on the Apple TV then offers the update.

The encryption questions were answered once, for build 13: *standard encryption algorithms* (WebRTC's DTLS), *not
distributed in France*. App Store Connect recorded that as no non-exempt encryption, so `project.yml` sets
`ITSAppUsesNonExemptEncryption` to NO and later builds skip the questions.

Apple refuses a build whose code can reach the camera or microphone without a purpose line in Info.plist; the
WebRTC library has that code, so `project.yml` carries both lines although the app never turns either on.
