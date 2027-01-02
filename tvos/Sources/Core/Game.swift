import Foundation
import Observation

// The game on the Apple TV: a port of the web game's tv.js (lobby, rounds, answers, the reveal, the lightning round,
// the podium, victory songs). It speaks the same messages to the phones as tv.js, so the phone page is unchanged:
//   phone → TV: hello, look, avatar, answer, emote, bet, pick
//   TV → phone: state (one per player, after every change), kicked

public struct Prefs: Codable, Equatable {
    public var rounds = 10, lead = 45, level = 1
    public var mode = "adults", answer = "type", cat = "main"
    public init() {}
}

public enum Screen: Equatable { case lobby, loading, round, end }
/// The lobby's three steps before a game: who's playing, the music, then joining (code, players, settings, Start game).
public enum Setup: Equatable { case who, music, join }
public enum Phase: String { case ready, live, reveal, bet, trivia, bonus, end }

@Observable public final class Player: Identifiable {
    public let id: String
    public var name: String
    public var score = 0
    public var avatar = ""          // a character id, or "" (still picking, or a selfie/badge)
    public var prop = 0
    public var photo: String? = nil // a selfie (data URL), kept only for this game
    public var badge: Int? = nil
    public var win: String? = nil   // their victory song pick
    public var ready = true         // finished making their look
    public var online = true
    public var streak = 0
    public var prevStreak = 0
    public var emotes = 0           // bumps each time they tap their character
    @ObservationIgnored var link: PhoneLink?
    init(id: String, name: String) { self.id = id; self.name = name }
}

public struct Round {
    public var song: Song
    public var videoId: String      // Apple Music song id
    public var art: String
    public var lines: [LyricLine]
    public var i: Int
    public var at: Double
    public var hits: [Hit]
    public var dur: Double
    public var start = 0.0
    public var choices: [String]? = nil
    public var fastest: String? = nil
}

public struct Answer {
    public var id: String, name: String, text: String
    public var ok: Bool
    public var bonus: Int
    public var left: Double
    public var double: Bool
    public var miss: Int
    public var pts = 0
}

public struct BonusResult { public var bet: Int, pick: String?, ok: Bool, pts: Int }
public struct Bonus {
    public var t: Trivia
    public var bets: [String: Int] = [:]
    public var picks: [String: String] = [:]
    public var res: [String: BonusResult] = [:]
    public var choices: [String]
}

/// A song saved for next time (tv.js cache entry)
struct Found: Codable { var a: String; var videoId: String; var art: String; var lines: [LyricLine]; var i: Int; var at: Double; var hits: [Hit]; var dur: Double }
struct Cache: Codable {
    var found: [String: Found] = [:]   // song id → round data
    var failed: [String: Date] = [:]   // song id → no lyrics match (tried again after two weeks)
    var vids: [String: String] = [:]   // "title|artist" → Apple id (every question about a song shares one recording)
    var durs: [String: Double] = [:]   // Apple id → length
    var none: [String: Date] = [:]     // "title|artist" → no matching recording (tried again after two weeks)
    var wins: [String: WinFound] = [:] // victory songs found without usable lyrics
}
struct WinFound: Codable { var videoId: String; var art: String; var at: Double }
/// The lightning round's music: a recording, where to start it, and which song it is.
public struct LightningSong: Equatable { public var id: String; public var start: Double; public var title: String; public var artist: String }

@MainActor @Observable public final class Game {
    // ---------- set up by the app ----------
    @ObservationIgnored public let content: Content
    @ObservationIgnored public let music: MusicControl
    @ObservationIgnored public let sounds: Sounds
    @ObservationIgnored let store: KeyValueStore
    @ObservationIgnored var bolts: [String: LightningSong] = [:] // trivia id → the lightning round's music, once found
    @ObservationIgnored let finder: SongFinder
    @ObservationIgnored let lyrics: LyricsSource
    @ObservationIgnored public var demo = false      // test/demo: made-up rounds, no lookups
    @ObservationIgnored public var calm = false      // reduced motion: build-ups jump to the end

    public init(content: Content, music: MusicControl, sounds: Sounds, store: KeyValueStore, finder: SongFinder, lyrics: LyricsSource) {
        self.content = content; self.music = music; self.sounds = sounds; self.store = store; self.finder = finder; self.lyrics = lyrics
        prefs = store.get("prefs", Prefs())
    }

