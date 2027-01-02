import SwiftUI
import UIKit

// Beat the Line on Apple TV: the TV hosts the game; guests play on their phones (the web game's phone page).
//
// Test options (GitHub's Macs run these in the simulator):
//   -demo           made-up rounds and a silent clock instead of Apple Music
//   -pretend N      N pretend players who answer by themselves
//   -autohost N     presses the host's buttons once N players have joined, and asks for screenshots
//   -code ABCD      the code phones use to join (otherwise last time's)
//   -nointro        no opening (with -autohost the opening is held at its big moments for screenshots, silently)

@main
struct BeatTheLineApp: App {
    @State private var model = AppModel()
    var body: some Scene {
        WindowGroup {
            if let game = model.game, let opening = model.opening {
                RootView().environment(game).environment(opening)
                    .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
            } else {
                Text(model.problem).font(.title2).padding(80)
            }
        }
    }
}

@MainActor @Observable final class AppModel {
    var game: Game?
    var opening: Opening?
    var problem = ""
    @ObservationIgnored var host: PeerHost?
    @ObservationIgnored var pretend: Pretend?
    @ObservationIgnored var autohost: Autohost?
    @ObservationIgnored var timer: Timer?

    init() {
        Fonts.register()
        let args = ProcessInfo.processInfo.arguments
        func arg(_ name: String) -> String? { args.firstIndex(of: name).flatMap { args.indices.contains($0 + 1) ? args[$0 + 1] : nil } }
        guard let url = Bundle.main.url(forResource: "data", withExtension: "json"), let data = try? Data(contentsOf: url), let content = try? Content.load(from: data) else {
            problem = "The game's question file is missing from this build."
            return
        }
        let demo = args.contains("-demo")
        let music: MusicControl = demo ? ClockMusic() : AppleMusicPlayer()
        let finder = AppleCatalog(storefront: { await AppleAPI.storefront() }, fetch: { try await AppleAPI.fetch($0) })
        let g = Game(content: content, music: music, sounds: Tones(previews: !demo), store: DeviceStore(), finder: finder, lyrics: LrclibLyrics())
        g.demo = demo
        g.calm = UIAccessibility.isReduceMotionEnabled
        game = g
        let o = Opening(test: args.contains("-autohost"))
        opening = o
        if !args.contains("-nointro") { o.start(content) }

        #if WEBRTC
        let h = PeerHost(factory: WebRTCFactory.shared)
        h.onReady = { [weak g] code in g?.codeReady(code) }
        h.onError = { [weak g] why in g?.netStatus = why == "unavailable-id" ? "Couldn't get a code. Check the internet connection." : "Can't reach the joining service (\(why)). Check the internet connection." }
        h.onLink = { [weak g] l in g?.connected(l) }
        h.onData = { [weak g] l, m in g?.received(m, from: l) }
        h.onClose = { [weak g] l in g?.disconnected(l) }
        h.start(preferred: arg("-code") ?? g.hostCode())
        host = h
        #else
        g.codeReady(arg("-code") ?? "TEST")
        g.netStatus = "This test build can't take phones (no WebRTC on this Mac)."
        #endif

        if let n = arg("-pretend").flatMap(Int.init) { pretend = Pretend(g, count: n) }
        if let n = arg("-autohost").flatMap(Int.init) { autohost = Autohost(g, opening: o, players: n, cat: arg("-cat") ?? "main", clip: arg("-clip") != nil) }
        // the round's clock, countdown and karaoke (the web game's requestAnimationFrame loop)
        timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 20, repeats: true) { [weak g] _ in MainActor.assumeIsolated { g?.tick() } }
        if !demo { Task { _ = await AppleMusicPlayer.authorize() } }
    }
}

