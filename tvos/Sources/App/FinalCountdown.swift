import AVFoundation
import MusicKit

// The final round's card: Apple's 30-second preview of "The Final Countdown" (Europe), played by the app's own audio engine,
// like the opening's music (Apple Music's player has the round's song waiting), faded out as the round starts.
// Fetched once and kept (Caches), decoded when a game starts. Without it, Tones plays a drum roll instead.
@MainActor final class FinalCountdown {
    static let shared = FinalCountdown()
    static let songID = "196480329"

    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private var buffer: AVAudioPCMBuffer?
    private var loading: Task<Bool, Never>?
    private var fading: Task<Void, Never>?
    private var attached = false

    /// Gets the preview (kept after the first time) and decodes it. Safe to call more than once.
    func load() async -> Bool {
        if buffer != nil { return true }
        if let l = loading { return await l.value }
        let t = Task { @MainActor in await self.fetch() }
        loading = t
        let ok = await t.value
        loading = nil
        return ok
    }
    private func fetch() async -> Bool {
        guard let file = await previewFile() else { return false }
        let b: AVAudioPCMBuffer? = await Task.detached(priority: .utility) {
            guard let f = try? AVAudioFile(forReading: file),
                  let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(f.length)),
                  (try? f.read(into: b)) != nil else { return nil }
            return b
        }.value
        guard let b, Double(b.frameLength) / b.format.sampleRate > 10 else {
            try? FileManager.default.removeItem(at: file) // a bad download: fetch it again next time
            return false
        }
        buffer = b
        return true
    }
    private func previewFile() async -> URL? {
        let saved = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("final-countdown-preview.m4a")
        if FileManager.default.fileExists(atPath: saved.path) { return saved }
        guard let url = await previewURL(),
              let got = try? await URLSession.shared.download(from: url),
              (got.1 as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        try? FileManager.default.removeItem(at: saved)
        guard (try? FileManager.default.moveItem(at: got.0, to: saved)) != nil else { return nil }
        return saved
    }
    private func previewURL() async -> URL? {
        guard await AppleMusicPlayer.authorize() else { return nil }
        let req = MusicCatalogResourceRequest<MusicKit.Song>(matching: \.id, equalTo: MusicItemID(FinalCountdown.songID))
        if let s = try? await req.response().items.first, let u = s.previewAssets?.first?.url { return u }
        // not in this country's catalog under that number: the album recording by name and length
        var search = MusicCatalogSearchRequest(term: "The Final Countdown Europe", types: [MusicKit.Song.self])
        search.limit = 10
        let found = (try? await search.response().songs) ?? []
        return found.first { s in
            let d = s.duration ?? 0
            return s.artistName.localizedCaseInsensitiveContains("Europe") && s.title.localizedCaseInsensitiveContains("Final Countdown")
                && !s.title.localizedCaseInsensitiveContains("live") && !s.title.localizedCaseInsensitiveContains("remix") && d > 230 && d < 320
        }?.previewAssets?.first?.url
    }

    /// Starts the preview from the top, fading in. False when there's nothing to play (not loaded yet, or no preview).
    func start() -> Bool {
        guard let b = buffer else { return false }
        if !attached { engine.attach(node); engine.connect(node, to: engine.mainMixerNode, format: b.format); attached = true }
        if !engine.isRunning { do { try engine.start() } catch { return false } }
        fading?.cancel()
        node.stop()
        node.volume = 0
        node.scheduleBuffer(b, at: nil, options: [], completionHandler: nil)
        node.play()
        fade(to: 0.8, over: 1)
        return true
    }
    /// Fades it out (the round has started, or the game is over).
    func stop() {
        guard attached, node.isPlaying else { return }
        fade(to: 0, over: 1.2, stop: true)
    }
    private func fade(to level: Float, over secs: Double, stop: Bool = false) {
        fading?.cancel()
        let from = node.volume, steps = max(1, Int(secs * 30))
        fading = Task { @MainActor in
            for k in 1...steps {
                try? await Task.sleep(nanoseconds: UInt64(secs / Double(steps) * 1e9))
                if Task.isCancelled { return }
                node.volume = from + (level - from) * Float(k) / Float(steps)
            }
            if stop { node.stop(); engine.stop() }
        }
    }
}
