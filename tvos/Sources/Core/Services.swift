import Foundation

// What the game needs from the Apple TV, so the same game logic runs in the app, in the tests and on a Linux machine.

/// The song player (Apple Music on the Apple TV; a silent clock in tests and the demo).
@MainActor public protocol MusicControl: AnyObject {
    /// Load a song so it starts at `start` the moment play() is called. Returns false if it can't be played.
    func cue(id: String, start: Double) async -> Bool
    func play()
    func pause()
    func seek(to t: Double)
    var currentTime: Double { get }
    var isPlaying: Bool { get }
    /// Still loading or seeking (the game waits instead of calling the song broken)
    var isLoading: Bool { get }
}

/// A recording found in Apple's catalog.
public struct CatalogHit: Codable, Equatable {
    public var id: String; public var dur: Double; public var art: String
    public init(id: String, dur: Double, art: String) { self.id = id; self.dur = dur; self.art = art }
}
public struct CatalogError: Error { public var status: Int; public init(status: Int) { self.status = status } }

/// Finds the studio recording whose length matches the synced lyrics (apple.js search()).
public protocol SongFinder { func find(_ song: Song, durations: [Double]) async throws -> CatalogHit? }
/// Synced lyrics versions of a song (lrclib.net).
public protocol LyricsSource {
    func options(_ song: Song) async throws -> [LyricOption]
    /// Every synced version of a song, whether or not a question's line is in it (the lightning round's music).
    func sheets(_ song: Song) async throws -> [LyricOption]
}
public extension LyricsSource { func sheets(_ song: Song) async throws -> [LyricOption] { try await options(song) } }

public struct LrclibLyrics: LyricsSource {
    public init() {}
    public func options(_ song: Song) async throws -> [LyricOption] { try await Lyrics.options(song) }
    public func sheets(_ song: Song) async throws -> [LyricOption] { try await Lyrics.options(song, keepAll: true) }
}

/// The game's little sounds (common.js tone(): short, quiet, made in code).
public enum Fx: Equatable { case lock, tick(last: Bool), sting, chord, fanfare, miss, zap, ask, right(Int), wrong, stand(Int), bonusTick,
    /// the lightning round's thunderclap; the final round's music: fetched (once a game), started on the card, faded out
    thunder, finaleLoad, finale(Bool),
    /// the podium's breath before the winner: a drum roll that speeds up and swells
    roll,
    /// moving on from a song: rises for half a second (the song stops at its peak), then falls away
    swoosh,
    /// the set's lights switching on: a big light switch thrown (Lights.swift)
    lightsOn }
@MainActor public protocol Sounds: AnyObject { func play(_ fx: Fx) }

/// Saved between games: settings, last night's code, songs already found (so the next game loads faster).
public protocol KeyValueStore: AnyObject {
    func data(_ key: String) -> Data?
    func set(_ data: Data?, _ key: String)
}
public extension KeyValueStore {
    func get<T: Decodable>(_ key: String, _ fallback: T) -> T { data(key).flatMap { try? JSONDecoder().decode(T.self, from: $0) } ?? fallback }
    func put<T: Encodable>(_ key: String, _ value: T) { set(try? JSONEncoder().encode(value), key) }
}
public final class DefaultsStore: KeyValueStore {
    let d: UserDefaults
    public init(_ d: UserDefaults = .standard) { self.d = d }
    public func data(_ key: String) -> Data? { d.data(forKey: key) }
    public func set(_ data: Data?, _ key: String) { d.set(data, forKey: key) }
}

/// The Apple TV's store. tvOS gives an app only about 500 KB of UserDefaults, and going over it closes the app: the song
/// cache (about 2 KB a song, with its timed lyrics) passed that after a few 20-round games, and from then on the app
/// force-closed at every new song found, even after a restart. So the big things live in files in the app's Caches folder
/// (no such limit; tvOS may clear it when space runs short, and the songs are simply found again), and the settings
/// (a few small values) stay in UserDefaults. A value too big for UserDefaults goes to a file too, whatever its key.
public final class DeviceStore: KeyValueStore {
    public static let fileKeys: Set<String> = ["cache"]
    static let maxDefaults = 32 * 1024
    let d: UserDefaults, dir: URL
    public init(_ d: UserDefaults = .standard, dir: URL? = nil) {
        self.d = d
        self.dir = dir ?? (FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first ?? URL(fileURLWithPath: NSTemporaryDirectory())).appendingPathComponent("btl-store", isDirectory: true)
        try? FileManager.default.createDirectory(at: self.dir, withIntermediateDirectories: true)
        // builds before this kept the song cache in UserDefaults: move it to its file and free UserDefaults
        for k in d.dictionaryRepresentation().keys where Self.fileKeys.contains(k) || (d.data(forKey: k)?.count ?? 0) > Self.maxDefaults {
            if let v = d.data(forKey: k), (try? Data(contentsOf: file(k))) == nil { try? v.write(to: file(k), options: .atomic) }
            d.removeObject(forKey: k)
        }
    }
    func file(_ key: String) -> URL { dir.appendingPathComponent(key.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "_", options: .regularExpression) + ".json") }
    public func data(_ key: String) -> Data? { d.data(forKey: key) ?? (try? Data(contentsOf: file(key))) }
    public func set(_ data: Data?, _ key: String) {
        if let data, !Self.fileKeys.contains(key), data.count <= Self.maxDefaults { d.set(data, forKey: key); try? FileManager.default.removeItem(at: file(key)); return }
        d.removeObject(forKey: key)
        if let data { try? data.write(to: file(key), options: .atomic) } else { try? FileManager.default.removeItem(at: file(key)) }
    }
}
public final class MemoryStore: KeyValueStore {
    var m: [String: Data] = [:]
    public init() {}
    public func data(_ key: String) -> Data? { m[key] }
    public func set(_ data: Data?, _ key: String) { m[key] = data }
}

/// A phone's link to the TV.
public final class PhoneLink: Hashable {
    public let id: String
    public var send: (JV) -> Void
    public init(id: String, send: @escaping (JV) -> Void) { self.id = id; self.send = send }
    public static func == (a: PhoneLink, b: PhoneLink) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }
}

/// A silent player that keeps time like a song would (tests and the demo).
@MainActor public final class ClockMusic: MusicControl {
    var pos = 0.0, startedAt: Date? = nil
    public var cued: [String] = []
    public var speed = 1.0 // tests play songs faster
    public init() {}
    public func cue(id: String, start: Double) async -> Bool { cued.append(id); pos = start; startedAt = nil; return true }
    public func play() { if startedAt == nil { startedAt = Date() } }
    public func pause() { pos = currentTime; startedAt = nil }
    public func seek(to t: Double) { pos = t; if startedAt != nil { startedAt = Date() } }
    public var currentTime: Double { pos + (startedAt.map { Date().timeIntervalSince($0) * speed } ?? 0) }
    public var isPlaying: Bool { startedAt != nil }
    public var isLoading: Bool { false }
}
@MainActor public final class SilentSounds: Sounds { public init() {}; public var played: [Fx] = []; public func play(_ fx: Fx) { played.append(fx) } }