struct RootView: View {
    @Environment(Game.self) var game
    @Environment(Opening.self) var opening
    @Environment(\.scenePhase) var scenePhase
    @State private var leaving = false
    @State private var away = false
    @FocusState private var mainFocus: Bool
    var inGame: Bool { game.screen != .lobby }
    /// what's on screen in a game: when it changes, the remote goes back to the screen's main button
    var stepKey: String { "\(game.screen)|\(String(describing: game.phase))|\(game.revealStep)|\(game.podiumStep)|\(game.cueing)|\(game.inBonus)|\(game.chatting)|\(game.betsIn)" }
    var body: some View {
        ZStack {
            Stage(theme: game.theme, moment: moment)
            HorizonFlash() // the final round's card: the horizon flashes as "Final round" leaves it
            Group {
                switch game.screen {
                case .lobby:
                    switch game.setup {
                    case .who: WhoView().transition(.opacity)
                    case .music: MusicView().transition(.opacity)
                    case .join: LobbyView().transition(.opacity)
                    }
                case .loading: LoadingView()
                case .round:
                    if game.inBonus { BonusView() } else { RoundView() }
                case .end: EndView()
                }
            }
            .transition(.opacity)
            .disabled(opening.showing || (leaving && inGame))
            .environment(\.mainFocus, inGame ? $mainFocus : nil)
            if (game.screen == .round || game.screen == .end) && !opening.showing { // loading has its own Cancel
                ExitButton { leaving = true }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(.top, 56).padding(.trailing, 90) // in line with "Round 1 of 20", above the scores
                    .transition(.opacity)
                    .disabled(leaving)
                    .opacity(FinalBuild.shared.building(game) ? 0 : 1) // the final round's card builds on an empty stage
                    .animation(.easeOut(duration: 0.45), value: FinalBuild.shared.building(game))
            }
            if leaving && inGame {
                LeaveBox { toStart in
                    leaving = false
                    if let toStart { game.exitGame(toStart: toStart) } else { backToMain() }
                }
                .transition(.opacity).zIndex(5)
            }
            if opening.showing { IntroView(opening: opening).transition(.opacity).zIndex(10) }
        }
        .onChange(of: stepKey) { _, _ in
            guard inGame, !leaving else { return }
            Task { @MainActor in try? await Task.sleep(nanoseconds: 150_000_000); mainFocus = true } // once the new screen is in
        }
        .animation(.easeInOut(duration: 0.35), value: game.screen)
        .animation(.easeInOut(duration: 0.3), value: game.setup)
        .preferredColorScheme(.dark)
        .onPlayPauseCommand { if opening.showing { opening.finish() } else if !leaving { primary() } }
        .onExitCommand(perform: exitAction)
        .onChange(of: game.screen) { _, s in if s != .lobby { opening.gameStarted() } }
        .onChange(of: scenePhase) { _, now in
            // opened again from the Home screen: the opening again, unless a party is already in the lobby or playing
            if now == .background { away = true }
            if now == .active && away {
                away = false
                if game.screen == .lobby && game.players.isEmpty { opening.start(game.content) }
            }
        }
        .animation(.easeInOut(duration: 0.2), value: leaving)
        .onChange(of: game.screen) { _, s in if s == .lobby { leaving = false } }
        .onChange(of: TestHooks.shared.leaving) { _, v in leaving = v }
    }
    /// Keep playing: the box closes and the remote goes back to the screen's main button (or Exit, when a song is playing).
    func backToMain() {
        Task { @MainActor in try? await Task.sleep(nanoseconds: 150_000_000); mainFocus = true }
    }
    /// Back on the remote: skips the opening; in a game, asks whether to leave it (as Exit does); in the lobby, a step back (join →
    /// music → who's playing), and from who's playing it leaves the app as usual.
    var exitAction: (() -> Void)? {
        if opening.showing { return { opening.finish() } }
        if game.screen == .lobby { return game.setup == .who ? nil : { game.stepBack() } }
        if leaving { return { leaving = false; backToMain() } } // Back again closes the box: keep playing
        return { leaving = true }
    }
    var moment: String? {
        if game.screen == .end { return "winner" }
        if game.inBonus { return "lightning" }
        if game.screen == .round && game.isDouble { return "final" }
        return nil
    }
    /// ⏯ on the remote: whatever the main button on screen does.
    func primary() {
        switch (game.screen, game.phase) {
        case (.lobby, _): if game.setup == .join { game.startGame() }
        case (.round, .ready?): if !game.cueing { game.startRound() }
        case (.round, .reveal?): game.revealStep == 3 ? game.nextRound() : game.skipBuildUp()
        case (.round, .bet?), (.round, .trivia?): game.skipWait()
        case (.round, .bonus?): game.nextRound()
        case (.end, _): game.podiumStep == 3 ? game.playAgain() : game.skipPodium()
        default: break
        }
    }
}

