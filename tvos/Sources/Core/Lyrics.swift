import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

// Time-synced lyrics from lrclib.net (free, no key), the same as common.js: where in a recording the answer is sung,
// so the countdown ends on the line.

public struct LyricLine: Codable, Equatable { public var t: Double; public var text: String }
public struct Hit: Codable, Equatable { public var i: Int; public var at: Double }
/// One synced-lyrics version of a song (different recordings have different timing).
public struct LyricOption: Codable { public var lines: [LyricLine]; public var duration: Double; public var hits: [Hit] }

public enum Lyrics {
    static let stampRe = try! NSRegularExpression(pattern: "\\[(\\d+):(\\d+(?:\\.\\d+)?)\\]")
    static let tagRe = try! NSRegularExpression(pattern: "\\[[^\\]]*\\]")

    public static func parseLrc(_ text: String) -> [LyricLine] {
        var out: [LyricLine] = []
        // split by code point: in Swift "\r\n" is one character, so splitting on "\n" alone would miss it
        for raw in text.unicodeScalars.split(separator: "\n", omittingEmptySubsequences: false) {
            var scalars = String.UnicodeScalarView(raw)
            if scalars.last == "\r" { scalars.removeLast() }
            let line = String(scalars)
            let ns = line as NSString, range = NSRange(location: 0, length: ns.length)
            let stamps = stampRe.matches(in: line, range: range)
            let words = tagRe.stringByReplacingMatches(in: line, range: range, withTemplate: "").trimmingCharacters(in: .whitespacesAndNewlines)
            if stamps.isEmpty || words.isEmpty { continue }
            for m in stamps {
                let mins = Double(ns.substring(with: m.range(at: 1))) ?? 0, secs = Double(ns.substring(with: m.range(at: 2))) ?? 0
                out.append(LyricLine(t: mins * 60 + secs, text: words))
            }
        }
        // JavaScript's sort is stable: lines with the same time keep their order
        return out.enumerated().sorted { $0.element.t != $1.element.t ? $0.element.t < $1.element.t : $0.offset < $1.offset }.map(\.element)
    }