    // ---------- what the screen shows ----------
    public var screen: Screen = .lobby
    public var prefs: Prefs { didSet { store.put("prefs", prefs) } }
    public internal(set) var players: [Player] = []
    public var code = ""
    public var netStatus = "Connecting…"
    public var setupMsg = ""
    public var loadText = ""
    public var loadFrac = 0.0
    public internal(set) var setup: Setup = .who
    // the next game's songs, found in the background while people join (and during the podium, for Play again)
    public internal(set) var prepCount = 0              // songs ready so far
    public internal(set) var prepReady = false          // finished looking
    public internal(set) var prepNote = ""              // why there aren't enough songs, once it has finished

    public internal(set) var rounds: [Round] = []
    public internal(set) var idx = 0
    public internal(set) var phase: Phase? = nil
    public internal(set) var answers: [String: Answer] = [:]
    public internal(set) var fastest: String? = nil
    public internal(set) var hold = false
    public internal(set) var bonus: Bonus? = nil
    public internal(set) var kids = false
    public internal(set) var mc = false
    public var note = ""                               // a line under the round title ("Found 7 songs this time.")
    public internal(set) var cueing = false             // the round's song is still loading
    public internal(set) var songInfo = ""              // "Here it comes…", "That song wouldn't play. Skipping…"
    public internal(set) var playing = false            // a song is playing in a round
    // live round
    public internal(set) var left = 0.0
    public internal(set) var progress = 1.0
    public internal(set) var lyricIndex = -1
    public internal(set) var sungWords = 0
    public var incoming: Bool { phase == .live && left <= 5 && left > 0 }
    // reveal build-up: 0 time's up, 1 the answer, 2 rows one by one, 3 settled
    public internal(set) var revealStep = 3
    public internal(set) var rowsShown = 0
    public internal(set) var before: [String: Int] = [:]
    public internal(set) var prevRank: [String: Int] = [:]
    public internal(set) var chatting = false
    // lightning round and podium
    public internal(set) var bonusLeft = 0
    public internal(set) var bonusTotal = 1
    public internal(set) var podiumStep = 3            // 0 nothing up, 1 third, 2 second, 3 the winner
    public internal(set) var restShown = 99            // the podium: how many of 4th place down are up (last place first)
    public internal(set) var betsIn = false            // the lightning round: bets closed, the question comes in a moment
    public internal(set) var lightsOnAt: Date? = nil   // when the set's lights last switched on (Lights.swift)
    @ObservationIgnored var askedAt = Date.distantPast // when the lightning question went up
    @ObservationIgnored public var betsInSecs = 2.0    // the lightning round: "Bets are in!" before the question (the simulator's pictures hold it longer)
    @ObservationIgnored var pendingWin: (name: String, song: Song)? = nil // the victory song, cued, waiting for the winner
    public internal(set) var nowPlaying: (label: String, title: String, artist: String)? = nil
    public internal(set) var problem = ""

    @ObservationIgnored var cache = Cache()
    @ObservationIgnored var links: [PhoneLink: Player] = [:]
    @ObservationIgnored var seq = 0                    // cancels the build-ups and timers of an earlier step
    @ObservationIgnored var lastSent = -1
    @ObservationIgnored var lastTick = -1
    @ObservationIgnored var fixAt = Date.distantPast
    @ObservationIgnored var bonusAt: Set<Int> = []
    @ObservationIgnored var bonusDone: Set<Int> = []
    @ObservationIgnored var triviaQueue: [Trivia] = []
    @ObservationIgnored var prepTask: Task<Void, Never>? = nil
    @ObservationIgnored var prepKey = ""                // the settings the songs being found are for
    @ObservationIgnored var prepped: (key: String, rounds: [Round], problem: String)? = nil
    @ObservationIgnored var prepSerial = 0
    @ObservationIgnored var cacheLoaded = false
    @ObservationIgnored var lastCat: [String: String] = [:]   // each of grown-ups and kids keeps its last music
    @ObservationIgnored var startWhenReady = false      // Start game was pressed before the songs were ready
    @ObservationIgnored var lastEmote: [String: Date] = [:]
    @ObservationIgnored var victoryId: String? = nil
    @ObservationIgnored public var random: (Int) -> Int = { Int.random(in: 0..<max(1, $0)) }
    @ObservationIgnored public var timeScale = 1.0     // tests run the game's timers faster
    @ObservationIgnored var leaving = false            // the swoosh is playing out the song before the next round
    public static let swooshPeak = 0.5                 // when the song stops, once the swoosh has swelled

