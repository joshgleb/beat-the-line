import Foundation

// ---------- the sets' painted lights (lights.json; the Pop-Punk trial) ----------
// A set's bulbs, coloured walls and shiny props glow where they're painted on its background. Each sits at a point on
// the picture, 0–1 across and down: "wide" is the picture the TV shows. The app draws them (StageLights.swift); the
// game decides how strong they run and when they switch on.

public struct SetLights: Codable {
    public var wide: LightMap
    public var tall: LightMap?                  // phones' upright picture (not drawn yet)
}
public struct LightMap: Codable {
    public var w: Double, h: Double             // the picture's size, for where it's cropped
    public var bulbs: Bulbs?
    public var washes: [Wash]?                  // coloured light on the walls: group 0 and group 1 take turns
    public var floor: [Wash]?                   // the floor's reflections of the walls, following them
    public var glints: [Glint]?                 // shiny props that catch the light as the answer lands
}
public struct Bulbs: Codable {
    public var color: String
    public var size: Double                     // each bulb's glow, as a share of the picture's width
    public var at: [[Double]]                   // [x, y] for each bulb, left to right (the order they switch on)
}
public struct Wash: Codable { public var color: String; public var x: Double; public var y: Double; public var rx: Double; public var ry: Double; public var group: Int }
public struct Glint: Codable { public var x: Double; public var y: Double; public var size: Double }

extension Game {
    /// How strong the lights run while a song plays: a faint flicker, so nothing pulls attention from the music.
    public static let calmLights = 0.33
    /// How bright the set's lights run: full between songs; calm while a song plays; then back up a step with each of
    /// the last five ticks (the clock is the one beat the game knows: the song's own beat isn't known).
    public var lightLevel: Double {
        guard screen == .round, phase == .live else { return 1 }
        guard incoming else { return Game.calmLights }
        let steps = max(1, min(5, 6 - Int(left.rounded(.up))))
        return Game.calmLights + (1 - Game.calmLights) * Double(steps) / 5
    }
    /// The answer lands in the reveal: the walls flash their colours and the props glint.
    public var lightsBurst: Bool { phase == .reveal && revealStep == 1 }
    /// this game's set has lights that come alive (lights.json)
    public var hasLights: Bool { content.lights?[theme] != nil }
    /// How long after the set is picked its lights switch on: once its picture has faded in (0.6 s), so the switching
    /// on isn't lost in the change of screen.
    public static let lightsDelay = 0.7
    /// The set's lights switch on, one bulb after another, with a big light switch's clunk: when its music is picked,
    /// and again on the first round's card. Until then they're off (lightsOnAt is a moment just ahead).
    func lightsUp() {
        guard hasLights else { return }
        let wait = Game.lightsDelay * timeScale, at = Date().addingTimeInterval(wait)
        lightsOnAt = at
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(wait * 1e9))
            guard let self, self.lightsOnAt == at, self.hasLights else { return } // picked again, or another set
            self.sounds.play(.lightsOn)
        }
    }
}