    /// The moments the answer is sung where the question describes, in song order.
    public static func locateAll(_ lines: [LyricLine], _ song: Song) -> [Hit] { contextHits(lines, song, moments(lines, song)) }
    /// The answer and its other accepted forms, normalised ("hey jude").
    static func targets(_ song: Song) -> [String] {
        ([song.a] + song.alt).map { Answers.norm($0).trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }
    /// Every moment the answer (or another accepted form of it) is sung, whatever the line is about, in song order.
    /// Without `strict`, the same as the web copy's locateAll (CoreCheck compares them), which also counts a line just
    /// before the answer's line when the answer is found in the two joined: a "♪" line, or the end of a short line.
    /// `strict` (for what's already been sung) leaves those out: they aren't earlier times the answer is sung.
    public static func moments(_ lines: [LyricLine], _ song: Song, strict: Bool = false) -> [Hit] {
        let targets = targets(song)
        var hits: [Hit] = []
        for i in lines.indices {
            let line = Answers.norm(lines[i].text), joined = Answers.norm(lines[i].text + " " + (i + 1 < lines.count ? lines[i + 1].text : ""))
            let len = line.utf16.count, blank = line.trimmingCharacters(in: .whitespaces).isEmpty
            for tgt in targets {
                var pos = index(of: " " + tgt + " ", in: line), inLine = true
                if pos < 0 {
                    // strict: the joined line counts only when the answer starts in this line and runs on into the next
                    if strict && blank { continue }
                    pos = index(of: " " + tgt + " ", in: joined); inLine = false
                    if pos < 0 || (strict && pos >= len - 1) { continue }
                }
                let next = i + 1 < lines.count ? lines[i + 1].t : lines[i].t + 4
                let dur = min(max(next - lines[i].t, 0.5), 8)
                var h: Hit
                if inLine || pos < len { h = Hit(i: i, at: lines[i].t + dur * (Double(pos) / Double(len))) }
                else {
                    let after = i + 2 < lines.count ? lines[i + 2].t : next + 4
                    let nDur = min(max(after - next, 0.5), 8)
                    h = Hit(i: i + 1, at: next + nDur * (Double(pos - len) / Double(Answers.norm(lines[i + 1].text).utf16.count)))
                }
                if hits.isEmpty || h.at - hits[hits.count - 1].at > 1 { hits.append(h) } // same moment found twice via the joined line
                break
            }
        }
        return hits
    }
    static func index(of needle: String, in hay: String) -> Int {
        guard let r = hay.range(of: needle) else { return -1 }
        return hay.utf16.distance(from: hay.utf16.startIndex, to: r.lowerBound)
    }

    static let ctxStop: Set<String> = Set("what who whom where when why how which does do did is are was were be been and but so or if then than that this these those there here i im me my you youre your he hes him his she shes her they them their we our us it its a an the of to in on at for with from by as up out about into over all just not no yes oh ooh yeah says say sings sing sang wants want will would can could cant wont dont gonna got get gets like one".split(separator: " ").map(String.init))
    static let leadParen = try! NSRegularExpression(pattern: "^\\(.*?\\)")

    /// Keep only the moments that match what the question describes (the answer word can be sung in other lines too).
    public static func contextHits(_ lines: [LyricLine], _ song: Song, _ hits: [Hit]) -> [Hit] {
        if hits.count < 2 || lines.isEmpty { return hits }
        let ans = Set(Answers.norm(([song.a] + song.alt).joined(separator: " ")).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init))
        let qText = song.lq.map { $0.isEmpty ? song.q : $0 } ?? song.q // ("lq || q", as on the web)
        let stripped = leadParen.stringByReplacingMatches(in: qText, range: NSRange(location: 0, length: (qText as NSString).length), withTemplate: "")
        var seen = Set<String>(), q: [String] = []
        for w in Answers.norm(stripped).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init) where w.count > 2 && !ctxStop.contains(w) && !ans.contains(w) && !seen.contains(w) {
            seen.insert(w); q.append(w)
        }
        if q.isEmpty { return hits }
        func score(_ h: Hit) -> Int {
            let own = h.i >= 0 && h.i < lines.count ? Answers.norm(lines[h.i].text) : Answers.norm("")
            let prev = h.i - 1 >= 0 && h.i - 1 < lines.count ? Answers.norm(lines[h.i - 1].text) : Answers.norm("")
            return q.reduce(0) { n, w in n + (own.contains(" " + w + " ") ? 2 : prev.contains(" " + w + " ") ? 1 : 0) }
        }
        let scored = hits.map { ($0, score($0)) }, best = scored.map(\.1).max() ?? 0
        if best == 0 { return hits }
        let need = Int((Double(best) * 0.75).rounded(.up))
        return scored.filter { $0.1 >= need }.map(\.0)
    }

    /// When to stop the countdown (`hits`: the moments that match the question). The answer mustn't be given away
    /// before it: not sung after the music starts `lead` seconds early (any time it's sung, a chorus repeat too), and
    /// not written in a line the TV shows on the way. Prefer moments well into the song, and vary which one.
    public static func pickHit(_ hits: [Hit], lines: [LyricLine], song: Song, lead: Double, minCountdown: Double, random: (Int) -> Int = { Int.random(in: 0..<$0) }) -> Hit? {
        let all = moments(lines, song, strict: true)
        let ok = hits.filter { h in
            h.at >= minCountdown && !givenAway(h, start: lead > 0 ? max(0, h.at - lead) : 0, lines: lines, song: song, moments: all)
        }
        let deep = ok.filter { $0.at >= max(45, lead + 5) }
        let pool = deep.isEmpty ? ok : deep
        return pool.isEmpty ? nil : pool[random(pool.count)]
    }

    /// Whether the answer comes before the moment `h` once the music starts at `start`: sung (an earlier moment after
    /// the music starts), or on screen (the TV shows the line playing when the music starts and the one before it,
    /// then each line in turn up to the answer line).
    public static func givenAway(_ h: Hit, start: Double, lines: [LyricLine], song: Song, moments: [Hit]) -> Bool {
        if moments.contains(where: { $0.at < h.at - 1 && $0.at >= start - 1 }) { return true }
        let first = max(0, (lines.lastIndex { $0.t <= start } ?? 0) - 1), last = min(h.i, lines.count)
        guard first < last else { return false }
        let tg = targets(song)
        for i in first..<last {
            let line = Answers.norm(lines[i].text)
            let both = i + 1 < last ? Answers.norm(lines[i].text + " " + lines[i + 1].text) : line
            if tg.contains(where: { both.contains(" " + $0 + " ") }) { return true }
        }
        return false
    }

    /// Which of a line's words (split at spaces) are the answer, wherever it comes in the line, so the TV can hide
    /// them all (one answer can be sung twice in a line).
    public static func answerWords(_ words: [String], song: Song) -> Set<Int> {
        var tokens: [(String, Int)] = []
        for (k, w) in words.enumerated() { for t in Answers.norm(w).split(separator: " ") { tokens.append((String(t), k)) } }
        var out = Set<Int>()
        for tgt in targets(song).map({ $0.split(separator: " ").map(String.init) }) where !tgt.isEmpty && tgt.count <= tokens.count {
            for s in 0...(tokens.count - tgt.count) where (0..<tgt.count).allSatisfy({ tokens[s + $0].0 == tgt[$0] }) {
                for j in 0..<tgt.count { out.insert(tokens[s + j].1) }
            }
        }
        return out
    }

    // ---------- lrclib.net ----------
    public static func options(_ song: Song, session: URLSession = .shared, firstOnly: Bool = false, keepAll: Bool = false) async throws -> [LyricOption] {
        let artist = song.artist.hasPrefix("*") ? String(song.artist.dropFirst()) : song.artist
        let title = song.title.replacingOccurrences(of: "\\(.*?\\)", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        var c = URLComponents(string: "https://lrclib.net/api/search")!
        c.queryItems = [URLQueryItem(name: "track_name", value: title), URLQueryItem(name: "artist_name", value: artist)]
        var req = URLRequest(url: c.url!, timeoutInterval: 12)
        req.setValue("BeatTheLine-AppleTV (https://github.com/joshgleb/beat-the-line)", forHTTPHeaderField: "User-Agent")
        // The lyrics site turns away quick bursts of requests: wait and try again (up to 4 times) instead of skipping the song.
        var body: Data? = nil, status = 0
        for t in 0..<4 {
            do {
                let (d, r) = try await session.data(for: req)
                status = (r as? HTTPURLResponse)?.statusCode ?? 0
                if status == 200 { body = d; break }
                if status < 429 && status != 408 { break }
            } catch { if Task.isCancelled { throw error } }
            try await Task.sleep(nanoseconds: UInt64(1_500_000_000 * Double(t + 1)))
        }
        guard let body else { throw NSError(domain: "lyrics", code: status) }
        let aN = Answers.norm(artist).trimmingCharacters(in: .whitespaces)
        // not the words of a version in another language, or of a reprise (unless the song itself is one)
        let other = "\\b(japanese|korean|spanish|espa[nñ]ol|castellano|latino|fran[cç]ais|french|deutsch|german|italiano|portugu[eê]s|reprise)\\b"
        let foreign = { (s: String) in s.range(of: other, options: [.regularExpression, .caseInsensitive]) != nil }
        let list = (try JSONValue.parse(body).array ?? []).filter { r in
            r["syncedLyrics"].string?.isEmpty == false && r["instrumental"].bool != true
                && !(foreign((r["trackName"].string ?? "") + " " + (r["albumName"].string ?? "")) && !foreign(song.title))
        }
        // the artist's own versions first (a stable sort, like the web game's)
        let ordered = list.enumerated().sorted { x, y in
            let a = Answers.norm(x.element["artistName"].string ?? "").contains(aN), b = Answers.norm(y.element["artistName"].string ?? "").contains(aN)
            return a != b ? a : x.offset < y.offset
        }.map(\.element)
        var out: [LyricOption] = []
        for r in ordered {
            let lines = parseLrc(r["syncedLyrics"].string ?? "")
            let duration = r["duration"].number ?? 0
            if duration > 0, let last = lines.last, last.t < duration * 0.5 { continue } // squashed or broken timing
            let hits = locateAll(lines, song)
            if !hits.isEmpty || keepAll { out.append(LyricOption(lines: lines, duration: duration, hits: hits)); if firstOnly { break } }
        }
        return out
    }
}

