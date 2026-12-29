# Beat the Line on Apple TV

The Apple TV app: it runs the game on the TV screen, and guests keep joining on their phones' browsers.

- **No Mac needed here.** There is no Xcode project in the repo: `project.yml` describes it, and
  [XcodeGen](https://github.com/yonaskolb/XcodeGen) makes it on one of GitHub's Macs
  (`.github/workflows/tvos.yml`).
- **Each push to the `tvos` branch that changes `tvos/`** builds the app with the newest Xcode, runs it on a simulated Apple TV, and
  keeps a screenshot on the `tvos-screens` branch (one per kind of Mac). GitHub is often short of Macs, so a build
  can wait a while or be cancelled unstarted; re-run it from the Actions tab.
- **Next:** signing and TestFlight, so builds install on a real Apple TV. That step needs an App Store Connect API
  key, kept in the repository's GitHub secrets, never in the code.