/// Pretend players for tests and screenshots: they join, answer, bet and pick by themselves.
@MainActor final class Pretend {
    let game: Game
    var links: [PhoneLink] = []
    var acted: Set<String> = []
    init(_ game: Game, count: Int) {
        self.game = game
        let names = ["Ana", "Ben", "Cy", "Dee", "Eli", "Fay", "Gus", "Hal"]
        for i in 0..<min(count, names.count) {
            let link = PhoneLink(id: "pretend-\(i)") { [weak self] v in self?.got(i, v) }
            links.append(link)
            game.connected(link)
            var hello: [String: JV] = ["t": "hello", "name": .string(names[i]), "cid": .string("pretend-\(i)"), "ready": true]
            if i == 3 { hello["badge"] = 2 } else { hello["avatar"] = .string(game.content.characters[(i * 3) % game.content.characters.count].id) }
            game.received(.object(hello), from: link)
        }
    }
    func got(_ i: Int, _ v: JV) {
        guard v["t"].string == "state", let phase = v["phase"].string else { return }
        let key = "\(i)-\(phase)-\(v["round"].int ?? 0)-\(game.idx)"
        guard !acted.contains(key) else { return }
        let link = links[i], good = Double.random(in: 0..<1) < 0.65
        switch phase {
        case "live" where v["locked"].bool == false:
            acted.insert(key)
            let r = game.current
            let text = good ? (r?.song.a ?? "") : (v["choices"].array?.compactMap(\.string).first { $0 != r?.song.a } ?? "no idea")
            after(Double.random(in: 1...5)) { [weak self] in self?.game.received(["t": "answer", "text": .string(text)], from: link) }
        case "bet" where v["bonus"]["bet"].isNull:
            acted.insert(key)
            let opts = v["bonus"]["options"].array?.compactMap(\.int) ?? [0]
            after(Double.random(in: 1...4)) { [weak self] in self?.game.received(["t": "bet", "amount": .int(opts.randomElement() ?? 0)], from: link) }
        case "trivia" where v["bonus"]["picked"].isNull:
            acted.insert(key)
            let b = game.bonus
            let pick = good ? (b?.t.a ?? "") : (b?.choices.randomElement() ?? "")
            after(Double.random(in: 1...4)) { [weak self] in self?.game.received(["t": "pick", "text": .string(pick)], from: link) }
        default: break
        }
    }
    func after(_ s: Double, _ f: @escaping @MainActor () -> Void) { Task { @MainActor in try? await Task.sleep(nanoseconds: UInt64(s * 1e9)); f() } }
}

/// Presses the host's buttons by itself and asks the test machine for a screenshot at each big moment:
/// it writes Documents/shots/<name>.want and waits (up to 10 s) for <name>.done.
@MainActor final class Autohost {
    let game: Game, opening: Opening, players: Int, cat: String
    let clip: Bool // -clip: a review video of the set's lights (no photos; see clipStep)
    var taken: Set<String> = []
    var busy = false
    let dir: URL
    init(_ game: Game, opening: Opening, players: Int, cat: String, clip: Bool = false) {
        self.game = game; self.opening = opening; self.players = players; self.cat = cat; self.clip = clip
        dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("shots")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        // multiple choice: the options on the TV too. A clip starts on another set, so picking its music switches it on.
        game.setPrefs { $0.rounds = clip ? 2 : 5; $0.lead = clip ? 16 : 30; $0.mode = "adults"; $0.answer = "mc"; $0.cat = clip ? "main" : cat; $0.level = 1 }
        game.betsInSecs = 5 // "Bets are in!" held long enough for its picture (about 2 s late)
        Task { @MainActor in
            while true {
                try? await Task.sleep(nanoseconds: 400_000_000)
                if !busy { await step() }
            }
        }
    }
    func shot(_ name: String) async {
        guard !taken.contains(name) else { return }
        taken.insert(name)
        let n = String(format: "%02d-", taken.count) + name
        FileManager.default.createFile(atPath: dir.appendingPathComponent(n + ".want").path, contents: Data())
        print("BTL-SHOT \(n)")
        for _ in 0..<50 {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent(n + ".done").path) { return }
            try? await Task.sleep(nanoseconds: 200_000_000)
        }
    }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    /// On to the next round, then wait for it: a playing song swooshes out first (half a second), and a second
    /// press meanwhile would land on the next round's start and skip it.
    func moveOn() async { let was = game.phase; game.nextRound(); for _ in 0..<40 where game.phase == was { await wait(0.1) } }
    func step() async {
        busy = true
        defer { busy = false }
        if clip { await clipStep(); return }
        let g = game
        if opening.showing { // the opening, held at its big moments (beats), then on to the game
            guard opening.phase == .playing else { return }
            for (name, beats) in [("intro-words", 0.3), ("intro-prove", 2.3), ("intro-character-1", 4.5), ("intro-character-6", 9.5),
                                  ("intro-character-12", 15.5), ("intro-logo", 16.8), ("intro-tagline", 18.3)] {
                opening.fixed = beats * Opening.beat
                await wait(0.5); await shot(name)
            }
            opening.finish(); await wait(1)
            return
        }
        switch (g.screen, g.phase) {
        // the steps: who's playing (and the kids' music, then back), the music, then joining
        case (.lobby, _) where g.setup == .who:
            await wait(1.5); await shot("setup-who")
            if !taken.contains("setup-music-kids") {
                g.chooseMode(kids: true); await wait(1.5); await shot("setup-music-kids")
                g.stepBack(); await wait(1)
            }
            g.chooseMode(kids: false)
        case (.lobby, _) where g.setup == .music:
            await wait(1.5); await shot("setup-music")
            g.chooseMusic(cat)
        case (.lobby, _) where g.players.count >= players && g.players.allSatisfy(\.ready) && !taken.contains("lobby"):
            await wait(1.5); await shot("lobby")
            TestHooks.shared.openSettings = true; await wait(1.5); await shot("lobby-settings")
            TestHooks.shared.settingRow = 0; await wait(1.5); await shot("lobby-choices")
            TestHooks.shared.settingRow = nil; await wait(0.8)
            TestHooks.shared.openSettings = false; await wait(1.2)
            // Start game once the songs are ready (they're found while people join), or after 60 s regardless
            for _ in 0..<120 where !g.prepReady { await wait(0.5) }
            await wait(1); await shot("lobby-ready")
            g.startGame()
        case (.loading, _): await shot("loading")
        case (.round, .ready?) where !g.cueing:
            if g.idx == 0 { await wait(0.8); await shot("round-card") }
            if g.isDouble && !taken.contains("final-card") && !g.calm {
                // the final round's card: held still just off the horizon (with its flash) and halfway up for the pictures
                // (they come about 2 s late), then the real build, then built
                let fb = FinalBuild.shared
                fb.pose(g.idx, rise: 0.1, flash: true); await wait(0.3); await shot("final-rise-start")
                fb.pose(g.idx, rise: 0.5, flash: false); await wait(0.3); await shot("final-rise-mid")
                fb.start(g.idx)
                for _ in 0..<40 where fb.stepFor(g) < 1 { await wait(0.1) }
                for _ in 0..<80 where fb.building(g) { await wait(0.1) }
                await wait(0.5); await shot("final-card")
            }
            await wait(1); g.startRound()
        case (.round, .live?) where g.lyricIndex >= 0 && g.left < 14:
            if g.idx == 0 && !taken.contains("round-live") {
                await shot("round-live")
                TestHooks.shared.leaving = true; await wait(1.2); await shot("leave-box")
                TestHooks.shared.leaving = false; await wait(0.6)
            }
            if g.isDouble { await shot("final-round") }
        case (.round, .reveal?) where g.revealStep == 1 && g.idx == 0: await shot("reveal-answer")
        case (.round, .reveal?) where g.revealStep == 3 && !g.hold:
            await wait(1.2)
            await shot(g.idx == 0 ? "reveal" : "reveal-\(g.idx + 1)")
            await wait(2); await moveOn()
        case (.round, .bet?) where !g.betsIn: await wait(2); await shot("lightning-bet")
        case (.round, .bet?): await shot("lightning-bets-in") // (held longer here: the picture comes about 2 s late)
        case (.round, .trivia?): await wait(2); await shot("lightning-question")
        case (.round, .bonus?): await wait(1); await shot("lightning-result"); await wait(2); await moveOn()
        case (.end, _) where g.hold && g.restShown > 0 && g.podiumStep == 0: await shot("podium-build") // from last place up
        case (.end, _) where g.podiumStep == 3 && !g.hold:
            await wait(2); await shot("podium")
            // New music or settings: back to Who's playing, where the last game's players can be cleared
            g.newGame(); await wait(1.5); await shot("setup-who-again")
            await shot("done")
        default: break
        }
    }
}

