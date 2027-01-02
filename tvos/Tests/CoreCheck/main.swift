import Foundation
import Core

// Checks the Apple TV app's core on any computer: tools/test/tvos-core.sh runs it.
//   CoreCheck <data.json> <fixtures.json> [--live]
// 1. It judges answers, finds the line in lyrics and reads/writes PeerJS messages exactly like the web game
//    (the expected results come from the web game's own code: tools/test/tvos-fixtures.js).
// 2. It plays whole games with pretend phones and checks what each phone is told, step by step.
// 3. With --live, it signs in to PeerJS's real server like the TV does.

var fails = 0, passes = 0
func ok(_ cond: Bool, _ what: @autoclosure () -> String) { if cond { passes += 1 } else { fails += 1; if fails <= 40 { print("FAIL:", what()) } } }

let args = CommandLine.arguments
guard args.count >= 3 else { print("usage: CoreCheck <data.json> <fixtures.json> [--live]"); exit(2) }
let content = try Content.load(from: Data(contentsOf: URL(fileURLWithPath: args[1])))
let fx = try JSONValue.parse(Data(contentsOf: URL(fileURLWithPath: args[2])))
let byId = Dictionary(content.allSongs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })

// ---------- 1. the same answers as the web game ----------
for c in fx["norms"].array ?? [] { let s = c["s"].string!, n = c["n"].string!; ok(Answers.norm(s) == n, "norm(\(s)) = \(Answers.norm(s)), web says \(n)") }
var judged = 0
for c in fx["judge"].array ?? [] {
    guard let s = byId[c["id"].string!] else { ok(false, "song \(c["id"]) missing"); continue }
    let g = c["g"].string!, want = c["ok"].bool!
    ok(Answers.judge(g, s) == want, "judge(\"\(g)\") for \(s.id) (answer \"\(s.a)\") = \(!want), web says \(want)")
    judged += 1
}
print("judged \(judged) answers")
for c in fx["lyrics"].array ?? [] {
    guard let s = byId[c["id"].string!] else { continue }
    let lines = Lyrics.parseLrc(c["lrc"].string!), want = c["parsed"].array ?? []
    ok(lines.count == want.count, "\(s.id): \(lines.count) lyric lines, web found \(want.count)")
    for (l, w) in zip(lines, want) { ok(abs(l.t - w["t"].number!) < 1e-9 && l.text == w["text"].string!, "\(s.id): line \(l) vs \(w)") }
    let hits = Lyrics.locateAll(lines, s), wh = c["hits"].array ?? []
    ok(hits.count == wh.count, "\(s.id): \(hits.count) answer moments, web found \(wh.count): \(hits) vs \(wh)")
    for (h, w) in zip(hits, wh) { ok(h.i == w["i"].int! && abs(h.at - w["at"].number!) < 1e-6, "\(s.id): moment \(h) vs \(w)") }
}
// the answer line, hidden during the round
do {
    let s = Song(id: "x", title: "T", artist: "A", q: "q", a: "killing me")
    let p = Lyrics.answerParts("My loneliness is killing me (and I)", answer: s.a)
    ok(p?.0 == "My loneliness is " && p?.1 == "killing me" && p?.2 == " (and I)", "answer line split: \(String(describing: p))")
    let q = Lyrics.answerParts("Oh, it's KILLIN' me!", answer: "killing me")
    ok(q?.0 == "Oh, it's " && q?.1 == "KILLIN' me!" && q?.2 == "", "answer line split with a dropped g: \(String(describing: q))")
    ok(Lyrics.answerParts("la la la", answer: "killing me") == nil, "answer not in the line: hide it all")
}
func hex(_ d: Data) -> String { d.map { String(format: "%02x", $0) }.joined() }
func unhex(_ s: String) -> Data { var d = Data(); var i = s.startIndex; while i < s.endIndex { let j = s.index(i, offsetBy: 2); d.append(UInt8(s[i..<j], radix: 16)!); i = j }; return d }
var mine: [JV] = []
for c in fx["packs"].array ?? [] {
    let v = c["value"], bytes = unhex(c["hex"].string!)
    let got = try? BinaryPack.unpack(bytes)
    ok(got == v, "BinaryPack read: \(String(describing: got).prefix(200)) vs \(String(describing: v).prefix(200))")
    let again = try? BinaryPack.unpack(BinaryPack.pack(v))
    ok(again == v, "BinaryPack write+read: \(String(describing: again).prefix(200))")
    mine.append(["value": v, "hex": .string(hex(BinaryPack.pack(v)))])
}
// chunks: a big message split the way PeerJS does it, then put back together
do {
    let big: JV = ["t": "hello", "photo": .string("data:image/jpeg;base64," + String(repeating: "Q", count: 50000))]
    let d = BinaryPack.pack(big), mtu = 16300, total = (d.count + mtu - 1) / mtu, j = ChunkJoiner()
    var whole: JV? = nil
    for n in 0..<total { whole = try j.receive(BinaryPack.pack(["__peerData": 3, "n": .int(n), "total": .int(total), "data": .binary(d.subdata(in: n * mtu..<min(d.count, (n + 1) * mtu)))])) }
    ok(whole == big, "chunked message put back together")
}
if let out = ProcessInfo.processInfo.environment["PACK_OUT"] { try? Data(JSONValue.string(.array(mine)).utf8).write(to: URL(fileURLWithPath: out)) }