extension Lyrics {
    /// Where the chorus first comes in, `early` seconds ahead (lines of 3 words or more). nil when no line comes back.
    public static func chorusStart(_ lines: [LyricLine], early: Double = 6) -> Double? {
        var count: [String: Int] = [:], first: [String: Double] = [:]
        for l in lines {
            let k = Answers.norm(l.text).trimmingCharacters(in: .whitespaces)
            guard k.split(separator: " ").count >= 3 else { continue }
            count[k, default: 0] += 1
            if first[k] == nil { first[k] = l.t }
        }
        // the chorus's lines come back the most: of those sung at least half as often as the most repeated one, the earliest
        let most = count.values.max() ?? 0
        guard let at = count.filter({ $0.value >= max(2, (most + 1) / 2) }).compactMap({ first[$0.key] }).min() else { return nil }
        return max(0, at - early)
    }

    /// The answer line split around the answer (tv.js lyricHtml): (before, the answer as sung, after).
    /// nil when the answer can't be found word for word: then the whole line is hidden.
    public static func answerParts(_ text: String, answer: String) -> (String, String, String)? {
        var parts: [String] = [], cur = "", space: Bool? = nil
        for ch in text { let w = ch.isWhitespace; if space != nil && w != space { parts.append(cur); cur = "" }; cur.append(ch); space = w }
        if !cur.isEmpty { parts.append(cur) }
        let tgt = Answers.norm(answer).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init)
        guard !tgt.isEmpty else { return nil }
        let nw = parts.map { Answers.norm($0).trimmingCharacters(in: .whitespaces) }
        for s in 0..<nw.count {
            var k = s, j = 0, idx: [Int] = []
            while k < nw.count && j < tgt.count {
                if nw[k].isEmpty { k += 1; continue }
                if nw[k] != tgt[j] { break }
                idx.append(k); k += 1; j += 1
            }
            if j == tgt.count, let a = idx.first, let b = idx.last {
                return (parts[..<a].joined(), parts[a...b].joined(), parts[(b + 1)...].joined())
            }
        }
        return nil
    }
}
