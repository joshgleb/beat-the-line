import SwiftUI

// The set's painted lights, alive (the Pop-Punk trial: lights.json, Lights.swift). The bulbs glow and flicker where
// they're painted, the coloured walls take turns glowing with the floor's reflections following them, and:
//   • the set switches on (game.lightsOnAt): the stage dips dark, the bulbs come on one after another, then the walls
//   • while a song plays the lights run calm (game.lightLevel), then step back up with each of the last five ticks
//   • as the answer lands (game.lightsBurst): the walls flash their colours and the props glint
// The song's beat isn't known, so nothing pulses steadily: each bulb flickers at its own pace and the walls take turns
// slowly. One layer above the picture's dim, so the glows aren't dimmed with it. Only brightness changes: nothing
// blurs or moves (big moving blurs are what make the older Apple TV HD stutter), and it's drawn 15 times a second
// (the slow flicker needs no more), 30 while something happens. Reduce Motion: still glows, no switching on, no flash.
struct StageLights: View {
    let map: LightMap
    @Environment(Game.self) var game
    @Environment(Opening.self) var opening
    @Environment(\.scenePhase) var scenePhase
    @State private var cue = LightCue()
    @State private var lively = 0 // > 0: something's happening (switching on, a tick, the flash): drawn smoothly
    var body: some View {
        let level = game.lightLevel, still = game.calm, on = game.lightsOnAt?.timeIntervalSinceReferenceDate
        let rate = lively > 0 ? 30.0 : 15.0
        TimelineView(.animation(minimumInterval: 1 / rate, paused: still || opening.showing || scenePhase != .active)) { tl in
            let painter = LightPainter(map: map, cue: cue.state, level: level, switchedOn: on, now: still ? nil : tl.date.timeIntervalSinceReferenceDate)
            Canvas { ctx, size in painter.draw(ctx, size) }
        }
        .allowsHitTesting(false)
        .onAppear { cue.start(level); if let on, on + 3 > Date().timeIntervalSinceReferenceDate { liven(4) } }
        .onChange(of: level) { was, now in cue.move(to: now, quick: game.incoming, tick: game.incoming && now > was); liven(1.5) }
        .onChange(of: game.lightsBurst) { _, b in if b { cue.state.burst = Date().timeIntervalSinceReferenceDate; liven(3) } }
        .onChange(of: on) { _, _ in liven(4) }
    }
    /// drawn smoothly for a few seconds
    func liven(_ secs: Double) {
        lively += 1
        Task { @MainActor in try? await Task.sleep(nanoseconds: UInt64(secs * 1e9)); lively -= 1 }
    }
}

/// What the lights are doing over time: their level easing to a new one, the last tick, the answer's flash.
final class LightCue {
    struct State {
        var from = 1.0, to = 1.0, at = 0.0, dur = 0.9, tick = -99.0, burst = -99.0
        func level(_ now: Double) -> Double { let u = max(0, min(1, (now - at) / dur)); return from + (to - from) * u * u * (3 - 2 * u) }
    }
    var state = State()
    func start(_ l: Double) { state.from = l; state.to = l; state.at = 0 }
    /// a new level: slowly into and out of a song, a quick step on a tick (with a flare)
    func move(to l: Double, quick: Bool, tick: Bool) {
        let now = Date().timeIntervalSinceReferenceDate
        state.from = state.level(now); state.to = l; state.at = now; state.dur = quick ? 0.18 : 0.9
        if tick { state.tick = now }
    }
}

struct LightPainter {
    let map: LightMap, cue: LightCue.State, level: Double, switchedOn: Double?
    let now: Double?                                    // nil: Reduce Motion, drawn still
    static let filament = Color(hex: "#fff2cf"), spark = Color(hex: "#fff6e0")