// ---------- 1b. finding a song in Apple's catalog ----------
do {
    func item(_ id: String, _ name: String, _ artist: String, _ secs: Double, explicit: Bool) -> String {
        #"{"id":"\#(id)","attributes":{"name":"\#(name)","artistName":"\#(artist)","albumName":"An Album","durationInMillis":\#(Int(secs * 1000)),"contentRating":"\#(explicit ? "explicit" : "clean")","artwork":{"url":"x"}}}"#
    }
    func pick(_ song: Song, _ items: [String]) -> String? {
        let json = try? JSONValue.parse(Data(("[" + items.joined(separator: ",") + "]").utf8))
        return AppleCatalog.best(json?.array ?? [], song: song, durations: [200]).map(\.id)
    }
    let both = [item("e", "Party Song", "Pop Star", 200, explicit: true), item("c", "Party Song", "Pop Star", 200.5, explicit: false)]
    let kidsSong = Song(id: "kp-party", title: "Party Song", artist: "Pop Star", q: "", a: "x")
    let grownSong = Song(id: "hh-party", title: "Party Song", artist: "Pop Star", q: "", a: "x")
    ok(pick(kidsSong, both) == "c", "catalog: a kids' song gets the clean version")
    ok(pick(Song(id: "bolt-kp1", title: "Party Song", artist: "Pop Star", q: "", a: ""), both) == "c", "catalog: a kids' lightning song gets the clean version")
    ok(pick(kidsSong, [both[0]]) == nil, "catalog: a kids' song with only an explicit version is skipped")
    ok(pick(grownSong, both) == "e", "catalog: a grown-ups' song keeps Apple's first match")
    ok(pick(Song(id: "hh-ti", title: "Whatever You Like", artist: "T.I.", q: "", a: "x"), [item("t", "Whatever You Like", "T.I.", 200, explicit: true)]) == "t", "catalog: an artist with only initials (T.I.) is found")
}

// ---------- 1c. what the Apple TV saves: the song cache never in UserDefaults (tvOS allows an app about 500 KB there,
// and going over closed the app at every new song found, even after a restart) ----------
do {
    let suite = "btl-check-\(Int.random(in: 0..<1_000_000))", d = UserDefaults(suiteName: suite)!
    let dir = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent(suite, isDirectory: true)
    let big = Data(repeating: 65, count: 600 * 1024), small = Data("{\"level\":3}".utf8)
    d.set(big, forKey: "cache"); d.set(small, forKey: "prefs") // as a build before this left them
    let st = DeviceStore(d, dir: dir)
    ok(d.data(forKey: "cache") == nil && st.data("cache") == big, "store: an old song cache moves out of UserDefaults into its file, all of it")
    ok(d.data(forKey: "prefs") == small && st.data("prefs") == small, "store: the settings stay in UserDefaults")
    st.set(Data(repeating: 66, count: 900 * 1024), "cache")
    ok(d.data(forKey: "cache") == nil && st.data("cache")?.count == 900 * 1024, "store: a bigger song cache goes to its file, never UserDefaults")
    st.set(Data(repeating: 67, count: 100 * 1024), "something-big")
    ok(d.data(forKey: "something-big") == nil && st.data("something-big")?.count == 100 * 1024, "store: anything too big for UserDefaults goes to a file")
    st.set(Data("[1]".utf8), "something-big")
    ok(d.data(forKey: "something-big") == Data("[1]".utf8) && st.data("something-big") == Data("[1]".utf8), "store: a value that shrinks back goes back to UserDefaults (the file is gone)")
    st.set(nil, "cache"); ok(st.data("cache") == nil, "store: removing the song cache removes its file")
    let total = d.dictionaryRepresentation().values.compactMap { $0 as? Data }.reduce(0) { $0 + $1.count }
    ok(total < 64 * 1024, "store: UserDefaults holds only small things (\(total) bytes)")
    d.removePersistentDomain(forName: suite); try? FileManager.default.removeItem(at: dir)
}

// ---------- 2. whole games with pretend phones ----------
struct NoFinder: SongFinder { func find(_ song: Song, durations: [Double]) async throws -> CatalogHit? { nil } }
struct NoLyrics: LyricsSource { func options(_ song: Song) async throws -> [LyricOption] { [] } }

@MainActor final class Phone {
    let name: String, cid: String
    var got: [JV] = []
    var link: PhoneLink!
    init(_ name: String, _ cid: String) { self.name = name; self.cid = cid; link = PhoneLink(id: cid) { [weak self] v in self?.got.append(v) } }
    var last: JV { got.last { $0["t"].string == "state" } ?? .null }
}

