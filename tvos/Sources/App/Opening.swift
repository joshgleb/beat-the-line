import SwiftUI
import AVFoundation
import MusicKit

// The opening, as in the web game's Apple copy (intro.js, intro.css): each time the app starts, a short intro cut to the beat of
// "Better Off Alone" (four words, the 12 characters on their stages, the logo landing on the drop), then the lobby.
// The music is Apple's 30-second preview of the song, played by the app itself (AVAudioEngine), never by the game's
// Apple Music player, which is left alone for the game's songs. The pictures follow the audio clock.
// Afterwards the song plays on at half volume, looping on the beat under the lobby (up to 3 minutes), and fades out when a
// game starts. No music (not signed in, no internet)? The same intro runs silently. Any button on the remote skips it.

@MainActor @Observable final class Opening {
    static let beat = 60.0 / 137
    /// the intro: beats 0-3 the words, 4-15 the characters, 16 the logo lands, 19 it clears (0.7 s)
    static let length = 19 * beat + 0.7
    enum Phase { case waiting, playing, done }
    private(set) var phase: Phase = .done
    var showing: Bool { phase != .done }
    /// tests: the intro held at this moment (seconds), for screenshots
    @ObservationIgnored var fixed: Double? = nil
    @ObservationIgnored private var t0 = Date()
    @ObservationIgnored private var music: OpeningMusic?
    @ObservationIgnored private var run = 0
    @ObservationIgnored private let test: Bool

    init(test: Bool) { self.test = test }

    /// seconds into the intro: from the music when it plays, else from the clock
    func clock() -> Double {
        if let f = fixed { return f }
        if let m = music, phase == .playing { return m.position ?? -0.05 }
        return Date().timeIntervalSince(t0)
    }

    func start(_ content: Content) {
        run += 1
        let me = run
        music?.fade(to: 0, over: 0.3, stop: true); music = nil
        fixed = test ? 0 : nil
        phase = .waiting
        Task { @MainActor in
            await Opening.preload(content)
            var m: OpeningMusic? = nil
            if !test {
                let candidate = OpeningMusic()
                Task { @MainActor in candidate.ready = await candidate.load() }
                let until = Date().addingTimeInterval(7)
                while candidate.ready == nil && Date() < until { try? await Task.sleep(nanoseconds: 100_000_000) }
                if candidate.ready == true, me == run, phase == .waiting, candidate.play() { m = candidate }
            }
            guard me == run, phase == .waiting else { m?.fade(to: 0, over: 0.3, stop: true); return }
            music = m; t0 = Date(); phase = .playing
            if test { return } // the screenshots move it along, then end it
            while me == run && phase == .playing {
                if clock() >= Opening.length { finish(); break }
                try? await Task.sleep(nanoseconds: 50_000_000)
            }
        }
    }

    /// The intro is over (or skipped): the lobby, with the song playing on quieter for a while.
    func finish() {
        guard phase != .done else { return }
        withAnimation(.easeOut(duration: 0.4)) { phase = .done }
        guard let m = music else { return }
        m.fade(to: 0.5, over: 3)
        let me = run
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 180_000_000_000)
            if me == run, music === m { m.fade(to: 0, over: 8, stop: true); music = nil }
        }
    }

    /// A game is starting: the song fades out.
    func gameStarted() {
        if phase != .done { phase = .done }
        music?.fade(to: 0, over: 0.8, stop: true); music = nil
    }

    /// Every stage and portrait decoded before the intro starts, so no beat is late.
    static func preload(_ content: Content) async {
        let paths = cuts.flatMap { c in [content.characters.first { $0.id == c.0 }?.portrait, stage(c.1, content)].compactMap { $0 } }
        let base = Bundle.main.resourceURL
        let todo = paths.filter { Art.cache[$0] == nil }
        let images: [(String, UIImage)] = await Task.detached(priority: .userInitiated) {
            todo.compactMap { p in
                guard let u = base?.appendingPathComponent(p), let i = UIImage(contentsOfFile: u.path) else { return nil }
                return (p, i.preparingForDisplay() ?? i)
            }
        }.value
        for (p, i) in images { Art.cache[p] = i }
    }

    /// The 12 characters, each on a stage from the game (intro.js CUTS).
    static let cuts: [(String, String)] = [("pop-star", "main"), ("dj", "club"), ("hair-metal-rocker", "rock"), ("disco-king", "eighties"),
        ("cowboy", "screen"), ("girl-power", "xmas"), ("punk-rebel", "lightning"), ("party-dancer", "kids"), ("boy-band-singer", "club"),
        ("grunge-rocker", "rock"), ("country-queen", "final"), ("diva", "winner")]
    static func stage(_ key: String, _ content: Content) -> String? {
        content.moments[key] ?? content.categories.first { $0.id == key }?.bg
    }
}