    func draw(_ ctx: GraphicsContext, _ size: CGSize) {
        // the picture fills the screen, cropped about its middle (as Stage draws it): where a point on it lands
        let sw = Double(size.width), sh = Double(size.height)
        let k: Double = max(sw / map.w, sh / map.h), pw: Double = map.w * k, ph: Double = map.h * k
        let ox: Double = (sw - pw) / 2, oy: Double = (sh - ph) / 2
        func at(_ p: [Double]) -> CGPoint { CGPoint(x: ox + p[0] * pw, y: oy + p[1] * ph) }
        let moving = now != nil, t = now ?? 0
        let lv = moving ? cue.level(t) : level
        // switching on: seconds since the switch was thrown (below 0: it's about to be, and they're off); bulb i comes
        // on at onAt(i)
        let p: Double = moving ? (switchedOn.map { t - $0 } ?? 99) : 99
        let switching = p >= -2 && p < 2.6
        func onAt(_ i: Int) -> Double { 0.3 + 0.11 * Double(i) }
        // the walls take turns (about 7 s each way, never quite off); they come up after the bulbs, with a swell
        let wobble: Double = 0.6 * sin(2 * Double.pi * t / 23)
        let turn: Double = moving ? 0.5 + 0.5 * sin(2 * Double.pi * t / 7.3 + wobble) : 0.5
        let swell: Double = 1 + 0.35 * exp(-pow((p - 1.85) / 0.35, 2))
        let wallsUp: Double = switching ? ramp(p, 1.15, 1.75) * swell : 1
        let flash: Double = moving ? burst(t - cue.burst) : 0
        let tickFlare: Double = moving && t >= cue.tick ? 0.45 * exp(-(t - cue.tick) / 0.22) : 0
        let bulbR: Double = (map.bulbs?.size ?? 0.03) * pw

        var c = ctx
        if switching { // the stage dips dark, and each bulb stays dark until it comes on
            let dark: Double = ramp(p, 0, 0.15) * (1 - ramp(p, 1.2, 2.1)) * 0.5
            if dark > 0.003 { c.fill(Path(CGRect(origin: .zero, size: size)), with: .color(.black.opacity(dark))) }
            for (i, b) in (map.bulbs?.at ?? []).enumerated() where p < onAt(i) { glow(c, at(b), bulbR * 0.9, bulbR * 0.9, .black, 0.8, mid: 0.6) }
        }
        c.blendMode = .plusLighter
        let layers: [([Wash], Double, Double)] = [(map.washes ?? [], 0.10, 0.22), (map.floor ?? [], 0.06, 0.14)]
        for (list, base, swing) in layers {
            for w in list {
                let side: Double = w.group == 0 ? turn : 1 - turn
                let a: Double = (base + swing * side) * lv * wallsUp * (1 + 1.3 * flash)
                glow(c, at([w.x, w.y]), w.rx * pw, w.ry * ph, Color(hex: w.color), a)
            }
        }
        if let b = map.bulbs {
            let warm = Color(hex: b.color), filament = LightPainter.filament
            for (i, xy) in b.at.enumerated() {
                var v: Double = moving ? flicker(i, t) : 0.85
                if switching { if p < onAt(i) { continue }; v *= 1 + 0.7 * exp(-(p - onAt(i)) / 0.18) } // a flare as it comes on
                v = (v + tickFlare + 0.35 * flash) * lv
                glow(c, at(xy), bulbR, bulbR, warm, 0.34 * v)
                glow(c, at(xy), bulbR * 0.3, bulbR * 0.3, filament, 0.85 * v)
            }
        }
        if moving { // the props glint one after another as the answer lands
            for (j, g) in (map.glints ?? []).enumerated() {
                let u: Double = (t - cue.burst - 0.15 - 0.25 * Double(j)) / 0.55
                guard u > 0 && u < 1 else { continue }
                let s: Double = sin(Double.pi * u)
                sparkle(c, at([g.x, g.y]), g.size * pw * s, 0.9 * s, angle: 20 + 40 * u)
            }
        }
    }

    /// a soft round (or oval) light: brightest in the middle, gone at its edge
    func glow(_ ctx: GraphicsContext, _ at: CGPoint, _ rx: Double, _ ry: Double, _ color: Color, _ alpha: Double, mid: Double = 0.35) {
        guard alpha > 0.003, rx > 0, ry > 0 else { return }
        let a = min(1, alpha)
        var g = ctx
        g.translateBy(x: at.x, y: at.y)
        g.scaleBy(x: 1, y: ry / rx)
        let stops: [Gradient.Stop] = [.init(color: color.opacity(a), location: 0), .init(color: color.opacity(a * 0.45), location: mid), .init(color: color.opacity(0), location: 1)]
        g.fill(Path(ellipseIn: CGRect(x: -rx, y: -rx, width: rx * 2, height: rx * 2)),
               with: .radialGradient(Gradient(stops: stops), center: .zero, startRadius: 0, endRadius: rx))
    }
    /// a four-pointed glint: two thin crossed streaks and a bright point
    func sparkle(_ ctx: GraphicsContext, _ at: CGPoint, _ r: Double, _ a: Double, angle: Double) {
        guard r > 1 else { return }
        for k in 0..<2 {
            var g = ctx
            g.translateBy(x: at.x, y: at.y); g.rotate(by: .degrees(angle + Double(k) * 90)); g.scaleBy(x: 1, y: 0.07)
            g.fill(Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2)),
                   with: .radialGradient(Gradient(colors: [.white.opacity(a), .white.opacity(0)]), center: .zero, startRadius: 0, endRadius: r))
        }
        glow(ctx, at, r * 0.25, r * 0.25, LightPainter.spark, a)
    }
    /// a bulb's own flicker: two slow waves at its own speeds, and now and then a quick dip, never in step with the others
    func flicker(_ i: Int, _ t: Double) -> Double {
        let h1 = hash(i, 1), h2 = hash(i, 2), h3 = hash(i, 3)
        let slow: Double = sin(2 * Double.pi * t / (2.7 + 2.2 * h1) + 6.28 * h2)
        let quick: Double = sin(2 * Double.pi * t / (1.3 + 0.9 * h2) + 6.28 * h3)
        var v: Double = 0.82 + 0.11 * slow + 0.07 * quick
        let span: Double = 5 + 7 * h3, local: Double = t + span * h1, n: Double = (local / span).rounded(.down)
        let d: Double = local - n * span - hash(i, 100 + Int(n.truncatingRemainder(dividingBy: 997))) * (span - 0.3)
        if d > 0 && d < 0.14 { v *= 1 - 0.4 * sin(Double.pi * d / 0.14) }
        return v
    }
    func hash(_ a: Int, _ b: Int) -> Double {
        var x = UInt64(truncatingIfNeeded: (a &* 73_856_093) ^ (b &* 19_349_663)) &+ 0x9E37_79B9_7F4A_7C15
        x ^= x >> 33; x = x &* 0xff51_afd7_ed55_8ccd; x ^= x >> 33
        return Double(x % 10_000) / 10_000
    }
    /// 0 → 1 between a and b, eased
    func ramp(_ x: Double, _ a: Double, _ b: Double) -> Double { let u = max(0, min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
    /// the answer's flash: up in an eighth of a second, fading over about a second and a half
    func burst(_ u: Double) -> Double { u < 0 || u > 2.5 ? 0 : u < 0.12 ? u / 0.12 : exp(-(u - 0.12) / 0.45) }
}
