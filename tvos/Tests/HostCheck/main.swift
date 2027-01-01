import Foundation

// The Apple TV app's phone link, checked on a Mac with real phones. This hosts a game the way the app does
// (the same game code, PeerHost and WebRTC.swift, compiled together as in the app) without the screens;
// ci/phones.js joins it from headless Chrome on the phone page. ci/hostcheck.sh builds and runs both.
//   HostCheck <data.json> <code> [rounds]
// Prints "READY <code>" once phones can join, presses the host's buttons once 2 players are in, and exits
// non-zero if the phones' looks, answers, bets and picks don't all arrive over the link.

struct NoFinder: SongFinder { func find(_ song: Song, durations: [Double]) async throws -> CatalogHit? { nil } }
struct NoLyrics: LyricsSource { func options(_ song: Song) async throws -> [LyricOption] { [] } }

setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
guard args.count >= 3, let data = FileManager.default.contents(atPath: args[1]), let content = try? Content.load(from: data) else {
    print("usage: HostCheck <data.json> <code> [rounds]"); exit(2)
}
let t0 = Date()
var fails = 0
func ok(_ c: Bool, _ what: String) { print(c ? "PASS" : "FAIL", what); if !c { fails += 1 } }
func say(_ s: String) { print(String(format: "%6.1fs", Date().timeIntervalSince(t0)), s) }

@MainActor func waitFor(_ secs: Double, _ cond: () -> Bool) async -> Bool {
    let end = Date().addingTimeInterval(secs)
    while !cond() { if Date() > end { return false }; try? await Task.sleep(nanoseconds: 50_000_000) }
    return true
}
@MainActor func pause(_ secs: Double) async { try? await Task.sleep(nanoseconds: UInt64(secs * 1e9)) }

@MainActor func run(code: String, rounds: Int) async {
    let music = ClockMusic(); music.speed = 2 // made-up songs on a silent clock, twice as fast
    let g = Game(content: content, music: music, sounds: SilentSounds(), store: MemoryStore(), finder: NoFinder(), lyrics: NoLyrics())
    g.demo = true
    g.setPrefs { $0.mode = "adults"; $0.answer = "type"; $0.cat = "main"; $0.rounds = rounds; $0.lead = 20; $0.level = 1 }

    // wired exactly like AppModel in BeatTheLineApp.swift
    let h = PeerHost(factory: WebRTCFactory.shared)
    var links = 0, closes = 0, kinds: [String: Int] = [:]
    h.onReady = { c in g.codeReady(c); print("READY \(c)") }
    h.onError = { why in say("joining service problem: \(why)") }
    h.onLink = { l in links += 1; say("a phone linked (\(links))"); g.connected(l) }
    h.onData = { l, m in kinds[m["t"].string ?? "?", default: 0] += 1; g.received(m, from: l) }
    h.onClose = { l in closes += 1; say("a phone's link closed"); g.disconnected(l) }
    h.start(preferred: code)
    Task { while true { g.tick(); try? await Task.sleep(nanoseconds: 50_000_000) } } // the app's 20-a-second clock

    ok(await waitFor(40) { !g.code.isEmpty }, "signed in to PeerJS with a code (\(g.code))")
    let joined = await waitFor(180) { g.players.filter { $0.ready && $0.online }.count >= 2 }
    ok(joined, "two phones joined and made their looks: \(g.players.map { "\($0.name) (\($0.avatar.isEmpty ? "no character" : $0.avatar))" })")
    guard joined else { return }
    ok(Set(g.players.map(\.name)) == ["Sam", "Max"], "their names came through")
    ok(g.players.allSatisfy { !$0.avatar.isEmpty && $0.win != nil }, "their characters and victory songs came through")
    await pause(2)

    g.startGame()
    guard await waitFor(40, { g.screen == .round && g.phase == .ready }) else { ok(false, "the first round loads"); return }
    var songRounds = 0, bets = 0, picks = 0
    var answered: [String: Int] = [:]
    let deadline = Date().addingTimeInterval(8 * 60)
    while g.phase != .end && Date() < deadline {
        switch g.phase {
        case .ready?:
            _ = await waitFor(20) { !g.cueing }
            say("round \(songRounds + 1): start")
            g.startRound()
            _ = await waitFor(90) { g.phase != .live }
            for id in g.answers.keys { answered[id, default: 0] += 1 }
            songRounds += 1
            say("round \(songRounds): \(g.answers.count) answers")
            _ = await waitFor(30) { !g.hold }
            await pause(3) // phones read their results
            g.nextRound()
            _ = await waitFor(5) { g.phase != .reveal } // the song swooshes out first (half a second)
        case .bet?:
            say("lightning round: bets")
            _ = await waitFor(30) { g.phase != .bet }
            bets += g.bonus?.bets.count ?? 0
        case .trivia?:
            _ = await waitFor(25) { g.phase != .trivia }
            picks += g.bonus?.picks.count ?? 0
            say("lightning round: \(g.bonus?.bets.count ?? 0) bets, \(g.bonus?.picks.count ?? 0) picks")
        case .bonus?:
            await pause(3)
            g.nextRound()
            _ = await waitFor(5) { g.phase != .bonus } // the lightning song swooshes out first; don't press again
        default:
            await pause(0.1)
        }
    }
    ok(g.screen == .end, "the game reached the end")
    ok(songRounds == rounds, "played all \(rounds) rounds (\(songRounds))")
    ok(g.players.allSatisfy { (answered[$0.id] ?? 0) >= rounds - 1 }, "both phones answered nearly every round: \(answered)")
    ok(bets == 2 && picks == 2, "both phones bet and picked in the lightning round (\(bets) bets, \(picks) picks)")
    ok(closes == 0, "no link dropped during the game (\(closes))")
    _ = await waitFor(20) { g.podiumStep == 3 && !g.hold }
    say("podium up; messages from the phones: \(kinds)")
    await pause(20) // the phones see the final results before the TV goes away
}

await run(code: args[2], rounds: args.count > 3 ? Int(args[3]) ?? 5 : 5)
print(fails == 0 ? "all host checks passed" : "\(fails) host checks failed")
exit(fails == 0 ? 0 : 1)