/// Apple's 30-second preview of "Better Off Alone" (about 1:10 to 1:40 of the single): a beat every 0.438 s, the drop and
/// first sung line at 1.733 s, then phrases of 16 beats. The intro starts on the 2nd phrase, so the logo lands on the 3rd;
/// afterwards it loops phrases 1 to 3, on the beat.
@MainActor final class OpeningMusic {
    static let songID = "1631123438"
    static let p1 = 1.7329, phraseBeat = 0.438
    static func phrase(_ n: Double) -> Double { p1 + n * 16 * phraseBeat }

    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private var buffer: AVAudioPCMBuffer?
    private var fading: Task<Void, Never>?

    /// set once load() is over: whether the song is ready to play
    var ready: Bool? = nil

    /// Gets the preview (kept after the first time) and decodes it.
    func load() async -> Bool {
        guard let file = await previewFile() else { return false }
        let b: AVAudioPCMBuffer? = await Task.detached(priority: .userInitiated) {
            guard let f = try? AVAudioFile(forReading: file),
                  let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(f.length)),
                  (try? f.read(into: b)) != nil else { return nil }
            return b
        }.value
        guard let b, Double(b.frameLength) / b.format.sampleRate > OpeningMusic.phrase(3) + 0.1 else {
            try? FileManager.default.removeItem(at: file) // a bad download: fetch it again next time
            return false
        }
        buffer = b
        return true
    }
    private func previewFile() async -> URL? {
        let saved = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("opening-preview.m4a")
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
        let req = MusicCatalogResourceRequest<MusicKit.Song>(matching: \.id, equalTo: MusicItemID(OpeningMusic.songID))
        if let s = try? await req.response().items.first, let u = s.previewAssets?.first?.url { return u }
        // not in this country's catalog under that number: the same recording by name and length
        var search = MusicCatalogSearchRequest(term: "Better Off Alone Alice Deejay", types: [MusicKit.Song.self])
        search.limit = 10
        let found = (try? await search.response().songs) ?? []
        return found.first { s in
            let d = s.duration ?? 0
            return s.artistName.localizedCaseInsensitiveContains("Alice Deejay") && s.title.localizedCaseInsensitiveContains("Better Off Alone") && d > 200 && d < 225
        }?.previewAssets?.first?.url
    }

    /// From the 2nd phrase to the end of the 3rd, then phrases 1 to 3 over and over, with no gap.
    func play() -> Bool {
        guard let b = buffer, let first = slice(b, OpeningMusic.phrase(1), OpeningMusic.phrase(3)),
              let loop = slice(b, OpeningMusic.phrase(0), OpeningMusic.phrase(3)) else { return false }
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: b.format)
        do { try engine.start() } catch { return false }
        node.volume = 1
        node.scheduleBuffer(first, at: nil, options: [], completionHandler: nil)
        node.scheduleBuffer(loop, at: nil, options: .loops, completionHandler: nil)
        node.play()
        return true
    }
    /// seconds of the song played so far, as heard (the TV's own delay taken off); nil until the sound starts
    var position: Double? {
        guard node.isPlaying, let nt = node.lastRenderTime, nt.isSampleTimeValid, let pt = node.playerTime(forNodeTime: nt) else { return nil }
        return Double(pt.sampleTime) / pt.sampleRate - AVAudioSession.sharedInstance().outputLatency
    }
    func fade(to level: Float, over secs: Double, stop: Bool = false) {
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
    private func slice(_ b: AVAudioPCMBuffer, _ from: Double, _ to: Double) -> AVAudioPCMBuffer? {
        let r = b.format.sampleRate
        let s = AVAudioFramePosition(from * r), e = min(AVAudioFramePosition(to * r), AVAudioFramePosition(b.frameLength))
        guard e > s, let out = AVAudioPCMBuffer(pcmFormat: b.format, frameCapacity: AVAudioFrameCount(e - s)),
              let src = b.floatChannelData, let dst = out.floatChannelData else { return nil }
        for c in 0..<Int(b.format.channelCount) { dst[c].update(from: src[c] + Int(s), count: Int(e - s)) }
        out.frameLength = AVAudioFrameCount(e - s)
        return out
    }
}