// the line asked about: never one whose answer was already sung or shown since the music started
do {
    func song(_ a: String, alt: [String] = []) -> Song {
        try! JSONDecoder().decode(Song.self, from: JSONSerialization.data(withJSONObject: ["id": "t-\(a)", "title": "T", "artist": "A", "q": "What does the river do?", "a": a, "alt": alt, "c": []]))
    }
    func L(_ pairs: [(Double, String)]) -> [LyricLine] {
        Lyrics.parseLrc(pairs.map { String(format: "[%02d:%05.2f]", Int($0.0) / 60, $0.0.truncatingRemainder(dividingBy: 60)) + $0.1 }.joined(separator: "\n"))
    }
    let s = song("shine on")
    // a chorus repeat 30 s before the line the question is about (the river), which the old pick allowed
    let a = L([(5, "la la la"), (30, "oh you shine on"), (50, "we go round"), (70, "the river will shine on")])
    let hitsA = Lyrics.locateAll(a, s)
    ok(Lyrics.moments(a, s).count == 2 && hitsA.count == 1 && hitsA[0].i == 3, "only the river line matches the question: \(hitsA)")
    ok(Lyrics.pickHit(hitsA, lines: a, song: s, lead: 45, minCountdown: 10) == nil, "45 s early: \"shine on\" is sung on the way, so not this line")
    ok(Lyrics.pickHit(hitsA, lines: a, song: s, lead: 30, minCountdown: 10) == nil, "30 s early: the TV shows \"oh you shine on\" (the line playing when the music starts)")
    ok(Lyrics.pickHit(hitsA, lines: a, song: s, lead: 0, minCountdown: 10) == nil, "from the start: the chorus comes first")
    // the repeat long before the music starts, and off screen: fine
    let b = L([(5, "oh you shine on"), (20, "x y"), (40, "z w"), (60, "p q"), (80, "the river will shine on")])
    ok(Lyrics.pickHit(Lyrics.locateAll(b, s), lines: b, song: s, lead: 30, minCountdown: 10)?.i == 4, "a repeat well before the music starts is fine")
    ok(Lyrics.pickHit(Lyrics.locateAll(b, s), lines: b, song: s, lead: 0, minCountdown: 10) == nil, "but not when the music plays from the start")
    // an accepted other form of the answer counts too
    let s2 = song("colour", alt: ["color"])
    let c2 = L([(5, "a"), (40, "what a color"), (50, "b"), (70, "the river turns colour")])
    ok(Lyrics.moments(c2, s2).count == 2 && Lyrics.pickHit(Lyrics.moments(c2, s2).filter { $0.i == 3 }, lines: c2, song: s2, lead: 45, minCountdown: 10) == nil, "\"color\" sung on the way gives away \"colour\"")
    // a "♪" line, or a short line long before, just ahead of the answer line isn't an earlier time it's sung
    let rv = song("river")
    let m1 = L([(0, "♪ ♪ ♪"), (22, "river"), (25, "♪ ♪ ♪")])
    ok(Lyrics.moments(m1, rv, strict: true).map(\.i) == [1], "a ♪ line before the answer isn't a moment: \(Lyrics.moments(m1, rv, strict: true))")
    ok([0.0, 30, 45].allSatisfy { Lyrics.pickHit(Lyrics.moments(m1, rv, strict: true), lines: m1, song: rv, lead: $0, minCountdown: 10) != nil }, "so the test game's made-up rounds can be played")
    let m2 = L([(5, "a b c"), (30, "yeah"), (42, "river runs on")])
    ok(Lyrics.moments(m2, rv, strict: true).map(\.i) == [2], "nor is the end of a short line long before: \(Lyrics.moments(m2, rv, strict: true))")
    ok(Lyrics.pickHit(Lyrics.moments(m2, rv, strict: true), lines: m2, song: rv, lead: 30, minCountdown: 10)?.i == 2, "so the answer line is fair")
    ok(Lyrics.moments(m2, rv).count == 2, "(the web copy's list keeps both; the app matches it)")
    // an answer running from one line into the next is still found
    let rw = song("shine on")
    let m3 = L([(5, "a b c"), (30, "watch it shine"), (34, "on and on")])
    ok(Lyrics.moments(m3, rw, strict: true).map(\.i) == [1], "an answer across two lines is still found: \(Lyrics.moments(m3, rw, strict: true))")
    // every copy of the answer in a line is hidden
    let lg = song("let it go")
    ok(Lyrics.answerWords(["Let", "it", "go,", "let", "it", "go!"], song: lg) == Set(0...5), "both \"let it go\"s are hidden: \(Lyrics.answerWords(["Let", "it", "go,", "let", "it", "go!"], song: lg))")
    ok(Lyrics.answerWords(["Can't", "hold", "it", "back", "anymore"], song: lg).isEmpty, "a line without it hides nothing")
    ok(Lyrics.answerWords(["the", "cold", "never", "bothered", "me", "anyway,", "let", "it", "go"], song: lg) == Set(6...8), "only the answer's words are hidden")
}

/// Next round, waiting out the swoosh when a song is still playing
@MainActor func moveOn(_ g: Game, _ tag: String) async -> Bool {
    let from = g.phase
    g.nextRound()
    return await waitFor("\(tag) moving on from \(String(describing: from))", 3) { g.phase != from }
}
@MainActor func waitFor(_ what: String, _ secs: Double = 10, _ cond: () -> Bool) async -> Bool {
    let end = Date().addingTimeInterval(secs)
    while !cond() { if Date() > end { ok(false, "timed out waiting for: \(what)"); return false }; try? await Task.sleep(nanoseconds: 5_000_000) }
    return true
}

