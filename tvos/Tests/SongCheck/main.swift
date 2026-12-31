import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import Core

// Loads real games the way the Apple TV does, without playing them: the app's own code looks up each song's synced
// lyrics (lrclib.net) and finds the matching recording in Apple's catalog, for every category. Then every victory song.
//   AM_TOKEN=<Apple Music developer token> SongCheck <data.json> [rounds]
// The token is the web beta's (tools/ keeps none): Apple only accepts it from the game's web address, sent as Origin.
// On the Apple TV, MusicKit signs the same catalog requests itself.

let args = CommandLine.arguments
guard args.count >= 2, let token = ProcessInfo.processInfo.environment["AM_TOKEN"], !token.isEmpty else {
    print("usage: AM_TOKEN=<token> SongCheck <data.json> [rounds]"); exit(2)
}
let content = try Content.load(from: Data(contentsOf: URL(fileURLWithPath: args[1])))
let wanted = args.count > 2 ? Int(args[2]) ?? 10 : 10

func appleFetch(_ path: String) async throws -> JV {
    var req = URLRequest(url: URL(string: "https://api.music.apple.com" + path)!)
    req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    req.setValue("https://joshgleb.github.io", forHTTPHeaderField: "Origin")
    let (data, res) = try await URLSession.shared.data(for: req)
    let status = (res as? HTTPURLResponse)?.statusCode ?? 0
    guard status == 200 else { throw CatalogError(status: status) }
    return try JSONValue.parse(data)
}
let finder = AppleCatalog(storefront: { "us" }, fetch: appleFetch)

var fails = 0
@MainActor final class Phone {
    var link: PhoneLink!
    init(_ cid: String) { link = PhoneLink(id: cid) { _ in } }
}

@MainActor func loadGame(mode: String, cat: String, level: Int) async {
    let g = Game(content: content, music: ClockMusic(), sounds: SilentSounds(), store: MemoryStore(), finder: finder, lyrics: LrclibLyrics())
    g.setPrefs { $0.mode = mode; $0.cat = cat; $0.level = level; $0.rounds = wanted; $0.lead = 45; $0.answer = "type" }
    g.codeReady("TEST")
    for (k, name) in ["Ana", "Ben"].enumerated() {
        let p = Phone("c\(k)"); g.connected(p.link)
        g.received(["t": "hello", "name": .string(name), "cid": .string("c\(k)"), "avatar": "dj", "ready": true], from: p.link)
    }
    let t0 = Date()
    g.startGame()
    while g.screen == .loading && Date().timeIntervalSince(t0) < 600 { try? await Task.sleep(nanoseconds: 200_000_000) }
    let secs = Int(Date().timeIntervalSince(t0))
    let tag = "\(mode) \(cat) level \(level)"
    if g.screen != .round {
        fails += 1
        print("FAIL \(tag): no game after \(secs) s. \(g.setupMsg) \(g.loadText)")
        return
    }
    let n = g.rounds.count
    let ok = n >= wanted
    if !ok { fails += 1 }
    print("\(ok ? "PASS" : "FAIL") \(tag): \(n) of \(wanted) songs ready in \(secs) s \(g.note)")
    for r in g.rounds { print("   \(r.videoId)  line at \(Int(r.at)) s  \(r.song.title) · \(r.song.artistName)") }
}

@MainActor func victorySongs() async {
    var found = 0, missing: [String] = []
    let ids = Array(Set(content.winSets.values.flatMap { $0 })).sorted()
    for id in ids {
        guard let s = content.song(id: id) else { missing.append("\(id) (not in the library)"); continue }
        try? await Task.sleep(nanoseconds: 350_000_000)
        let opts = (try? await LrclibLyrics().options(s)) ?? []
        var hit = opts.isEmpty ? nil : try? await finder.find(s, durations: opts.map(\.duration))
        if hit == nil { hit = try? await finder.find(s, durations: []) }
        if hit != nil { found += 1 } else { missing.append("\(s.title) · \(s.artistName)") }
    }
    let ok = missing.isEmpty
    if !ok { fails += 1 }
    print("\(ok ? "PASS" : "FAIL") victory songs: \(found) of \(ids.count) found in Apple's catalog" + (ok ? "" : ". Missing: " + missing.joined(separator: "; ")))
}

/// Every lightning-round question: the song that plays under it, where it starts, and whether it gives the answer away.
@MainActor func lightningSongs() async {
    let g = Game(content: content, music: ClockMusic(), sounds: SilentSounds(), store: MemoryStore(), finder: finder, lyrics: LrclibLyrics())
    var found = 0, missing: [String] = [], other = 0
    let all = content.trivia.sorted { $0.key < $1.key }.flatMap { k, v in v.map { (k, $0) } }
    for (theme, t) in all {
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard let s = await g.lightningSong(t, theme: theme) else { missing.append("\(theme) \(t.id) \(t.song) · \(t.artist)"); continue }
        found += 1
        let same = Answers.norm(s.title) == Answers.norm(t.song)
        if !same { other += 1 }
        print("   \(theme) \(t.id)  \(s.id)  from \(Int(s.start)) s  \(s.title) · \(s.artist)\(same ? "" : "   (asked about \(t.song), answer \(t.a))")")
    }
    let ok = missing.isEmpty
    if !ok { fails += 1 }
    print("\(ok ? "PASS" : "FAIL") lightning songs: \(found) of \(all.count) found (\(other) swapped for another song by the artist)" + (ok ? "" : ". Missing: " + missing.joined(separator: "; ")))
}

let configs: [(String, String, Int)] = [
    ("adults", "main", 1), ("adults", "main", 2), ("adults", "main", 3), ("adults", "main", 4),
    ("adults", "club", 1), ("adults", "eighties", 1), ("adults", "rock", 1), ("adults", "screen", 1), ("adults", "xmas", 1),
    ("kids", "main", 1), ("kids", "xmas", 1),
]
let only = ProcessInfo.processInfo.environment["ONLY"] ?? ""
for (mode, cat, level) in configs where only.isEmpty || "\(mode)-\(cat)-\(level)".contains(only) {
    await loadGame(mode: mode, cat: cat, level: level)
}
if only.isEmpty || only == "wins" { await victorySongs() }
if only.isEmpty || only == "lightning" { await lightningSongs() }
print(fails == 0 ? "ALL PASS" : "\(fails) FAILED")
exit(fails == 0 ? 0 : 1)