// ---------- the pictures (intro.css) ----------

/// The game's logo: the little equaliser, then BEAT THE LINE with LINE in the category's colour.
struct Logo: View {
    let size: CGFloat
    var accent: Color = Palette.of("main").accent
    var body: some View {
        HStack(spacing: size * 0.28) {
            Canvas { ctx, s in
                let k = s.width / 40
                let purple = Color(hex: "#b29bff"), teal = Color(hex: "#59f2dd")
                for (x, y, h, c) in [(0.0, 12.0, 10.0, purple), (7, 6, 22, purple), (14, 0, 34, purple), (21, 9, 16, teal)] {
                    ctx.fill(Path(roundedRect: CGRect(x: x * k, y: y * k, width: 4 * k, height: h * k), cornerRadius: 2 * k), with: .color(c))
                }
                var tri = Path(); tri.move(to: CGPoint(x: 29 * k, y: 9 * k)); tri.addLine(to: CGPoint(x: 40 * k, y: 17 * k)); tri.addLine(to: CGPoint(x: 29 * k, y: 25 * k)); tri.closeSubpath()
                ctx.fill(tri, with: .color(teal))
            }
            .frame(width: size * 1.05, height: size * 0.92)
            (Text("BEAT THE ") + Text("LINE").foregroundColor(accent))
                .font(.display(size)).tracking(-size * 0.045).foregroundStyle(Color.ink)
                .lineLimit(1).fixedSize()
        }
    }
}

/// No look of its own: the whole intro is the button that skips it.
struct BareButton: ButtonStyle { func makeBody(configuration: Configuration) -> some View { configuration.label } }

struct IntroView: View {
    @Environment(Game.self) var game
    let opening: Opening
    var body: some View {
        Button { opening.finish() } label: {
            TimelineView(.animation) { _ in
                let t = opening.clock()
                GeometryReader { g in scene(t, g.size) }
            }
            .ignoresSafeArea()
        }
        .buttonStyle(BareButton())
        .ignoresSafeArea()
    }

    static let b = Opening.beat
    func eased(_ p: Double, _ power: Double = 4) -> Double { 1 - pow(1 - min(max(p, 0), 1), power) }

    @ViewBuilder func scene(_ t: Double, _ size: CGSize) -> some View {
        let b = IntroView.b, k = t / b, playing = opening.phase == .playing && t >= 0
        ZStack {
            Color(hex: "#07060b")
            EllipticalGradient(colors: [Color(hex: "#fff1d4").opacity(0.12), .clear], center: .top, startRadiusFraction: 0, endRadiusFraction: 0.6)
            if !playing {
                Logo(size: 70).opacity(0.92)
            } else {
                if k < 4 { word(Int(k), k - floor(k), size) }
                else if k < 16 { cut(Int(k) - 4, k - floor(k), size) }
                beams(t, size)
                if k >= 16 { logo(t - 16 * b) }
                if k >= 16 && t - 16 * b < 0.28 { Color(hex: "#fff8ea").opacity(0.7 * (1 - (t - 16 * b) / 0.28)) }
            }
        }
        .frame(width: size.width, height: size.height)
        .clipped()
        .opacity(playing && t > 19 * b ? max(0, 1 - (t - 19 * b) / 0.7) : 1)
    }

    /// beats 0-3: YOU KNOW · THE SONG. · PROVE · IT.
    func word(_ n: Int, _ p: Double, _ size: CGSize) -> some View {
        let words = ["You know", "the song.", "Prove", "it."]
        return Text(words[n].uppercased())
            .font(.display(min(190, size.height * 0.18))).tracking(-7)
            .foregroundStyle(n >= 2 ? Palette.of(game.theme).accent : Color.ink)
            .multilineTextAlignment(.center)
            .scaleEffect(1.16 - 0.16 * eased(p))
    }