@MainActor func playGame(mode: String, answer: String, cat: String, rounds: Int) async {
    let music = ClockMusic(); music.speed = 40
    let sounds = SilentSounds()
    let g = Game(content: content, music: music, sounds: sounds, store: MemoryStore(), finder: NoFinder(), lyrics: NoLyrics())
    g.demo = true; g.timeScale = 0.02
    g.setPrefs { $0.mode = mode; $0.answer = answer; $0.cat = cat; $0.rounds = rounds; $0.lead = 20; $0.level = 1 }
    let tag = "[\(mode) \(cat) \(answer)]"
    g.codeReady("TEST")
    g.startGame(); ok(g.screen == .lobby && !g.setupMsg.isEmpty, "\(tag) a game can't start with nobody in it")
    let phones = [Phone("Ana", "c-ana"), Phone("Ben", "c-ben"), Phone("Cy", "c-cy")]
    for p in phones { g.connected(p.link); g.received(["t": "hello", "name": .string(p.name), "cid": .string(p.cid), "avatar": "dj", "prop": 0, "badge": nil, "win": nil, "ready": true], from: p.link) }
    ok(g.players.count == 3, "\(tag) three players joined")
    ok(phones.allSatisfy { $0.last["phase"].string == "lobby" }, "\(tag) phones see the lobby")
    // a fourth joins with a name already taken, then leaves; Ana's phone drops and comes back
    let dup = Phone("ana", "c-dup"); g.connected(dup.link); g.received(["t": "hello", "name": "ana", "cid": "c-dup"], from: dup.link)
    ok(g.players.last?.name == "ana 2", "\(tag) a second Ana is called \"ana 2\" (got \(g.players.last?.name ?? "-"))")
    g.kick("c-dup"); ok(dup.got.last?["t"].string == "kicked" && g.players.count == 3, "\(tag) removing a player tells their phone")
    g.disconnected(phones[0].link); ok(g.players[0].online == false, "\(tag) a dropped phone shows as away")
    let back = Phone("Ana", "c-ana"); g.connected(back.link); g.received(["t": "hello", "name": "Ana", "cid": "c-ana", "avatar": "diva", "ready": true], from: back.link)
    ok(g.players.count == 3 && g.players[0].online && g.players[0].avatar == "diva", "\(tag) Ana rejoins as herself")
    let ana = back, ben = phones[1], cy = phones[2]

    g.startGame()
    guard await waitFor("\(tag) the first round", 10, { g.screen == .round && g.phase == .ready }) else { return }
    ok(g.rounds.count == rounds, "\(tag) \(g.rounds.count) rounds loaded (wanted \(rounds))")
    var bonuses = 0, r = 0
    while g.phase != .end {
        if g.phase == .ready {
            guard await waitFor("\(tag) round \(r + 1)'s song to load", 5, { !g.cueing }) else { return }
            ok(ana.last["phase"].string == "ready" && ana.last["question"].isNull, "\(tag) round \(r + 1): phones wait for the round (and see no question yet)")
            g.startRound()
            ok(g.phase == .live, "\(tag) round \(r + 1) starts")
            if ["cartoons", "toons", "screen"].contains(cat) {
                let f = g.film
                ok(f != nil && (cat == "screen" || ["cartoon", "tv"].contains(f!.kind)) && (f!.art == nil || f!.art!.contains("{w}x{h}")), "\(tag) round \(r + 1): the show's card (\(f?.from ?? "none"), \(f?.kind ?? ""))")
            } else if cat == "kidspop" || mode == "adults" { ok(g.film == nil, "\(tag) round \(r + 1): no show card in this music") }
            let s = ana.last
            ok(s["phase"].string == "live" && s["question"].string == g.current?.song.q && s["locked"].bool == false, "\(tag) phones get the question: \(JSONValue.string(s).prefix(300))")
            let mcGame = mode == "kids" || answer == "mc"
            ok((s["choices"].array != nil) == mcGame, "\(tag) choices only in multiple-choice games")
            ok(s["np"]["title"].string == g.current?.song.title && s["np"]["artist"].string == g.current?.song.artistName, "\(tag) phones see what's playing, as the TV shows it")
            let song = g.current!.song
            g.received(["t": "answer", "text": .string(song.a)], from: ana.link)
            let wrong = mcGame ? (s["choices"].array!.compactMap(\.string).first { $0 != song.a } ?? "nope") : "definitely not it"
            g.received(["t": "answer", "text": .string(wrong)], from: ben.link)
            g.received(["t": "answer", "text": "again"], from: ana.link) // one try each
            ok(g.answers.count == 2 && ana.last["locked"].bool == true && cy.last["locked"].bool == false, "\(tag) answers lock in, one each")
            guard await waitFor("\(tag) round \(r + 1)'s countdown", 5, { g.tick(); return g.phase == .reveal }) else { return }
            ok(g.hold && ana.last["suspense"].bool == true, "\(tag) phones wait for the TV's reveal (no spoilers)")
            guard await waitFor("\(tag) the reveal to land", 5, { !g.hold }) else { return }
            let a = ana.last, b = ben.last, c = cy.last
            let dbl = r == rounds - 1 ? 2 : 1
            ok(a["result"]["ok"].bool == true && (a["result"]["pts"].int ?? 0) >= 500 * dbl, "\(tag) Ana scores for the right answer: \(a["result"])")
            ok(b["result"]["ok"].bool == false && b["result"]["pts"].int == (mode == "kids" ? 0 : -250 * dbl), "\(tag) Ben's wrong answer: \(b["result"])")
            ok(c["result"].isNull && c.has("result"), "\(tag) Cy didn't answer")
            ok(a["answer"].string == song.a && a["fastest"].string == "Ana" && a["suspense"].isNull, "\(tag) everyone hears the answer and who was fastest")
            ok(a["you"]["score"].int == g.players[0].score && a["rank"].int == 1, "\(tag) Ana leads")
            r += 1
            if r == 1 { // the song is still playing: a swoosh swells and the song stops at its peak, not straight away
                sounds.played.removeAll()
                g.nextRound(); g.nextRound() // a second press while it swooshes does nothing
                ok(sounds.played == [.swoosh] && music.isPlaying && g.phase == .reveal, "\(tag) moving on: a swoosh first, the song still playing (\(sounds.played))")
            }
            guard await moveOn(g, tag) else { return }
            if r == 1 { ok(!music.isPlaying, "\(tag) then the song stops") }
        } else if g.phase == .bet {
            bonuses += 1
            let s = ana.last
            ok(s["round"].int == 0 && s["bonus"]["options"].array?.isEmpty == false && s["bonus"]["bet"].isNull, "\(tag) lightning round: bets offered \(s["bonus"])")
            ok(s["of"].int == g.bonusTotal && (1...g.bonusTotal).contains(s["left"].int ?? 0), "\(tag) the phones get the TV's bet clock (\(s["left"]) of \(s["of"]))")
            let opts = s["bonus"]["options"].array!.compactMap(\.int)
            g.received(["t": "bet", "amount": .int(opts.last!)], from: ana.link)
            let benOpts = ben.last["bonus"]["options"].array!.compactMap(\.int)
            g.received(["t": "bet", "amount": .int(benOpts[1])], from: ben.link)
            let cyOpts = cy.last["bonus"]["options"].array!.compactMap(\.int)
            g.received(["t": "bet", "amount": .int(cyOpts[1])], from: cy.link) // Cy bets, then won't answer
            ok(g.phase == .bet, "\(tag) everyone has bet, but the clock runs out first (like a round's)")
            guard await waitFor("\(tag) bets close", 3, { g.betsIn }) else { return }
            let closed = ana.last
            ok(g.phase == .bet && closed["bonus"]["closed"].bool == true && !closed.has("left"), "\(tag) bets are in: a moment with no clock and no bet buttons before the question (\(closed["bonus"]))")
            g.skipWait()
            ok(g.phase == .bet && g.betsIn, "\(tag) Don't wait in that moment does nothing")
            guard await waitFor("\(tag) the trivia question", 3, { g.phase == .trivia }) else { return }
            g.skipWait() // a second click on Don't wait (meant for the bets), as the question goes up
            ok(g.phase == .trivia && !g.betsIn && ana.last["bonus"]["closed"].isNull, "\(tag) a click just as the question goes up doesn't skip it")
            let t = ana.last
            ok(t["bonus"]["choices"].array?.count == 4 && t["question"].string == g.bonus?.t.q, "\(tag) the trivia question and its four choices")
            ok(t["of"].int == g.bonusTotal && t["left"].int == g.bonusLeft && g.bonusLeft > 0, "\(tag) the phones' clock keeps time with the TV's (\(t["left"]) / \(g.bonusLeft) of \(t["of"]))")
            let right = g.bonus!.t.a, wrong = g.bonus!.choices.first { $0 != right }!
            let anaScore = g.players[0].score, benScore = g.players[1].score, cyScore = g.players[2].score
            g.received(["t": "pick", "text": .string(right)], from: ana.link)
            g.received(["t": "pick", "text": .string(wrong)], from: ben.link)
            guard await waitFor("\(tag) the lightning round's answer", 3, { g.phase == .bonus }) else { return }
            ok(!ana.last.has("left"), "\(tag) no clock on the phones once the answer is up")
            ok(g.players[0].score == anaScore + opts.last!, "\(tag) Ana wins her bet")
            ok(g.players[1].score == benScore - benOpts[1], "\(tag) Ben's wrong answer loses his bet (kids too): bet \(benOpts[1]), had \(benScore), now \(g.players[1].score)")
            ok(g.players[2].score == cyScore - cyOpts[1], "\(tag) Cy didn't answer: that loses the bet too: bet \(cyOpts[1]), had \(cyScore), now \(g.players[2].score)")
            ok(ana.last["bonus"]["res"]["ok"].bool == true && ana.last["bonus"]["answer"].string == right, "\(tag) phones hear how they did in the lightning round")
            guard await moveOn(g, tag) else { return }
        } else if g.phase == .reveal { guard await moveOn(g, tag) else { return } }
        else { ok(false, "\(tag) unexpected phase \(String(describing: g.phase))"); return }
    }
    ok(r == rounds, "\(tag) played all \(rounds) rounds (\(r))")
    ok(bonuses == rounds / 5 - (rounds % 5 == 0 && rounds >= 5 && 4 * (rounds / 5) >= rounds ? 1 : 0), "\(tag) \(bonuses) lightning rounds")
    ok(g.screen == .end && ana.last["phase"].string == "end", "\(tag) the end screen")
    ok(ana.last["suspense"].bool == true, "\(tag) the winner is kept secret while the podium builds")
    ok(g.nowPlaying == nil && g.podiumStep < 3, "\(tag) the winner's victory song (and its name) waits for the winner")
    guard await waitFor("\(tag) the podium", 5, { g.podiumStep == 3 && !g.hold }) else { return }
    let e = ana.last
    ok(e["rank"].int == 1 && e["board"].array?.first?["name"].string == "Ana" && e["suspense"].isNull, "\(tag) Ana wins: \(e["board"])")
    _ = await waitFor("\(tag) the victory song", 3, { g.nowPlaying != nil })
    ok(g.nowPlaying?.label == "Ana's victory song", "\(tag) Ana's victory song plays: \(String(describing: g.nowPlaying))")
    ok(sounds.played.contains(.roll) && sounds.played.contains(.fanfare), "\(tag) a drum roll, then the winner's fanfare")
    g.backToLobby()
    ok(ana.last["phase"].string == "lobby" && g.players.count == 3, "\(tag) back to the lobby, everyone still in")
    g.received(["t": "avatar", "avatar": "cowboy"], from: ben.link)
    ok(g.players[1].avatar == "cowboy", "\(tag) a new character between games")
    // the kids are up: clear the board; every phone goes back to joining, told why
    g.clearPlayers()
    ok(g.players.isEmpty && [ana, ben, cy].allSatisfy { $0.got.last?["t"].string == "kicked" && $0.got.last?["why"].string == "cleared" }, "\(tag) clear all players: the board is empty and every phone is told")
    g.received(["t": "answer", "text": "x"], from: ana.link)
    ok(g.players.isEmpty, "\(tag) a cleared phone's messages are ignored")
    let kid = Phone("Kid", "c-kid"); g.connected(kid.link); g.received(["t": "hello", "name": "Kid", "cid": "c-kid", "avatar": "dj", "ready": true], from: kid.link)
    ok(g.players.map(\.name) == ["Kid"], "\(tag) a new group joins the empty board")
    let back2 = Phone("Ana", "c-ana"); g.connected(back2.link); g.received(["t": "hello", "name": "Ana", "cid": "c-ana", "avatar": "diva", "ready": true], from: back2.link)
    ok(g.players.count == 2 && g.players[1].score == 0, "\(tag) a cleared player can join again, starting from 0")
}

