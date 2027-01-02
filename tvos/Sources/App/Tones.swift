import AVFoundation

// The game's little sounds, made in code exactly like the web game's tone() (common.js): an oscillator that fades out.
// They mix quietly under Apple Music and never replace it.

/// The voices currently sounding; filled by the game, read by the audio thread.
private final class Mixer: @unchecked Sendable {
    struct Voice { var freq: Double; var phase = 0.0; var t = 0; var delay: Int; var len: Int; var vol: Double; var wave: Int }
    var voices: [Voice] = []
    let lock = NSLock()
    let rate: Double
    init(rate: Double) { self.rate = rate }

    func add(_ v: Voice) { lock.lock(); voices.append(v); lock.unlock() }
    func render(_ out: UnsafeMutablePointer<Float>, _ frames: Int) {
        lock.lock()
        defer { lock.unlock() }
        for n in 0..<frames {
            var s = 0.0
            for k in voices.indices {
                if voices[k].delay > 0 { voices[k].delay -= 1; continue }
                let v = voices[k]
                guard v.t < v.len else { continue }
                let x = v.phase
                let wave: Double
                switch v.wave {
                case 1: wave = x < 0.5 ? 1 : -1                // square
                case 2: wave = x < 0.5 ? 4 * x - 1 : 3 - 4 * x // triangle
                default: wave = sin(2 * .pi * x)                // sine
                }
                // fades from vol to 0.001 over the tone's length (exponentialRampToValueAtTime)
                s += wave * v.vol * pow(0.001 / v.vol, Double(v.t) / Double(v.len))
                voices[k].phase = (x + v.freq / rate).truncatingRemainder(dividingBy: 1)
                voices[k].t += 1
            }
            out[n] = Float(max(-1, min(1, s)))
        }
        voices.removeAll { $0.delay <= 0 && $0.t >= $0.len }
    }
}

@MainActor final class Tones: Sounds {
    private let engine = AVAudioEngine()
    private let mixer: Mixer
    private var started = false
    /// sounds made once into a buffer: the thunderclap, the drum roll
    private let clips = AVAudioPlayerNode()
    private let mono: AVAudioFormat
    private var thunderClip: AVAudioPCMBuffer?, rollClip: AVAudioPCMBuffer?, swooshClip: AVAudioPCMBuffer?, switchClip: AVAudioPCMBuffer?
    /// false in the made-up demo game: no Apple Music (the final round gets the drum roll)
    private let previews: Bool

    init(previews: Bool = true) {
        self.previews = previews
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        let hw = engine.outputNode.inputFormat(forBus: 0).sampleRate
        let rate = hw > 0 ? hw : 48000
        let m = Mixer(rate: rate)
        mixer = m
        let mono = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
        self.mono = mono
        let src = AVAudioSourceNode(format: mono) { _, _, frames, abl -> OSStatus in
            if let out = UnsafeMutableAudioBufferListPointer(abl).first?.mData?.assumingMemoryBound(to: Float.self) { m.render(out, Int(frames)) }
            return noErr
        }
        engine.attach(src)
        engine.connect(src, to: engine.mainMixerNode, format: mono)
        engine.attach(clips)
        engine.connect(clips, to: engine.mainMixerNode, format: mono)
    }

    private func playClip(_ b: AVAudioPCMBuffer?) {
        guard let b else { return }
        if !started { started = (try? engine.start()) != nil }
        guard started else { return }
        clips.scheduleBuffer(b, at: nil, options: [], completionHandler: nil)
        if !clips.isPlaying { clips.play() }
    }

    func tone(_ freq: Double, _ len: Double, _ wave: String = "square", _ vol: Double = 0.18, after: Double = 0) {
        if !started { started = (try? engine.start()) != nil }
        let w = wave == "square" ? 1 : wave == "triangle" ? 2 : 0
        mixer.add(.init(freq: freq, delay: Int(after * mixer.rate), len: max(1, Int(len * mixer.rate)), vol: vol, wave: w))
    }