    /// beats 4-15: a character on a stage from the game, sliding in, with its number and name
    func cut(_ n: Int, _ p: Double, _ size: CGSize) -> some View {
        let c = Opening.cuts[n], flip = n % 2 == 1
        let info = game.content.characters.first { $0.id == c.0 }
        let pw = size.height * 3 / 4, e = eased(p)
        return ZStack(alignment: .topLeading) {
            if let path = Opening.stage(c.1, game.content), let bg = Art.image(path) {
                Image(uiImage: bg).resizable().scaledToFill()
                    .frame(width: size.width, height: size.height).clipped()
                    .scaleEffect(1.14 - 0.10 * eased(p, 2))
                    .overlay(Color.black.opacity(0.45))
            }
            if let path = info?.portrait, let pic = Art.image(path) {
                Image(uiImage: pic).resizable().scaledToFill()
                    .frame(width: pw, height: size.height, alignment: .top).clipped()
                    .shadow(color: .black.opacity(0.85), radius: 40)
                    .offset(x: (flip ? size.width * 0.9 - pw : size.width * 0.1) + (flip ? 1 : -1) * 0.06 * pw * (1 - e))
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .overlay(alignment: flip ? .bottomLeading : .bottomTrailing) {
            VStack(alignment: flip ? .leading : .trailing, spacing: 10) {
                Text(String(format: "%02d / 12", n + 1)).font(.text(24, 800)).tracking(6.5)
                    .foregroundStyle(Color(hex: "#f4ead2").opacity(0.8)).monospacedDigit()
                Text((info?.label ?? "").uppercased()).font(.display(110)).tracking(-4.4)
                    .foregroundStyle(.white).multilineTextAlignment(flip ? .leading : .trailing)
                    .minimumScaleFactor(0.6)
            }
            .frame(width: size.width * 0.46, alignment: flip ? .leading : .trailing)
            .padding(flip ? .leading : .trailing, size.width * 0.08)
            .padding(.bottom, size.height * 0.17)
        }
    }

    /// two warm stage beams: they hit on each of the first four beats while sweeping in, and again on the drop
    func beams(_ t: Double, _ size: CGSize) -> some View {
        let b = IntroView.b, k = t / b, n = Int(floor(k))
        let hit = [0, 1, 2, 3, 16, 17, 18].contains(n) ? 0.9 - 0.85 * eased(k - Double(n), 2) : 0.05
        let s = min(1, t / (4 * b)), sweep = s < 0.5 ? 2 * s * s : 1 - pow(-2 * s + 2, 2) / 2
        let angle = 42 - 28 * sweep, vmax = max(size.width, size.height)
        return ZStack {
            beam(vmax).rotationEffect(.degrees(-angle), anchor: .top).position(x: size.width * 0.3, y: -size.height * 0.08 + vmax * 0.75)
            beam(vmax).rotationEffect(.degrees(angle), anchor: .top).position(x: size.width * 0.7, y: -size.height * 0.08 + vmax * 0.75)
        }
        .opacity(hit)
        .allowsHitTesting(false)
    }
    func beam(_ vmax: CGFloat) -> some View {
        LinearGradient(stops: [.init(color: Color(hex: "#fff3da").opacity(0.4), location: 0), .init(color: .clear, location: 0.72)], startPoint: .top, endPoint: .bottom)
            .frame(width: vmax * 0.6, height: vmax * 1.5)
            .clipShape(BeamShape())
    }

    /// beat 16, the drop: the logo lands, the tagline follows, and both clear at beat 19
    func logo(_ s: Double) -> some View {
        let q = s / 0.42, shown = min(1, q / 0.55)
        let x = min(max(q, 0), 1) - 1, back = 1 + 1.6 * pow(x, 3) + 0.6 * pow(x, 2) // a little overshoot, like the web's landing
        let tagIn = min(1, max(0, (s - IntroView.b) / 0.5)), tagOut = max(0, min(1, (s - 3 * IntroView.b) / 0.25))
        return VStack(spacing: 26) {
            Logo(size: 130, accent: Palette.of(game.theme).accent)
                .scaleEffect(1.35 - 0.35 * back)
                .blur(radius: 12 * (1 - shown))
                .opacity(shown)
            Text("YOU KNOW THE SONG. PROVE IT.").font(.text(30, 700)).tracking(8)
                .foregroundStyle(Color(hex: "#d9d3e6"))
                .opacity(tagIn * (1 - tagOut))
                .offset(y: 10 * (1 - tagIn))
        }
    }
}

/// the beam's outline: a thin top widening to the floor (clip-path: polygon(47% 0, 53% 0, 100% 100%, 0 100%))
struct BeamShape: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.width * 0.47, y: 0)); p.addLine(to: CGPoint(x: r.width * 0.53, y: 0))
        p.addLine(to: CGPoint(x: r.width, y: r.height)); p.addLine(to: CGPoint(x: 0, y: r.height)); p.closeSubpath()
        return p
    }
}
