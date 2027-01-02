import SwiftUI

// Pieces shared by the screens: the stage background, player pictures and cards, the scores column, buttons.

struct Stage: View {
    let theme: String
    var moment: String? = nil // lightning, final, winner
    @Environment(Game.self) var game
    var backdrop: String {
        if let m = moment, let p = game.content.moments[m] { return p }
        return game.content.categories.first(where: { $0.id == theme })?.bg ?? "art/bg/main.webp"
    }
    var body: some View {
        let p = Palette.of(theme)
        let path = backdrop
        ZStack {
            p.bg
            if let img = Art.image(path) {
                // pinned to the screen: art that isn't 16:9 would otherwise make the page wider than the TV
                Image(uiImage: img).resizable().scaledToFill()
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
                    .clipped()
                    .transition(.opacity)
                    .id(path)
            }
            // a dim behind the words, darker at the edges where the text sits
            LinearGradient(colors: [.black.opacity(0.55), .black.opacity(0.35), .black.opacity(0.7)], startPoint: .top, endPoint: .bottom)
            // the set's painted lights, alive (the Pop-Punk trial): above the dim, so they glow through it
            if moment == nil, let lights = game.content.lights?[theme]?.wide {
                StageLights(map: lights).id(theme).transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.6), value: path)
        .ignoresSafeArea()
    }
}

/// A player's picture: their selfie, their badge (initial on their colour), their character, or "?" while picking.
struct Picture: View {
    let player: Player
    @Environment(Game.self) var game
    var body: some View {
        GeometryReader { g in
            ZStack {
                if let ph = player.photo, let img = Art.photo(ph) {
                    Image(uiImage: img).resizable().scaledToFill()
                } else if player.badge != nil {
                    let pal = Palette.of(game.theme)
                    let tc = [pal.accent, pal.second, Color(hex: "#59f2dd"), Color(hex: "#ffb86b")][Int(Looks.nameHash(player.name) % 4)]
                    ZStack {
                        tc.opacity(0.85)
                        Text(Looks.initial(player.name)).font(.display(g.size.width * 0.55)).foregroundStyle(Color.bg)
                    }
                } else if let c = game.content.character(player.avatar), let img = Art.image(c.picture(kids: game.prefs.mode == "kids")) {
                    Image(uiImage: img).resizable().scaledToFill()
                        .frame(width: g.size.width, height: g.size.height, alignment: .top) // hats, hair and faces stay in view
                } else {
                    ZStack {
                        Color.surface
                        Text("?").font(.display(g.size.width * 0.5)).foregroundStyle(Color.muted)
                    }
                }
            }
            .frame(width: g.size.width, height: g.size.height)
            .clipped()
        }
    }
}

struct Thumb: View {
    let player: Player
    var size: CGFloat = 64
    var body: some View {
        Picture(player: player)
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous).stroke(Color.line, lineWidth: 2))
            .opacity(player.online ? 1 : 0.45)
    }
}

/// The framed look for big spots: lobby, podium.
struct PlayerCard: View {
    let player: Player
    var width: CGFloat = 200
    var crown = false
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        VStack(spacing: 0) {
            Picture(player: player)
                .frame(width: width, height: width * 4 / 3)
            Text(player.name)
                .font(.display(width * 0.13)).lineLimit(1).minimumScaleFactor(0.5)
                .foregroundStyle(Color.ink)
                .padding(.horizontal, 10).padding(.vertical, width * 0.04)
                .frame(maxWidth: .infinity)
                .background(crown ? Color.gold.opacity(0.35) : pal.glow.opacity(0.75))
        }
        .frame(width: width)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(crown ? Color.gold : Color.white.opacity(0.18), lineWidth: crown ? 4 : 2))
        .opacity(player.online ? 1 : 0.5)
        .overlay(alignment: .topTrailing) {
            if !player.ready && player.online { Text("making their look…").font(.text(15, 700)).padding(6).background(.black.opacity(0.6), in: Capsule()).padding(8) }
        }
    }
}