    /// the final round's music has started (once a game)
    @ObservationIgnored var finaleCued = false

    public static let minCountdown = 10.0
    static let WIN = 500, SPEED = 500, WRONG = -250
    static let betSecs = 20, pickSecs = 15
    /// the lightning round: how long Don't wait (or ⏯) is ignored once the question is up
    static let askGuardSecs = 2.0

    // ---------- small helpers ----------
    public var theme: String { prefs.mode == "kids" ? (prefs.cat == "xmas" ? "xmas" : ["kidspop", "cartoons"].contains(prefs.cat) ? prefs.cat : "kids") : prefs.cat }
    public var catShort: String {
        ["main": prefs.mode == "kids" ? "Disney & pop" : "90s pop", "club": "2000s club", "eighties": "80s", "rock": "Classic rock", "screen": "TV & movies", "country": "Country", "hiphop": "Hip-hop & R&B", "punk": "Pop-punk", "onehit": "One-hit wonders", "toons": "Cartoon classics", "kidspop": "Clean pop", "cartoons": "Cartoons", "xmas": "Christmas"][prefs.cat] ?? ""
    }
    public var current: Round? { rounds.indices.contains(idx) ? rounds[idx] : nil }
    /// TV & movie hits, kids' films and the cartoon theme songs (kids' and grown-ups'): the film or show the round's song is
    /// from, shown on the round card and during the song
    public var film: Film? { guard let s = current?.song, ["screen", "cartoons", "toons"].contains(prefs.cat) || (prefs.mode == "kids" && prefs.cat != "kidspop") else { return nil }; return content.film(for: s) }
    public var isDouble: Bool { rounds.count > 1 && idx == rounds.count - 1 }
    public func ranked() -> [Player] { players.enumerated().sorted { $0.element.score != $1.element.score ? $0.element.score > $1.element.score : $0.offset < $1.offset }.map(\.element) }
    public func player(_ id: String?) -> Player? { players.first { $0.id == id } }
    public var joinURL: String { content.joinBase + "?join=" + code }
    func shuffle<T>(_ a: [T]) -> [T] { var a = a; if a.count > 1 { for i in stride(from: a.count - 1, to: 0, by: -1) { a.swapAt(i, random(i + 1)) } }; return a }
    func later(_ secs: Double, _ f: @escaping () -> Void) {
        let s = seq, wait = max(0, secs * timeScale)
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(wait * 1e9))
            guard let self, self.seq == s else { return }
            f()
        }
    }
    func stopAll() { seq += 1; hold = false; chatting = false; leaving = false; betsIn = false; pendingWin = nil }

    // ---------- the lobby ----------
    public func hostCode() -> String { store.get("hostcode", "") }
    public func codeReady(_ c: String) { code = c; store.put("hostcode", c); netStatus = "Ready for players" }

    public func connected(_ link: PhoneLink) { links[link] = nil }
    public func disconnected(_ link: PhoneLink) {
        if let p = links[link] { if p.link === link { p.online = false; p.link = nil }; links[link] = nil }
    }
    public func received(_ m: JV, from link: PhoneLink) {
        if m["t"].string == "hello" { hello(m, link); return }
        if let p = links[link] { playerMessage(p, m) }
    }
    func uniqueName(_ n: String) -> String {
        var name = n, k = 2
        while players.contains(where: { $0.name.lowercased() == name.lowercased() }) { name = "\(n) \(k)"; k += 1 }
        return name
    }
    func hello(_ m: JV, _ link: PhoneLink) {
        var name = String((m["name"].string ?? "Player").prefix(16)).trimmingCharacters(in: .whitespaces)
        if name.isEmpty { name = "Player" }
        let cid = m["cid"].string ?? (m["cid"].int.map(String.init) ?? "")
        var me = players.first { !cid.isEmpty && $0.id == cid } ?? players.first { $0.name.lowercased() == name.lowercased() && !$0.online }
        if let p = me { p.name = name; p.avatar = content.validAvatar(m["avatar"].string) ?? ""; p.online = true }
        else {
            let p = Player(id: cid.isEmpty ? String(Double.random(in: 0..<1)) : cid, name: uniqueName(name))
            p.avatar = content.validAvatar(m["avatar"].string) ?? ""
            players.append(p); me = p
        }
        let p = me!
        if let old = p.link, old !== link { links[old] = nil }
        p.link = link; links[link] = p
        if m.has("prop") { p.prop = Looks.slot(m["prop"]) }
        if m.has("badge") { p.badge = Looks.badgeSlot(m["badge"]) }
        if m.has("win") { p.win = okWin(m["win"]) }
        if let ph = Looks.okPhoto(m["photo"]) { p.photo = ph }
        p.ready = m["ready"].bool ?? true // finished their look (an older phone doesn't say: counts as ready)
        broadcast()
    }
    public func kick(_ id: String) {
        guard let p = player(id) else { return }
        p.link?.send(["t": "kicked"])
        if let l = p.link { links[l] = nil }
        players.removeAll { $0.id == id }
        broadcast()
    }
    /// Clear all players (the grown-ups' game is over and the kids are up, say): every phone goes back to the join
    /// screen, told why, and the board is empty for a new group. Only between games.
    public func clearPlayers() {
        guard phase == nil || phase == .end || screen == .lobby else { return }
        for p in players {
            p.link?.send(["t": "kicked", "why": "cleared"])
            if let l = p.link { links[l] = nil }
        }
        players.removeAll()
        setupMsg = ""
        broadcast()
    }
    func playerMessage(_ p: Player, _ m: JV) {
        switch m["t"].string {
        case "answer": answer(p, m["text"].string ?? "")
        case "emote": emote(p)
        case "bet": placeBet(p, m["amount"].number ?? 0)
        case "pick": pickBonus(p, m["text"].string ?? "")
        case "avatar" where phase == nil || phase == .end || screen == .lobby:
            p.avatar = content.validAvatar(m["avatar"].string) ?? ""; p.photo = nil; p.badge = nil; broadcast()
        case "look":
            if m.has("photo") { p.photo = Looks.okPhoto(m["photo"]) }
            if m.has("prop") { p.prop = Looks.slot(m["prop"]) }
            if m.has("badge") { p.badge = Looks.badgeSlot(m["badge"]) }
            if m.has("win") { p.win = okWin(m["win"]) }
            if m.has("ready") { p.ready = m["ready"].bool ?? false }
            broadcast()
        default: break
        }
    }
    func emote(_ p: Player) {
        if let t = lastEmote[p.id], Date().timeIntervalSince(t) < 1.2 { return }
        lastEmote[p.id] = Date(); p.emotes += 1
    }
    /// Settings changed: everyone's frame switches to the new category; on the join screen the next game's songs
    /// are found again for the new settings.
    public func setPrefs(_ f: (inout Prefs) -> Void) {
        var p = prefs; f(&p)
        if p.mode == "kids" && !["main", "kidspop", "cartoons", "xmas"].contains(p.cat) { p.cat = "main" }
        if p.mode != "kids" && ["kidspop", "cartoons"].contains(p.cat) { p.cat = "main" }
        let was = theme; prefs = p
        if was != theme { broadcast() }
        if screen == .lobby && setup == .join { prepareSongs() }
    }
    /// The music choices for who's playing: (category id, name).
    public var musicChoices: [(id: String, name: String)] {
        prefs.mode == "kids" ? [("main", "Disney & pop"), ("kidspop", "Clean pop hits"), ("cartoons", "Cartoon theme songs"), ("xmas", "Christmas")]
            : [("main", "90s pop"), ("club", "2000s club & dance"), ("eighties", "80s"), ("rock", "Classic rock"), ("screen", "TV & movie hits"),
               ("country", "Country"), ("hiphop", "Hip-hop & R&B"), ("punk", "Pop-punk & alt rock"), ("onehit", "One-hit wonders"), ("toons", "Cartoon classics"), ("xmas", "Christmas")]
    }
    /// Step 1: grown-ups or kids. On to the music, where each keeps its own last pick.
    public func chooseMode(kids: Bool) {
        let mode = kids ? "kids" : "adults"
        lastCat[prefs.mode] = prefs.cat
        let cat = lastCat[mode]
        setPrefs { $0.mode = mode; if let c = cat { $0.cat = c } }
        setup = .music
    }
    /// Step 2: the music. On to joining, and the songs start loading.
    public func chooseMusic(_ cat: String) {
        setPrefs { $0.cat = cat }; lastCat[prefs.mode] = cat; setup = .join; prepareSongs()
        lightsUp() // a set with lights switches them on as it's picked
    }
    /// The remote's Menu button in the lobby: a step back (from the join screen to the music, from the music to who's playing).
    public func stepBack() { if setup == .join { setup = .music } else if setup == .music { setup = .who } }
    /// The settings that change which songs a game gets.
    var songsKey: String { "\(prefs.mode)|\(prefs.cat)|\(prefs.level)|\(prefs.rounds)|\(prefs.lead)" }

    // ---------- victory songs (looks.js) ----------
    func winKey(_ p: Player) -> String {
        if p.photo != nil { return "photo" }
        if let b = p.badge { return "b-" + Looks.badges[b] }
        if let a = content.validAvatar(p.avatar), content.winSets[a] != nil { return a }
        return "photo"
    }
    public func winList(_ p: Player) -> [Song] { (content.winSets[winKey(p)] ?? []).compactMap { content.song(id: $0) } }
    public func winSong(_ p: Player, kids: Bool) -> Song? {
        let l = winList(p)
        if let pick = l.first(where: { $0.id == p.win }), !(kids && content.grownUp.contains(pick.id)) { return pick }
        return l.first
    }
    func okWin(_ v: JV) -> String? { guard let id = v.string, content.winSets.values.contains(where: { $0.contains(id) }) else { return nil }; return id }

    // ---------- telling the phones what's happening ----------
    public func broadcast(extra: [String: JV] = [:]) {
        let r = current, ph = phase
        let suspense = hold && (ph == .reveal || ph == .end)
        let list = ranked()
        let board: JV = .array(list.map { ["name": .string($0.name), "score": .int($0.score), "avatar": .string($0.avatar), "badge": JV($0.badge), "photo": .bool($0.photo != nil)] })
        for p in players {
            guard let link = p.link else { continue }
            var s: [String: JV] = [
                "t": "state", "phase": .string(ph?.rawValue ?? "lobby"),
                "you": ["name": .string(p.name), "score": .int(p.score), "avatar": .string(p.avatar), "streak": .int(p.streak), "prop": .int(p.prop), "photo": .bool(p.photo != nil), "badge": JV(p.badge)],
                "theme": .string(theme), "round": .int(ph != nil ? idx + 1 : 0), "total": .int(ph != nil ? rounds.count : 0), "board": board,
                "double": .bool(ph != nil && isDouble), "rank": .int((list.firstIndex { $0 === p } ?? 0) + 1),
            ]
            for (k, v) in extra { s[k] = v }
            if suspense { s["suspense"] = true }
            if let r, ph != nil, ph != .ready, ph != .end { s["question"] = .string(r.song.q) }
            if ph == .live, let r {
                s["locked"] = .bool(answers[p.id] != nil); if let c = r.choices { s["choices"] = JV(c) }
                s["np"] = ["title": .string(r.song.title), "artist": .string(r.song.artistName)] // what's playing, as on the TV
            }
            s["kids"] = .bool(ph != nil ? kids : prefs.mode == "kids") // phones show kid portraits in a Kids game, the lobby included
            if let b = bonus, let ph, [.bet, .trivia, .bonus].contains(ph) {
                s["round"] = 0
                s["question"] = .string(ph == .bet ? "How much do you bet?" : b.t.q)
                var o: [String: JV] = ["song": .string("\(b.t.song) · \(b.t.artist)"), "options": .array(betOptions(p).map { .int($0) }), "bet": JV(b.bets[p.id]), "picked": JV(b.picks[p.id])]
                if ph == .bet && betsIn { o["closed"] = true } // bets are in: no bet buttons, the question is coming
                if ph != .bet { o["choices"] = JV(b.choices) }
                if ph != .bonus && bonusLeft > 0 { s["left"] = .int(bonusLeft); s["of"] = .int(bonusTotal) } // the TV's clock, on the phones
                if ph == .bonus {
                    o["answer"] = .string(b.t.a)
                    if let x = b.res[p.id] { o["res"] = ["bet": .int(x.bet), "pick": JV(x.pick), "ok": .bool(x.ok), "pts": .int(x.pts)] }
                }
                s["bonus"] = .object(o)
            }
            if ph == .reveal, let r {
                s["answer"] = .string(r.song.a); s["song"] = .string("\(r.song.title) · \(r.song.artistName)")
                s["fastest"] = .string(player(fastest)?.name ?? "")
                if let a = answers[p.id] { s["result"] = ["ok": .bool(a.ok), "pts": .int(a.pts), "text": .string(a.text)] } else { s["result"] = .null }
            }
            link.send(.object(s))
        }
    }
}
