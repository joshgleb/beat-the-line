# Beat the Line on Apple TV

The Apple TV app hosts the game on the TV. Guests still join on their phones' browsers (the web game's phone page,
by QR code or the 4-letter code), and the songs play through the Apple TV's own Apple Music.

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
  bundled from `art/`, and the fonts are the game's Inter, converted to TTF.
- **Icon and Top Shelf images** (`Resources/Assets.xcassets`) are made from the stage art and the title type by
  `tools/make-tvos-icons.py`.

## Checks
- **`tools/test/tvos-core.sh`**, on any computer with Swift. It checks the core against the web game's own code:
  - about 12,000 answer judgments
  - where the line falls in about 280 lyric sheets
  - PeerJS's message bytes

  Then it plays whole games with pretend phones in four setups: grown-ups, multiple choice, kids and Christmas.
- **No Mac needed.** There is no Xcode project in the repo. `project.yml` describes it, and
  [XcodeGen](https://github.com/yonaskolb/XcodeGen) makes it on one of GitHub's Macs (`.github/workflows/tvos.yml`).
  Each push to the `tvos` branch:
  1. runs the core check on Linux, including a real sign-in to PeerJS's server
  2. builds the app for a real Apple TV
  3. plays a whole game in the Apple TV simulator with 7 pretend players (`-demo -pretend 7 -autohost 7`)
  4. has real phones play a whole game against the app's own game and link code (`ci/hostcheck.sh`):
     `Tests/HostCheck` hosts like the app does (the core, `PeerHost` and `WebRTC.swift`, without the screens), and
     `ci/phones.js` joins it from headless Chrome on the phone page, through PeerJS's real server
  5. keeps screenshots of each big moment on the `tvos-screens` branch, one folder per kind of Mac

  Intel Macs can't run WebRTC in the Apple TV simulator, so there the simulator runs `BeatTheLineLook`: the same
  screens, without phone links. The phone links are checked by step 4 instead.
- **GitHub is often short of Apple-silicon Macs**, so pushes use an Intel Mac. Starting the workflow by hand from the
  Actions tab also runs an Apple-silicon Mac, where 2 real phones join the app itself in the simulator.

## Next
Signing and TestFlight, so builds install on a real Apple TV. That step needs an App Store Connect API key, kept in
the repository's GitHub secrets, never in the code.