/// The scores down the side during a game; "✓ in" once someone has answered.
struct MiniScores: View {
    @Environment(Game.self) var game
    var body: some View {
        let list = game.ranked()
        // up to 8 players: name above score; more: one line each, so a big party still fits the screen's height
        let dense = list.count > 8
        VStack(alignment: .leading, spacing: dense ? 4 : list.count > 6 ? 8 : 14) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, p in
                let inNow = isIn(p)
                let score = Text("\(p.score)").font(.display(dense ? 22 : 24)).monospacedDigit().foregroundStyle(i == 0 && p.score > 0 ? Color.gold : Color.muted)
                HStack(spacing: dense ? 10 : 14) {
                    Thumb(player: p, size: dense ? 40 : list.count > 6 ? 52 : 64)
                    if dense {
                        Text(p.name).font(.text(22, 700)).lineLimit(1).foregroundStyle(Color.ink)
                        Spacer(minLength: 4)
                        score
                    } else {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.name).font(.text(24, 700)).lineLimit(1).foregroundStyle(Color.ink)
                            HStack(spacing: 8) {
                                score
                                if p.streak >= 3 { Text("🔥\(p.streak)").font(.text(20, 700)) }
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    if inNow { Text(dense ? "✓" : "✓ in").font(.text(20, 800)).foregroundStyle(Color.right) }
                }
                .padding(.vertical, dense ? 3 : 6).padding(.horizontal, 12)
                .background(inNow ? Color.right.opacity(0.1) : Color.clear, in: RoundedRectangle(cornerRadius: 14))
                .animation(.easeOut(duration: 0.2), value: inNow)
            }
        }
        .frame(width: 360, alignment: .leading)
        .animation(.spring(response: 0.5, dampingFraction: 0.8), value: list.map(\.id))
    }
    func isIn(_ p: Player) -> Bool {
        switch game.phase {
        case .live?: return game.answers[p.id] != nil
        case .bet?: return game.bonus?.bets[p.id] != nil
        case .trivia?: return game.bonus?.picks[p.id] != nil
        default: return false
        }
    }
}

struct BigButton: View {
    let title: String
    var enabled = true
    let action: () -> Void
    @Environment(Game.self) var game
    @Environment(\.mainFocus) var mainFocus
    var body: some View {
        let b = Button(action: action) {
            Text(title).font(.text(34, 800)).padding(.horizontal, 44).padding(.vertical, 18)
        }
        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent, primary: true))
        .disabled(!enabled)
        // in a game, the remote lands on the screen's main button (never on Exit in the corner)
        if let mainFocus { b.focused(mainFocus) } else { b }
    }
}

/// The focus of each game screen's main button (Start round, Next round, Don't wait…), set by the game screens' root.
private struct MainFocusKey: EnvironmentKey { static let defaultValue: FocusState<Bool>.Binding? = nil }
extension EnvironmentValues {
    var mainFocus: FocusState<Bool>.Binding? {
        get { self[MainFocusKey.self] }
        set { self[MainFocusKey.self] = newValue }
    }
}
extension View {
    /// A game screen's other main button (Don't wait, Skip): the remote lands on it, as on a BigButton.
    @ViewBuilder func mainFocus(_ b: FocusState<Bool>.Binding?) -> some View { if let b { focused(b) } else { self } }
}

