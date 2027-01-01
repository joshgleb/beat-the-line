import SwiftUI

// Before a game, three steps on the TV: who's playing, the music (a tile per category, each in its own stage art
// and lettering), then the join screen (LobbyView). Menu on the remote goes back a step. The last game's picks are
// where the remote starts, so keeping one is a single press.

/// The top of each step: the logo, and where you are ("Step 2 of 3").
struct SetupBar: View {
    let step: Int
    var crumb: (mode: String, music: String)? = nil
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        HStack(alignment: .center, spacing: 0) {
            Logo(size: 40, accent: pal.accent)
            Spacer(minLength: 20)
            if let c = crumb {
                (Text(c.mode + " · ").foregroundColor(Color.ink) + Text(c.music).foregroundColor(pal.accent))
                    .font(.text(24, 700)).lineLimit(1)
                    .padding(.trailing, 28)
            }
            Text("Step \(step) of 3").font(.text(24, 700)).foregroundStyle(Color.muted)
            HStack(spacing: 10) {
                ForEach(1...3, id: \.self) { i in
                    Capsule().fill(i <= step ? pal.accent : Color.white.opacity(0.25)).frame(width: i == step ? 40 : 12, height: 12)
                }
            }
            .padding(.leading, 16)
        }
    }
}

/// Step 1: grown-ups or kids.
struct WhoView: View {
    @Environment(Game.self) var game
    @FocusState private var focus: Bool?
    @State private var clearing = false
    var body: some View {
        VStack(spacing: 0) {
            SetupBar(step: 1)
            Spacer(minLength: 0)
            Text("Who's playing tonight?").font(.display(96)).foregroundStyle(Color.ink).lineLimit(1).minimumScaleFactor(0.7)
            HStack(spacing: 64) {
                card(kids: false, title: "Grown-ups", sub: "Pop, hip-hop, rock, country, one-hit wonders and more", icon: "person.2")
                card(kids: true, title: "Kids", sub: "Disney and movie songs, clean pop hits and Christmas", icon: "star")
            }
            .padding(.top, 70)
            Spacer(minLength: 0)
            if game.players.isEmpty {
                Text("Press to choose").font(.text(24, 600)).foregroundStyle(Color.muted)
            } else { // players from the last game are still in: clear them for a new group (the kids, say)
                let n = game.players.count
                HStack(spacing: 28) {
                    Text(n == 1 ? "1 player is still in from the last game" : "\(n) players are still in from the last game")
                        .font(.text(24, 600)).foregroundStyle(Color.muted)
                    ClearPlayersButton { clearing = true }
                }
            }
        }
        .padding(.horizontal, 90).padding(.vertical, 20)
        .defaultFocus($focus, game.prefs.mode == "kids")
        .clearPlayersDialog($clearing, game: game)
    }
    func card(kids: Bool, title: String, sub: String, icon: String) -> some View {
        Button { game.chooseMode(kids: kids) } label: {
            VStack(alignment: .leading, spacing: 14) {
                Image(systemName: icon).font(.system(size: 60, weight: .semibold))
                Text(title).font(.display(76)).lineLimit(1)
                Text(sub).font(.text(28, 600)).opacity(0.8).fixedSize(horizontal: false, vertical: true)
            }
            .padding(50)
            .frame(width: 620, height: 420, alignment: .bottomLeading)
        }
        .buttonStyle(ChoiceCard())
        .focused($focus, equals: kids)
    }
}

/// A big choice card: ivory with dark words while the remote is on it, dark glass otherwise.
struct ChoiceCard: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Styled(configuration: configuration) }
    struct Styled: View {
        let configuration: Configuration
        @Environment(\.isFocused) var focused
        var body: some View {
            configuration.label
                .foregroundStyle(focused ? Color.bg : Color.ink)
                .background(focused ? Color.ivory : Color.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 44, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 44, style: .continuous).stroke(focused ? Color.clear : Color.white.opacity(0.16), lineWidth: 2))
                .compositingGroup()
                .scaleEffect(configuration.isPressed ? 0.97 : focused ? 1.05 : 1)
                .shadow(color: .black.opacity(focused ? 0.5 : 0), radius: 30, y: 16)
                .animation(.easeOut(duration: 0.15), value: focused)
        }
    }
}