extension Autohost {
    /// -clip: straight through a short game for a review video of the set's lights (ci/record-clip.sh), no photos,
    /// each moment held long enough to see: its music picked (the set switches on), the lobby, the first round's card
    /// (on again), a song (calm, then the last five ticks), the answer (the flash and the glints), then the final round
    /// (its own picture, no lights) and the podium.
    func clipStep() async {
        let g = game
        if opening.showing { if opening.phase == .playing { opening.finish(); await wait(1) }; return }
        let done = dir.appendingPathComponent("clip-done").path
        switch (g.screen, g.phase) {
        case (.lobby, _) where g.setup == .who: await wait(1); g.chooseMode(kids: false)
        case (.lobby, _) where g.setup == .music: await wait(2.5); g.chooseMusic(cat); await wait(3.5)
        case (.lobby, _) where g.setup == .join && g.players.count >= players && g.players.allSatisfy(\.ready):
            await wait(4)
            for _ in 0..<120 where !g.prepReady { await wait(0.5) }
            g.startGame()
        case (.round, .ready?) where !g.cueing: await wait(g.idx == 0 ? 4.5 : 2); g.startRound()
        case (.round, .reveal?) where g.revealStep == 3 && !g.hold: await wait(4); await moveOn()
        case (.round, .bonus?): await wait(2); await moveOn()
        case (.end, _) where g.podiumStep == 3 && !g.hold && !FileManager.default.fileExists(atPath: done):
            await wait(3); FileManager.default.createFile(atPath: done, contents: nil) // the recording stops here
        default: break
        }
    }
}

/// The simulator test run opens the settings box, a setting's choices and the leave box, for its photos (-autohost).
@MainActor @Observable final class TestHooks { static let shared = TestHooks(); var openSettings = false; var settingRow: Int? = nil; var leaving = false }