/// Exit, in the top corner of every game screen (the owner's request): asks first, then leaves the game. Back on the
/// remote asks the same. The phones go back to their lobby and stay joined.
/// Exit's box: Keep playing first, where the remote starts, so a stray click (or two) never ends the game.
/// The remote's Back button closes it too. `done(nil)` keeps playing; true goes to the main screen; false to the lobby.
struct LeaveBox: View {
    let done: (Bool?) -> Void
    @Environment(Game.self) var game
    @FocusState private var focus: Int?
    var body: some View {
        let accent = Palette.of(game.theme).accent
        ZStack {
            Color.black.opacity(0.62).ignoresSafeArea()
            VStack(alignment: .leading, spacing: 16) {
                Text("Leave this game?").font(.display(52)).foregroundStyle(Color.ink).padding(.leading, 8)
                Text("Everyone's phone goes back to the lobby and stays in for the next game.")
                    .font(.text(24, 600)).foregroundStyle(Color.muted).padding(.leading, 8).padding(.bottom, 10)
                    .fixedSize(horizontal: false, vertical: true)
                ForEach(Array(["Keep playing", "Back to the lobby (same music)", "Back to the main screen"].enumerated()), id: \.offset) { i, t in
                    Button { done(i == 0 ? nil : Optional(i == 2)) } label: {
                        Text(t).font(.text(30, 800)).padding(.horizontal, 32).padding(.vertical, 16)
                            .frame(width: 680, alignment: .leading)
                    }
                    .buttonStyle(StageButton(accent: accent, primary: i == 0))
                    .focused($focus, equals: i)
                }
            }
            .padding(.horizontal, 44).padding(.vertical, 40)
            .frame(width: 780)
            .background(Color(hex: "#1a1726").opacity(0.97), in: RoundedRectangle(cornerRadius: 34))
            .overlay(RoundedRectangle(cornerRadius: 34).stroke(Color.line, lineWidth: 2))
            .shadow(color: .black.opacity(0.6), radius: 40, y: 20)
        }
        .defaultFocus($focus, 0)
        .onAppear { Task { @MainActor in try? await Task.sleep(nanoseconds: 100_000_000); focus = 0 } }
    }
}

struct ExitButton: View {
    let action: () -> Void
    @Environment(Game.self) var game
    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: "xmark").font(.system(size: 20, weight: .heavy))
                Text("Exit").font(.text(22, 800))
            }
            .padding(.horizontal, 24).padding(.vertical, 10)
        }
        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
    }
}

struct StageButton: ButtonStyle {
    let accent: Color
    var primary = false
    func makeBody(configuration: Configuration) -> some View { Styled(configuration: configuration, accent: accent, primary: primary) }
    struct Styled: View {
        let configuration: Configuration
        let accent: Color
        let primary: Bool
        @Environment(\.isFocused) var focused
        @Environment(\.isEnabled) var enabled
        var body: some View {
            configuration.label
                .foregroundStyle(focused ? Color.bg : Color.ink)
                .background(focused ? (primary ? Color.ivory : Color.ink) : (primary ? accent.opacity(0.35) : Color.surface), in: Capsule())
                .overlay(Capsule().stroke(focused ? Color.clear : (primary ? accent : Color.line), lineWidth: 2))
                .scaleEffect(configuration.isPressed ? 0.96 : focused ? 1.06 : 1)
                .shadow(color: .black.opacity(focused ? 0.4 : 0), radius: 18, y: 8)
                .opacity(enabled ? 1 : 0.45)
                .animation(.easeOut(duration: 0.15), value: focused)
        }
    }
}

/// "Now playing · title · artist" in the corner while a song plays.
struct NowPlaying: View {
    @Environment(Game.self) var game
    var body: some View {
        if let np = game.nowPlaying {
            HStack(spacing: 14) {
                Image(systemName: "music.note").font(.system(size: 26, weight: .bold)).foregroundStyle(Palette.of(game.theme).accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text(np.label.uppercased()).font(.text(16, 800)).foregroundStyle(Color.muted).kerning(1.5)
                    Text("\(np.title) · \(np.artist)").font(.text(24, 700)).foregroundStyle(Color.ink).lineLimit(1)
                }
            }
            .padding(.horizontal, 22).padding(.vertical, 12)
            .background(.black.opacity(0.55), in: Capsule())
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}

extension View {
    /// A dark panel behind words that sit over artwork.
    func panel(_ r: CGFloat = 28) -> some View {
        self.padding(28).background(.black.opacity(0.5), in: RoundedRectangle(cornerRadius: r, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: r, style: .continuous).stroke(Color.line, lineWidth: 1))
    }
}