/// The lobby's steps (who's playing, the music, joining) and the songs found while people join: Start game goes
/// straight to Round 1, Play again too (found during the podium), and New music or settings goes back through the steps.
@MainActor func setupSteps() async {
    let tag = "[setup]"
    let music = ClockMusic(); music.speed = 40
    let g = Game(content: content, music: music, sounds: SilentSounds(), store: MemoryStore(), finder: NoFinder(), lyrics: NoLyrics())
    g.demo = true; g.timeScale = 0.02
    g.setPrefs { $0.rounds = 5; $0.lead = 20; $0.level = 1; $0.answer = "type" }
    g.codeReady("TEST")
    ok(g.screen == .lobby && g.setup == .who, "\(tag) the lobby starts at who's playing")
    g.chooseMode(kids: true)
    ok(g.setup == .music && g.prefs.mode == "kids" && g.musicChoices.map(\.id) == ["main", "kidspop", "cartoons", "xmas"], "\(tag) kids: on to the music, four choices (\(g.musicChoices.map(\.id)))")
    g.stepBack(); ok(g.setup == .who, "\(tag) Menu goes back to who's playing")
    g.chooseMode(kids: false)
    ok(g.musicChoices.count == 11 && ["country", "hiphop", "punk", "onehit", "toons"].allSatisfy { id in g.musicChoices.contains { $0.id == id } } && !g.musicChoices.contains { ["kidspop", "cartoons"].contains($0.id) }, "\(tag) grown-ups: eleven music choices")
    ok(!g.prepReady && g.prepCount == 0, "\(tag) no songs are looked up before the music is picked")
    g.chooseMusic("country")
    ok(g.setup == .join && g.prefs.cat == "country" && g.theme == "country", "\(tag) country picked: on to joining")
    guard await waitFor("\(tag) the songs found while people join", 10, { g.prepReady }) else { return }
    ok(g.prepCount == 5 && g.prepNote.isEmpty, "\(tag) five songs ready (\(g.prepCount)) \(g.prepNote)")
    g.setPrefs { $0.answer = "mc" }
    ok(g.prepReady, "\(tag) the answer style doesn't change the songs, so they're kept")
    g.setPrefs { $0.level = 2 }
    ok(!g.prepReady, "\(tag) a new level finds the songs again")
    guard await waitFor("\(tag) the songs for the new level", 10, { g.prepReady }) else { return }
    g.setPrefs { $0.answer = "type" }
    let ana = Phone("Ana", "c-ana"), ben = Phone("Ben", "c-ben")
    for p in [ana, ben] { g.connected(p.link); g.received(["t": "hello", "name": .string(p.name), "cid": .string(p.cid), "avatar": "dj", "ready": true], from: p.link) }
    g.startGame()
    ok(g.screen == .round && g.phase == .ready && g.rounds.count == 5, "\(tag) Start game goes straight to Round 1 (screen \(g.screen), \(g.rounds.count) rounds)")
    let first = Set(g.rounds.map(\.song.id))
    g.endGame()
    ok(g.screen == .end, "\(tag) the end screen")
    guard await waitFor("\(tag) the next game's songs, found during the podium", 10, { g.prepReady }) else { return }
    g.playAgain()
    ok(g.screen == .round && g.phase == .ready && g.players.count == 2, "\(tag) Play again goes straight to Round 1, everyone still in")
    ok(first.isDisjoint(with: g.rounds.map(\.song.id)), "\(tag) Play again has new songs")
    // Exit (the corner button), at any point: the music stops, everyone's phone goes back to the lobby, still joined
    g.startRound()
    g.exitGame(toStart: false)
    ok(g.screen == .lobby && g.setup == .join && g.phase == nil && !g.playing && g.players.count == 2 && ana.last["phase"].string == "lobby", "\(tag) Exit to the lobby mid-game: the phones are back in the lobby, still in")
    guard await waitFor("\(tag) songs for the game after Exit", 10, { g.prepReady }) else { return }
    g.startGame()
    ok(g.screen == .round, "\(tag) a new game after Exit")
    g.exitGame(toStart: true)
    ok(g.screen == .lobby && g.setup == .who && g.nowPlaying == nil && g.players.count == 2 && ana.last["phase"].string == "lobby", "\(tag) Exit to the main screen mid-game: who's playing, the phones in the lobby")
    guard await waitFor("\(tag) songs for the game after that", 10, { g.prepReady }) else { return }
    g.startGame()
    g.endGame(); g.newGame()
    ok(g.screen == .lobby && g.setup == .who && g.players.count == 2 && ana.last["phase"].string == "lobby", "\(tag) New music or settings: back to who's playing, everyone still in")
    g.chooseMode(kids: true); ok(g.prefs.cat == "main", "\(tag) kids start on Disney & pop (\(g.prefs.cat))")
    g.stepBack(); g.chooseMode(kids: false)
    ok(g.prefs.cat == "country", "\(tag) grown-ups keep their last music after a look at the kids' (\(g.prefs.cat))")
    g.chooseMode(kids: false); g.chooseMusic("rock")
    ok(!g.prepReady && g.theme == "rock", "\(tag) new music: its songs are found")
    g.startGame()
    ok(g.screen == .loading, "\(tag) Start game before the songs are ready shows the loading screen")
    g.cancelLoading()
    ok(g.screen == .lobby && g.setup == .join, "\(tag) Cancel goes back to the join screen")
    guard await waitFor("\(tag) the songs go on being found after Cancel", 10, { g.prepReady }) else { return }
    g.startGame()
    let rockIds = Set((content.songs["rock"] ?? []).map(\.id))
    ok(g.screen == .round && rockIds.contains(g.current?.song.id ?? ""), "\(tag) then Start game goes straight to a rock Round 1")
    g.backToLobby()
    ok(g.setup == .join, "\(tag) ending a game from the remote goes back to the join screen")
    g.stepBack(); ok(g.setup == .music, "\(tag) Menu on the join screen goes back to the music")
}