/// Step 2: the music. Each tile is that category's stage art with its name in lettering to match.
struct MusicView: View {
    @Environment(Game.self) var game
    @FocusState private var focus: String?
    var body: some View {
        let kids = game.prefs.mode == "kids", choices = game.musicChoices
        VStack(spacing: 0) {
            SetupBar(step: 2)
            Spacer(minLength: 0)
            Text(kids ? "KIDS" : "GROWN-UPS").font(.text(24, 800)).kerning(2.4).foregroundStyle(Palette.of(game.theme).accent)
            Text("Pick your music").font(.display(88)).foregroundStyle(Color.ink).padding(.top, 4)
            Group {
                if kids {
                    HStack(spacing: 40) { ForEach(choices, id: \.id) { c in tile(c.id, c.name, kids: true, scale: choices.count > 3 ? 1.05 : 1.37) } }
                } else {
                    // eleven choices: rows of four
                    VStack(spacing: 28) {
                        ForEach(Array(stride(from: 0, to: choices.count, by: 4)), id: \.self) { i in
                            HStack(spacing: 30) { ForEach(choices[i..<min(i + 4, choices.count)], id: \.id) { c in tile(c.id, c.name, kids: false, scale: 0.8) } }
                        }
                    }
                }
            }
            .padding(.top, kids ? 50 : 36)
            Spacer(minLength: 0)
            Text("Menu on the remote goes back to Who's playing").font(.text(24, 600)).foregroundStyle(Color.muted)
        }
        .padding(.horizontal, 90).padding(.vertical, 20)
        .defaultFocus($focus, game.prefs.cat)
    }
    func tile(_ id: String, _ name: String, kids: Bool, scale: CGFloat) -> some View {
        Button { game.chooseMusic(id) } label: { MusicTile(id: id, name: name, kids: kids, scale: scale) }
            .buttonStyle(TileButton())
            .focused($focus, equals: id)
    }
}

/// How each category's tile looks: its lettering, colours and glow (the art is the category's stage background).
struct MusicLook {
    let font: String, size: CGFloat, color: Color, sub: String
    var glow: Color? = nil, glow2: Color? = nil   // soft glows behind the letters
    var drop: Color? = nil                        // a hard offset shadow
    var focus = UnitPoint.center                  // which part of the art stays in view (like CSS background-position)
    static func of(_ id: String, kids: Bool) -> MusicLook {
        if kids && id == "main" { return MusicLook(font: "Fredoka-Bold", size: 50, color: .white, sub: "Kids' movies and TV", drop: Color(hex: "#ff6fae")) }
        if kids && id == "kidspop" { return MusicLook(font: "Chewy-Regular", size: 52, color: .white, sub: "Big pop hits, all clean", drop: Color(hex: "#b04ad8"), focus: UnitPoint(x: 0.5, y: 0.4)) }
        if kids && id == "cartoons" { return MusicLook(font: "LuckiestGuy-Regular", size: 44, color: Color(hex: "#ffd23f"), sub: "Theme songs from their shows", drop: Color(hex: "#e23b3b")) }
        switch id {
        case "club": return MusicLook(font: "Audiowide-Regular", size: 36, color: .white, sub: "The 2000s dance floor", glow: Color(hex: "#ff4fd8"), glow2: Color(hex: "#5b8cff"), focus: UnitPoint(x: 0.5, y: 0))
        case "eighties": return MusicLook(font: "Monoton-Regular", size: 66, color: Color(hex: "#ff8ade"), sub: "'80s hits", glow: Color(hex: "#ff3fa4"), focus: UnitPoint(x: 0.5, y: 0.62))
        case "rock": return MusicLook(font: "MetalMania-Regular", size: 52, color: Color(hex: "#ffcf7a"), sub: "Rock classics", glow: Color(hex: "#ff8c28").opacity(0.7), drop: Color(hex: "#4a1800"), focus: UnitPoint(x: 0.5, y: 0.2))
        case "screen": return MusicLook(font: "Limelight-Regular", size: 38, color: Color(hex: "#ffd98a"), sub: "Songs from the screen", glow: Color(hex: "#ffbe5a").opacity(0.6))
        case "country": return MusicLook(font: "Rye-Regular", size: 50, color: Color(hex: "#ffe7c2"), sub: "'90s to now", drop: Color(hex: "#5b2a0e"), focus: UnitPoint(x: 0.2, y: 0.6))
        case "hiphop": return MusicLook(font: "SedgwickAveDisplay-Regular", size: 50, color: Color(hex: "#ffd27a"), sub: "'90s & 2000s", glow: Color(hex: "#ff7a3d").opacity(0.7), drop: Color(hex: "#3a0a12"))
        case "punk": return MusicLook(font: "PermanentMarker-Regular", size: 40, color: .white, sub: "2000s alt rock & emo", drop: Color(hex: "#ff2f6d"), focus: UnitPoint(x: 0.5, y: 0.3))
        case "onehit": return MusicLook(font: "Shrikhand-Regular", size: 40, color: Color(hex: "#ffd166"), sub: "One huge hit each", glow: Color(hex: "#ff8f3d").opacity(0.7), focus: UnitPoint(x: 0.5, y: 0.5))
        case "toons": return MusicLook(font: "Bangers-Regular", size: 56, color: Color(hex: "#fff3c4"), sub: "Cartoons & kids' TV you grew up on", glow: Color(hex: "#3fe0d0").opacity(0.6), drop: Color(hex: "#d8287e"))
        case "xmas": return MusicLook(font: "MountainsofChristmas-Bold", size: 60, color: .white, sub: "Holiday songs", glow: Color(hex: "#ffd778"))
        default: return MusicLook(font: "Bungee-Regular", size: 46, color: Color(hex: "#d8ff3a"), sub: "'90s hits", drop: Color(hex: "#ff2fa8"), focus: UnitPoint(x: 0.25, y: 0.85))
        }
    }
}

