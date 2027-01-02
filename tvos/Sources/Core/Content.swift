import Foundation

// The game's questions, characters and victory songs. They come from the web game's own files (songs*.js, trivia.js,
// art/roster.js, looks.js), turned into one data file by tools/make-tvos-data.js when the app is built, so the
// Apple TV always asks the same questions as the web game.

public struct Song: Codable, Equatable {
    public var id: String
    public var lv: Int?
    public var title: String
    public var artist: String
    public var q: String
    public var lq: String?
    public var a: String
    public var alt: [String]
    public var c: [String]

    enum CodingKeys: String, CodingKey { case id, lv, title, artist, q, lq, a, alt, c }
    public init(from d: Decoder) throws {
        let k = try d.container(keyedBy: CodingKeys.self)
        id = try k.decode(String.self, forKey: .id)
        lv = try k.decodeIfPresent(Int.self, forKey: .lv)
        title = try k.decode(String.self, forKey: .title)
        artist = try k.decode(String.self, forKey: .artist)
        q = (try? k.decode(String.self, forKey: .q)) ?? ""
        lq = try? k.decodeIfPresent(String.self, forKey: .lq)
        a = (try? k.decode(String.self, forKey: .a)) ?? ""
        alt = (try? k.decodeIfPresent([String].self, forKey: .alt)) ?? []
        c = (try? k.decodeIfPresent([String].self, forKey: .c)) ?? []
    }
    public init(id: String, lv: Int? = nil, title: String, artist: String, q: String, lq: String? = nil, a: String, alt: [String] = [], c: [String] = []) {
        self.id = id; self.lv = lv; self.title = title; self.artist = artist; self.q = q; self.lq = lq; self.a = a; self.alt = alt; self.c = c
    }
    /// The artist's name as shown and searched (a leading * marks a soundtrack credit in the question bank)
    public var artistName: String { artist.hasPrefix("*") ? String(artist.dropFirst()) : artist }
}

public struct Trivia: Codable, Equatable {
    public var id: String
    public var song: String
    public var artist: String
    public var q: String
    public var a: String
    public var c: [String]
}

public struct CharacterInfo: Codable, Equatable {
    public var id: String
    public var label: String
    public var portrait: String // "art/c/<id>.webp"
    public var accent: String   // "#rrggbb"
    public var kidPortrait: String? = nil // "art/ck/<id>.webp": the same character as a kid, for Kids games
    /// The portrait to show: the kid version in a Kids game
    public func picture(kids: Bool) -> String { kids ? kidPortrait ?? portrait : portrait }
}

public struct Category: Codable, Equatable { public var id: String; public var label: String; public var bg: String }

/// The film or TV show a song is from, and its soundtrack album's cover in Apple Music ("{w}x{h}" in the address), if Apple has one.
public struct Film: Codable, Equatable { public var from: String; public var kind: String; public var art: String? }

public struct Content: Codable {
    public var songs: [String: [Song]]          // main, kids, xmas, club, eighties, rock, screen
    public var trivia: [String: [Trivia]]       // by theme: main, xmas, kids, club, eighties, rock, screen
    public var characters: [CharacterInfo]
    public var categories: [Category]
    public var moments: [String: String]        // lightning, final, winner → background picture
    public var winSets: [String: [String]]      // character id, "b-vinyl"..., "photo" → five song ids
    public var grownUp: [String]                // victory songs not played in a kids game
    public var joinBase: String                 // the page guests' phones open: <joinBase>?join=CODE
    public var films: [String: Film]?           // TV & movie hits and kids' films, by title in lower-case letters and digits (songs-from.js)
    public var lights: [String: SetLights]?     // the sets whose painted lights come alive, by theme (lights.json)

    public static func load(from data: Data) throws -> Content { try JSONDecoder().decode(Content.self, from: data) }

    // ---------- lookups (looks.js, art.js) ----------
    public func character(_ id: String?) -> CharacterInfo? {
        guard let id else { return nil }
        let old = ["boyband": "boy-band-singer", "hammer": "party-dancer", "popstar": "pop-star", "girlpower": "girl-power", "grunge": "grunge-rocker", "punk": "punk-rebel", "disco": "disco-king"]
        return characters.first { $0.id == id } ?? old[id].flatMap { o in characters.first { $0.id == o } }
    }
    /// ART.isValid: a known character id (an old one maps to its new self), or nil
    public func validAvatar(_ id: String?) -> String? { character(id)?.id }

    public func film(for s: Song) -> Film? { films?[s.title.lowercased().replacingOccurrences(of: "[^a-z0-9]", with: "", options: .regularExpression)] }

    /// every song list, grown-ups' first
    public static let shelves = ["main", "eighties", "club", "rock", "screen", "country", "hiphop", "punk", "onehit", "toons", "xmas", "kids", "kidspop", "cartoons"]
    public var allSongs: [Song] { Content.shelves.flatMap { songs[$0] ?? [] } }
    /// looks.js songById: the first list a song id appears in wins (as there)
    public func song(id: String) -> Song? {
        for k in Content.shelves { if let s = songs[k]?.first(where: { $0.id == id }) { return s } }
        return nil
    }
}

// ---------- player looks (looks.js) ----------
public enum Looks {
    public static let badges = ["vinyl", "phones", "mic", "bolt", "star", "wave"]
    public static let badgeNames = ["Record", "Headphones", "Mic", "Bolt", "Star", "Sound wave"]
    public static func badgeSlot(_ v: JV) -> Int? { if let n = v.int, n >= 0, n < badges.count { return n }; return nil }
    public static func slot(_ v: JV) -> Int { if let n = v.int, n >= -1, n <= 3 { return n }; return 0 }
    /// A selfie the phone sent: a small JPEG as a data URL
    public static func okPhoto(_ v: JV) -> String? {
        guard let s = v.string, s.count < 150000, s.hasPrefix("data:image/jpeg;base64,") else { return nil }
        let b64 = s.dropFirst("data:image/jpeg;base64,".count)
        return !b64.isEmpty && b64.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "+" || $0 == "/" || $0 == "=") }) ? s : nil
    }
    /// Each player's light colour comes from their name, so the TV and their phone agree.
    public static let colors = ["#b395ff", "#59f2dd", "#ff7eb6", "#ffb86b", "#7cc4ff", "#c9ff3f", "#ff8f6b", "#e6a8ff"]
    public static func nameHash(_ name: String) -> UInt32 {
        var h: UInt32 = 7
        var n = name
        if n.hasSuffix(" (here)") { n.removeLast(7) }
        // JavaScript: for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0 (one step per code point, its first UTF-16 unit)
        for u in n.lowercased().unicodeScalars { let unit = u.value > 0xFFFF ? 0xD800 + ((u.value - 0x10000) >> 10) : u.value; h = h &* 31 &+ unit }
        return h
    }
    public static func initial(_ name: String) -> String {
        let t = name.trimmingCharacters(in: .whitespaces)
        return t.first.map { String($0).uppercased() } ?? "?"
    }
}
