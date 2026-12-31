import Foundation
import MusicKit

// The game's songs, played by the Apple TV's own Apple Music (the account signed in on the Apple TV).
// MusicKit signs the app's requests itself, so no developer token is kept in the app.

@MainActor final class AppleMusicPlayer: MusicControl {
    let player = ApplicationMusicPlayer.shared
    private var cuedId = ""
    private var loading = false
    private var cues = 0 // the newest load wins: one still loading when another starts (the lightning round's song, then
                         // the next round's) mustn't move the newer song's start or report it ready
    private var songs: [String: MusicKit.Song] = [:]

    static func authorize() async -> Bool {
        if MusicAuthorization.currentStatus == .authorized { return true }
        return await MusicAuthorization.request() == .authorized
    }

    func catalogSong(_ id: String) async -> MusicKit.Song? {
        if let s = songs[id] { return s }
        let req = MusicCatalogResourceRequest<MusicKit.Song>(matching: \.id, equalTo: MusicItemID(id))
        guard let s = try? await req.response().items.first else { return nil }
        songs[id] = s
        return s
    }
    /// Loads a song and waits at `start` seconds, ready to play the moment the host presses Start round.
    func cue(id: String, start: Double) async -> Bool {
        cues += 1
        let mine = cues
        loading = true
        defer { if mine == cues { loading = false } }
        guard await AppleMusicPlayer.authorize(), let song = await catalogSong(id), mine == cues else { return false }
        do {
            player.pause()
            player.queue = ApplicationMusicPlayer.Queue(for: [song])
            try await player.prepareToPlay()
            guard mine == cues else { return false }
            player.playbackTime = start
            cuedId = id
            return true
        } catch { return false }
    }
    func play() { Task { try? await player.play() } }
    func pause() { player.pause() }
    func seek(to t: Double) { player.playbackTime = t }
    var currentTime: Double { player.playbackTime }
    var isPlaying: Bool { player.state.playbackStatus == .playing }
    var isLoading: Bool { loading }
}

/// Apple Music API calls (catalog search), signed by MusicKit.
enum AppleAPI {
    static func fetch(_ path: String) async throws -> JV {
        guard let url = URL(string: "https://api.music.apple.com" + path) else { throw CatalogError(status: 400) }
        do {
            let res = try await MusicDataRequest(urlRequest: URLRequest(url: url)).response()
            return try JSONValue.parse(res.data)
        } catch let e as MusicDataRequest.Error {
            throw CatalogError(status: e.status)
        }
    }
    static var country: String?
    static func storefront() async -> String {
        if let c = country { return c }
        let c = (try? await MusicDataRequest.currentCountryCode) ?? "us"
        country = c
        return c
    }
}