struct MusicTile: View {
    let id: String, name: String, kids: Bool, scale: CGFloat
    @Environment(Game.self) var game
    var body: some View {
        let look = MusicLook.of(id, kids: kids)
        let w: CGFloat = 380 * scale, h: CGFloat = 236 * scale, k: CGFloat = scale
        let art = game.content.categories.first { $0.id == (kids && id == "main" ? "kids" : id) }?.bg ?? "art/bg/main.webp"
        ZStack(alignment: .bottomLeading) {
            Palette.of(id).bg
            if let img = Art.image(art), img.size.width > 0, img.size.height > 0 {
                let s = max(w / img.size.width, h / img.size.height), sw = img.size.width * s, sh = img.size.height * s
                Image(uiImage: img).resizable().frame(width: sw, height: sh)
                    .offset(x: (w - sw) * look.focus.x, y: (h - sh) * look.focus.y)
                    .frame(width: w, height: h, alignment: .topLeading).clipped()
            }
            // a shade under the words so they read over any art
            LinearGradient(colors: [.clear, .black.opacity(0.85)], startPoint: UnitPoint(x: 0.5, y: 0.3), endPoint: .bottom)
            VStack(alignment: .leading, spacing: 8 * k) {
                Text(name).font(.custom(look.font, fixedSize: look.size * k)).foregroundStyle(look.color)
                    .lineLimit(2).minimumScaleFactor(0.6)
                    .shadow(color: look.drop ?? .clear, radius: 0, x: look.drop == nil ? 0 : 4 * k, y: look.drop == nil ? 0 : 4 * k)
                    .shadow(color: look.glow ?? .clear, radius: look.glow == nil ? 0 : 12 * k)
                    .shadow(color: look.glow2 ?? .clear, radius: look.glow2 == nil ? 0 : 24 * k)
                Text(look.sub).font(.text(22 * k, 700)).foregroundStyle(Color.white.opacity(0.9)).lineLimit(1).minimumScaleFactor(0.75)
            }
            .padding(26 * k)
        }
        .frame(width: w, height: h)
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
    }
}

/// A music tile under the remote: lifted, with an ivory frame.
struct TileButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Styled(configuration: configuration) }
    struct Styled: View {
        let configuration: Configuration
        @Environment(\.isFocused) var focused
        var body: some View {
            configuration.label
                .overlay(RoundedRectangle(cornerRadius: 30, style: .continuous).stroke(focused ? Color.ivory : Color.white.opacity(0.18), lineWidth: focused ? 7 : 2))
                .compositingGroup()
                .scaleEffect(configuration.isPressed ? 0.97 : focused ? 1.08 : 1)
                .shadow(color: .black.opacity(focused ? 0.6 : 0.2), radius: focused ? 30 : 10, y: focused ? 18 : 6)
                .zIndex(focused ? 1 : 0)
                .animation(.easeOut(duration: 0.15), value: focused)
        }
    }
}
