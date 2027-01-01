import Foundation

// Finding a song in Apple's catalog: the studio recording whose length matches the synced lyrics (apple.js search()).
// The request itself is made by the app (MusicKit signs it); this part only builds it and picks the best result.

public struct AppleCatalog: SongFinder {
    /// Fetches an Apple Music API path (e.g. "/v1/catalog/us/search?...") and returns the JSON, or throws CatalogError.
    public var fetch: (String) async throws -> JV
    public var storefront: () async -> String
    public init(storefront: @escaping () async -> String, fetch: @escaping (String) async throws -> JV) { self.storefront = storefront; self.fetch = fetch }

    public func find(_ song: Song, durations: [Double]) async throws -> CatalogHit? {
        let title = song.title.replacingOccurrences(of: "\\(.*?\\)", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        let term = (title + " " + song.artistName).addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        let sf = await storefront()
        let path = "/v1/catalog/\(sf)/search?types=songs&limit=20&term=\(term)"
        // Apple turns away quick bursts (sometimes as "not allowed"): wait and try again before giving up.
        var json: JV = .null
        for t in 0..<4 {
            do { json = try await fetch(path); break }
            catch let e as CatalogError where [401, 403, 429, 500, 502, 503].contains(e.status) && t < 3 {
                try await Task.sleep(nanoseconds: UInt64(2_500_000_000 * Double(t + 1)))
            }
        }
        return AppleCatalog.best(json["results"]["songs"]["data"].array ?? [], song: song, durations: durations)
    }

    static func norm(_ s: String) -> String {
        let folded = s.lowercased().folding(options: .diacriticInsensitive, locale: nil).replacingOccurrences(of: "&", with: " and ")
        let cleaned = folded.replacingOccurrences(of: "[^a-z0-9]+", with: " ", options: .regularExpression)
        return " " + cleaned.trimmingCharacters(in: .whitespaces) + " "
    }
    static let bad = try! NSRegularExpression(pattern: "\\b(live|cover|remix(?:ed|es)?|karaoke|instrumental|sped|slowed|8d|nightcore|acoustic|tribute|made famous|in the style|re-?recorded|demo|a cappella|acc?app?ella|reprise)\\b", options: [.caseInsensitive])
    /// a film's soundtrack in another language (Disney's Spanish, Japanese... editions), or a story album with narration over the songs
    static let other = try! NSRegularExpression(pattern: "\\b(japanese|korean|mandarin|cantonese|chinese|thai|hindi|tamil|spanish|espa[nñ]ol|castellano|latino|latinoamericano|banda sonora|bande originale|fran[cç]ais|french|deutsch|german|italiano|italian|portugu[eê]s|brasil|polski|nederlands|dutch|songs and story|read-?along|storyteller|story ?book)\\b", options: [.caseInsensitive])
    static func has(_ re: String, _ s: String, ci: Bool = true) -> Bool { s.range(of: re, options: ci ? [.regularExpression, .caseInsensitive] : .regularExpression) != nil }

    /// Scores Apple's results like the web game: matching length, the artist, the plain album cut over live/remix/cover takes.
    public static func best(_ items: [JV], song: Song, durations: [Double]) -> CatalogHit? {
        let title = song.title.replacingOccurrences(of: "\\(.*?\\)", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        let artist = song.artistName
        let wants = durations.filter { $0 > 0 }
        let words = Array(norm(title).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init).filter { $0.count > 2 && !["the", "and", "you", "your"].contains($0) }.prefix(4))
        // the artist's first real word; for initials ("T.I.") the whole name
        let first = norm(artist).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init).first { $0.count > 1 && $0 != "the" }
        let who = first.map { " " + $0 } ?? (norm(artist) == "  " ? "" : norm(artist))
        // a kids' song (k-, kp-, kc-, and the kids' lightning songs: bolt-k…) never plays its explicit version: the clean edit, or none
        let kids = song.id.hasPrefix("k-") || song.id.hasPrefix("kp-") || song.id.hasPrefix("kc-") || song.id.hasPrefix("bolt-k")
        struct Scored { var hit: CatalogHit; var gap: Double; var name: String; var score: Double }
        let scored: [Scored] = items.map { it in
            let a = it["attributes"], dur = (a["durationInMillis"].number ?? 0) / 1000, name = a["name"].string ?? "", album = a["albumName"].string ?? ""
            let gap = wants.isEmpty ? 0 : wants.map { abs(dur - $0) }.min()!
            var score = -gap * 2
            // a live, remixed or covered take (but not a song whose own title has the word: "Live and Let Die")
            func off(_ s: String, _ re: NSRegularExpression = bad) -> Bool { let x = s.lowercased().components(separatedBy: title.lowercased()).joined(separator: " "); return re.firstMatch(in: x, range: NSRange(x.startIndex..., in: x)) != nil }
            if off(name) || off(album) { score -= 60 }
            if off(name, other) || off(album, other) { score -= 60 }
            if has("\\b(edit|version|mix)\\b", name) { score -= 3 }
            if has("\\[|\\bfeat\\.|\\(with ", name) { score -= 3 }
            if has("\\b(hits|best of|collection|essentials?|anthology|compilation|now that|\\d0'?s)\\b", album) && !norm(album).contains(norm(artist)) { score -= 2 }
            let an = norm(a["artistName"].string ?? "").trimmingCharacters(in: .whitespaces), want = norm(artist).trimmingCharacters(in: .whitespaces)
            if an == want || an.hasPrefix(want + " and ") || an.hasPrefix(want + ",") { score += 4 }
            if !who.isEmpty && norm(a["artistName"].string ?? "").contains(who) { score += 20 } else { score -= 40 }
            if kids && a["contentRating"].string == "explicit" { score -= 100 }
            let art = (a["artwork"]["url"].string ?? "").replacingOccurrences(of: "{w}", with: "300").replacingOccurrences(of: "{h}", with: "300")
            return Scored(hit: CatalogHit(id: it["id"].string ?? "", dur: dur, art: art), gap: gap, name: name, score: score)
        }
        let ok = scored.filter { v in
            (wants.isEmpty || v.gap <= 4) && words.filter { norm(v.name).contains(" " + $0 + " ") }.count >= Int((Double(words.count) / 2).rounded(.up)) && v.score > -30 && !v.hit.id.isEmpty
        }
        // highest score first; ties keep Apple's order (a stable sort, like the web game's)
        return ok.enumerated().sorted { $0.element.score != $1.element.score ? $0.element.score > $1.element.score : $0.offset < $1.offset }.first?.element.hit
    }
}