    func play(_ fx: Fx) {
        switch fx {
        case .lock: tone(520, 0.08, "sine", 0.15)
        case .tick(let last): tone(last ? 990 : 740, 0.06, "sine", 0.1)
        case .sting: tone(784, 0.09, "triangle", 0.14); tone(523, 0.24, "triangle", 0.14, after: 0.11) // time's up
        case .chord: for f in [523.0, 659, 784] { tone(f, 0.22, "triangle", 0.07) }                       // the answer lands
        case .fanfare: for (i, f) in [523.0, 659, 784, 1047].enumerated() { tone(f, i == 3 ? 0.35 : 0.12, "triangle", 0.18, after: Double(i) * 0.11) }
        case .miss: tone(196, 0.45)
        case .zap: for (i, f) in [660.0, 990, 1320].enumerated() { tone(f, 0.07, "square", 0.08, after: Double(i) * 0.07) }
        case .ask: tone(880, 0.08, "sine", 0.12)
        case .right(let k): tone(784 + Double(k) * 30, 0.06, "sine", 0.08)
        case .wrong: tone(233, 0.09, "sine", 0.06)
        case .stand(let k): tone(k > 0 ? 330 : 262, 0.14, "triangle", 0.12)
        case .bonusTick: tone(1000, 0.04, "sine", 0.08)
        case .thunder:
            if thunderClip == nil { thunderClip = Clips.thunder(mono) }
            playClip(thunderClip)
        case .swoosh:
            if swooshClip == nil { swooshClip = Clips.swoosh(mono) }
            playClip(swooshClip)
        case .roll:
            if rollClip == nil { rollClip = Clips.drumRoll(mono) }
            playClip(rollClip)
        case .lightsOn:
            if switchClip == nil { switchClip = Clips.lightSwitch(mono) }
            playClip(switchClip)
        case .finaleLoad: if previews { Task { _ = await FinalCountdown.shared.load() } }
        case .finale(let on):
            if !on { FinalCountdown.shared.stop() }
            else if !FinalCountdown.shared.start() { // no preview: a drum roll that speeds up and swells, then a big chord
                if rollClip == nil { rollClip = Clips.drumRoll(mono) }
                playClip(rollClip)
                for f in [262.0, 330, 392, 523] { tone(f, 0.9, "triangle", 0.12, after: 2.25) }
            }
        }
    }
}