/// The sets' painted lights (the Pop-Punk trial): where they are, how strong they run, and when they switch on.
@MainActor func stageLights() async {
    let tag = "[lights]"
    let punk = content.lights?["punk"]?.wide
    let walls = (punk?.washes ?? []) + (punk?.floor ?? [])
    let pts = (punk?.bulbs?.at ?? []) + (punk?.glints ?? []).map { [$0.x, $0.y] } + walls.map { [$0.x, $0.y] }
    ok(punk?.bulbs?.at.count == 9 && pts.allSatisfy { $0.count == 2 && $0.allSatisfy { (0.0...1.0).contains($0) } } && Set(walls.map(\.group)) == [0, 1],
       "\(tag) Pop-Punk: 9 bulbs, two walls taking turns, everything on the picture")
    ok(Set(content.lights?.keys.map { $0 } ?? []).isSubset(of: Set(content.categories.map(\.id))), "\(tag) lights only for sets the game has")
    let music = ClockMusic(); music.speed = 4
    let sounds = SilentSounds()
    let g = Game(content: content, music: music, sounds: sounds, store: MemoryStore(), finder: NoFinder(), lyrics: NoLyrics())
    g.demo = true; g.timeScale = 0.2
    g.setPrefs { $0.rounds = 3; $0.lead = 20; $0.level = 1; $0.answer = "type"; $0.mode = "adults"; $0.cat = "main" }
    g.codeReady("TEST")
    let clunks = { sounds.played.filter { $0 == .lightsOn }.count }
    ok(g.lightLevel == 1 && !g.hasLights, "\(tag) 90s pop has no lights yet; full strength in the lobby")
    g.chooseMode(kids: false); g.chooseMusic("rock")
    ok(clunks() == 0 && g.lightsOnAt == nil, "\(tag) no switching on for a set without lights")
    g.stepBack(); g.chooseMusic("punk")
    ok(g.hasLights && (g.lightsOnAt ?? .distantPast) > Date() && clunks() == 0, "\(tag) Pop-Punk picked: its lights wait for its picture to fade in")
    _ = await waitFor("\(tag) the clunk", 2, { clunks() == 1 })
    ok(clunks() == 1 && (g.lightsOnAt ?? .distantFuture) <= Date(), "\(tag) then they switch on, with the clunk")
    g.stepBack(); g.chooseMusic("punk"); g.stepBack(); g.chooseMusic("punk")
    _ = await waitFor("\(tag) the clunk again", 2, { clunks() == 2 })
    try? await Task.sleep(nanoseconds: 300_000_000)
    ok(clunks() == 2, "\(tag) picked again twice in a moment: on again, one clunk (\(clunks()))")
    g.stepBack(); g.chooseMusic("punk"); g.stepBack(); g.chooseMusic("rock")
    try? await Task.sleep(nanoseconds: 300_000_000)
    ok(clunks() == 2, "\(tag) picked, then another set straight away: no clunk (\(clunks()))")
    g.stepBack(); g.chooseMusic("punk")
    _ = await waitFor("\(tag) back to Pop-Punk", 2, { clunks() == 3 })
    let ana = Phone("Ana", "c-ana"); g.connected(ana.link); g.received(["t": "hello", "name": "Ana", "cid": "c-ana", "avatar": "dj", "ready": true], from: ana.link)
    guard await waitFor("\(tag) the Pop-Punk songs", 10, { g.prepReady }) else { return }
    g.startGame()
    _ = await waitFor("\(tag) the first round's clunk", 2, { clunks() == 4 })
    ok(g.screen == .round && g.phase == .ready && clunks() == 4 && g.lightLevel == 1, "\(tag) the first round's card switches them on again, at full strength")
    guard await waitFor("\(tag) the song to load", 5, { !g.cueing }) else { return }
    g.startRound(); g.tick()
    ok(g.phase == .live && abs(g.lightLevel - Game.calmLights) < 1e-9, "\(tag) calm while the song plays (\(g.lightLevel))")
    music.seek(to: (g.current?.at ?? 0) - 6.5)
    var seen: [Double] = [], burst = false
    guard await waitFor("\(tag) the last five ticks", 10, {
        g.tick()
        if g.phase == .live && g.incoming && seen.last != g.lightLevel { seen.append(g.lightLevel) }
        return g.phase == .reveal
    }) else { return }
    ok(seen.count == 5 && zip(seen, seen.dropFirst()).allSatisfy { $0 < $1 } && abs((seen.last ?? 0) - 1) < 1e-9, "\(tag) a step up with each of the last five ticks (\(seen))")
    ok(!g.lightsBurst && g.lightLevel == 1, "\(tag) time's up: full strength, no flash yet")
    guard await waitFor("\(tag) the reveal", 5, { if g.lightsBurst { burst = true }; return !g.hold }) else { return }
    ok(burst && !g.lightsBurst, "\(tag) the walls flash as the answer lands, once")
    let moved = await moveOn(g, tag)
    try? await Task.sleep(nanoseconds: 300_000_000)
    ok(moved && g.phase == .ready && clunks() == 4, "\(tag) round 2's card doesn't switch them on again")
}

