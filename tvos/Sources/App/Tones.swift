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

    init() {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        let hw = engine.outputNode.inputFormat(forBus: 0).sampleRate
        let rate = hw > 0 ? hw : 48000
        let m = Mixer(rate: rate)
        mixer = m
        let mono = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
        let src = AVAudioSourceNode(format: mono) { _, _, frames, abl -> OSStatus in
            if let out = UnsafeMutableAudioBufferListPointer(abl).first?.mData?.assumingMemoryBound(to: Float.self) { m.render(out, Int(frames)) }
            return noErr
        }
        engine.attach(src)
        engine.connect(src, to: engine.mainMixerNode, format: mono)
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
        }
    }
}