/// Sounds made in code, like the web game's (common.js thunder(), tv.js drumRoll()).
enum Clips {
    /// a quick, repeatable noise source (the system's random numbers are slow, sample by sample)
    struct Noise { var s: UInt64 = 0x9E3779B97F4A7C15; mutating func next() -> Double { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return Double(s % 2_000_001) / 1_000_000 - 1 } }
    static func buffer(_ f: AVAudioFormat, _ secs: Double, _ fill: (UnsafeMutablePointer<Float>, Int) -> Void) -> AVAudioPCMBuffer? {
        let n = Int(f.sampleRate * secs)
        guard let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: AVAudioFrameCount(n)), let out = b.floatChannelData?[0] else { return nil }
        b.frameLength = AVAudioFrameCount(n)
        fill(out, n)
        return b
    }
    /// exponential steps between (time, level) points, like Web Audio's exponentialRampToValueAtTime
    static func envelope(_ pts: [(Double, Double)], _ t: Double) -> Double {
        guard let i = pts.firstIndex(where: { $0.0 > t }) else { return pts.last!.1 }
        if i == 0 { return pts[0].1 }
        let (ta, a) = pts[i - 1], (tb, b) = pts[i]
        return a * pow(b / a, (t - ta) / (tb - ta))
    }
    /// a bright crack, then a low rumble that rolls away (about 3 s)
    static func thunder(_ f: AVAudioFormat, vol: Double = 0.5) -> AVAudioPCMBuffer? {
        let rate = f.sampleRate, dt = 1 / rate
        return buffer(f, 3.3) { out, n in
            var noise = Noise(), hpY = 0.0, hpX = 0.0, brown = 0.0, lp1 = 0.0, lp2 = 0.0
            let crackN = Int(rate * 0.35), rcH = 1 / (2 * Double.pi * 1200), aH = rcH / (rcH + dt)
            let env: [(Double, Double)] = [(0.04, 0.0001), (0.16, 1), (0.74, 0.45), (1.14, 0.8), (3.24, 0.0001)]
            for i in 0..<n {
                let t = Double(i) / rate
                var s = 0.0
                if i < crackN { // white noise, high-passed, falling away
                    let x = noise.next() * pow(1 - Double(i) / Double(crackN), 3)
                    hpY = aH * (hpY + x - hpX); hpX = x
                    s += hpY * vol * 0.9
                }
                if t >= 0.04 { // brown noise, low-passed from 900 Hz down to 140 Hz, swelling twice
                    brown = (brown + 0.02 * noise.next()) / 1.02
                    let fc = 900 * pow(140.0 / 900, min(1, t / 3.2)), rc = 1 / (2 * Double.pi * fc), a = dt / (rc + dt)
                    lp1 += a * (brown * 3.5 - lp1); lp2 += a * (lp1 - lp2)
                    s += lp2 * vol * envelope(env, t)
                }
                out[i] = Float(max(-1, min(1, s)))
            }
        }
    }
    /// A swoosh: a band of noise sweeping up to 2.4 kHz as it swells for half a second (the song stops at the peak),
    /// then back down as it falls away. Apple Music's volume can't be faded from an app, so this covers the cut.
    static func swoosh(_ f: AVAudioFormat, vol: Double = 0.6) -> AVAudioPCMBuffer? {
        let rate = f.sampleRate
        return buffer(f, 1.6) { out, n in
            var noise = Noise(), low = 0.0, band = 0.0
            let env: [(Double, Double)] = [(0, 0.01), (0.5, 1), (0.85, 0.35), (1.55, 0.001)]
            for i in 0..<n {
                let t = Double(i) / rate
                let fc = t < 0.5 ? 300 * pow(2400.0 / 300, t / 0.5) : 2400 * pow(500.0 / 2400, min(1, (t - 0.5) / 1.05))
                let k = 2 * sin(Double.pi * fc / rate), q = 0.8 // a state-variable band-pass
                let x = noise.next()
                low += k * band; let high = x - low - q * band; band += k * high
                out[i] = Float(max(-1, min(1, band * vol * envelope(env, t))))
            }
        }
    }
    /// A big light switch thrown (the set's lights switching on): a click, a low thump, then the lights' faint hum.
    static func lightSwitch(_ f: AVAudioFormat) -> AVAudioPCMBuffer? {
        let rate = f.sampleRate, dt = 1 / rate
        return buffer(f, 0.6) { out, n in
            var noise = Noise(), hp = 0.0, hx = 0.0, ph = 0.0
            let rcH = 1 / (2 * Double.pi * 1800), aH = rcH / (rcH + dt)
            for i in 0..<n {
                let t = Double(i) / rate
                var s = 0.0
                if t < 0.018 { // the switch's click: noise, high-passed, gone in 18 ms
                    let x = noise.next() * pow(1 - t / 0.018, 2)
                    hp = aH * (hp + x - hx); hx = x
                    s += hp * 0.4
                }
                if t >= 0.006 { // the thump: a low note falling from 115 Hz to 55 Hz, dying away
                    let u = t - 0.006
                    ph += 2 * Double.pi * (55 + 60 * exp(-u / 0.05)) * dt
                    s += sin(ph) * 0.45 * exp(-u / 0.09)
                }
                let hum = min(1, t / 0.15) * exp(-max(0, t - 0.15) / 0.18) // the lights' hum, swelling and fading
                s += (sin(2 * Double.pi * 100 * t) * 0.6 + sin(2 * Double.pi * 200 * t) * 0.4) * 0.03 * hum
                out[i] = Float(max(-1, min(1, s)))
            }
        }
    }
    /// a snare roll that speeds up and swells over 2.2 s
    static func drumRoll(_ f: AVAudioFormat) -> AVAudioPCMBuffer? {
        let rate = f.sampleRate, dt = 1 / rate
        var hits: [(Int, Double)] = [], t = 0.0, k = 0.0
        while t < 2.2 { hits.append((Int(t * rate), 0.05 + 0.25 * (t / 2.2))); t += max(0.035, 0.14 - k * 0.006); k += 1 }
        return buffer(f, 2.4) { out, n in
            var noise = Noise(), hp = 0.0, hx = 0.0, lp = 0.0
            let hitN = Int(rate * 0.08), rcH = 1 / (2 * Double.pi * 1200), aH = rcH / (rcH + dt), rcL = 1 / (2 * Double.pi * 2600), aL = dt / (rcL + dt)
            var h = 0
            for i in 0..<n {
                while h + 1 < hits.count && hits[h + 1].0 <= i { h += 1 }
                var x = 0.0
                for j in max(0, h - 1)...h where hits.indices.contains(j) {
                    let d = i - hits[j].0
                    if d >= 0 && d < hitN { x += noise.next() * pow(1 - Double(d) / Double(hitN), 2) * hits[j].1 }
                }
                hp = aH * (hp + x - hx); hx = x; lp += aL * (hp - lp) // a band around 1.8 kHz
                out[i] = Float(max(-1, min(1, lp * 2)))
            }
        }
    }
}