@MainActor func liveSignal() async {
    let s = PeerSignal(), id = PeerHost.prefix + "ZZ" + PeerHost.newCode()
    var opened = false, failed = ""
    s.onOpen = { opened = true }; s.onFail = { failed = $0 }
    s.connect(id: id)
    _ = await waitFor("PeerJS server sign-in", 15, { opened || !failed.isEmpty })
    ok(opened, "signed in to 0.peerjs.com as \(id) \(failed)")
    let t = PeerSignal(); var taken = false
    t.onIdTaken = { taken = true }
    t.connect(id: id)
    _ = await waitFor("PeerJS says the code is taken", 15, { taken })
    ok(taken, "a second TV can't take the same code")
    s.close(); t.close()
}

// the podium's row below the stands comes up one at a time: up to six players, then "and N more" as one more step
ok([3, 4, 7, 9, 10, 12].map { Game.restSteps($0) } == [0, 1, 4, 6, 7, 7], "the podium builds 4th place down one at a time (\([3, 4, 7, 9, 10, 12].map { Game.restSteps($0) }))")

// every cartoon theme song (kids' and grown-ups') has its show, a cartoon or a TV show; a cover only when its album shows it
for cat in ["cartoons", "toons"] {
    let list = content.songs[cat] ?? [], cards = list.compactMap { content.film(for: $0) }
    ok(!list.isEmpty && cards.count == list.count && cards.allSatisfy { ["cartoon", "tv"].contains($0.kind) && !$0.from.isEmpty },
       "\(cat): all \(list.count) songs have the show's card (\(cards.count)), \(cards.filter { $0.art != nil }.count) with a cover")
}

let started = Date()
await playGame(mode: "adults", answer: "type", cat: "main", rounds: 10)
await playGame(mode: "adults", answer: "mc", cat: "rock", rounds: 5)
await playGame(mode: "kids", answer: "type", cat: "main", rounds: 6)
await playGame(mode: "kids", answer: "type", cat: "xmas", rounds: 3)
await playGame(mode: "kids", answer: "type", cat: "kidspop", rounds: 5)
await playGame(mode: "adults", answer: "mc", cat: "hiphop", rounds: 5)
await playGame(mode: "adults", answer: "type", cat: "punk", rounds: 5)
await playGame(mode: "adults", answer: "mc", cat: "onehit", rounds: 5)
await playGame(mode: "kids", answer: "type", cat: "cartoons", rounds: 5)
await playGame(mode: "adults", answer: "type", cat: "toons", rounds: 5)
await setupSteps()
await stageLights()
if args.contains("--live") { await liveSignal() }
print("\(passes) checks passed, \(fails) failed (\(String(format: "%.1f", Date().timeIntervalSince(started)))s)")
exit(fails == 0 ? 0 : 1)
