import SwiftUI

// The lobby: the code and QR for phones, everyone who's joined, the game settings, Start game.

struct LobbyView: View {
    @Environment(Game.self) var game
    @State private var removing: Player? = nil
    var body: some View {
        let pal = Palette.of(game.theme)
        HStack(alignment: .top, spacing: 70) {
            // ---- joining ----
            VStack(alignment: .leading, spacing: 16) {
                Text("Beat the Line").font(.display(72)).foregroundStyle(Color.ink)
                Text("You know the song. Prove it.").font(.text(30, 700)).foregroundStyle(Color.muted)
                ZStack {
                    RoundedRectangle(cornerRadius: 26, style: .continuous).fill(Color.white)
                    if !game.code.isEmpty, let qr = QR.image(game.joinURL) {
                        Image(uiImage: qr).interpolation(.none).resizable().scaledToFit().padding(22)
                    } else {
                        ProgressView().tint(.black)
                    }
                }
                .frame(width: 320, height: 320)
                .padding(.top, 6)
                Text("Scan with your phone's camera").font(.text(28, 700)).foregroundStyle(Color.ink)
                VStack(alignment: .leading, spacing: 10) {
                    Text("or go to **joshgleb.github.io/beat-the-line/next/beta** and enter").font(.text(22)).foregroundStyle(Color.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 12) {
                        ForEach(Array(Array(game.code.isEmpty ? "····" : game.code).enumerated()), id: \.offset) { _, ch in
                            Text(String(ch)).font(.display(64)).foregroundStyle(Color.ink)
                                .frame(width: 84, height: 96)
                                .background(Color.surface, in: RoundedRectangle(cornerRadius: 16))
                                .overlay(RoundedRectangle(cornerRadius: 16).stroke(pal.accent.opacity(0.6), lineWidth: 2))
                        }
                    }
                }
                Text(game.netStatus).font(.text(22)).foregroundStyle(Color.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(width: 560, alignment: .leading)

            // ---- players and settings ----
            VStack(alignment: .leading, spacing: 20) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Players").font(.display(48)).foregroundStyle(Color.ink)
                    if !game.players.isEmpty { Text("\(game.players.count)").font(.display(40)).foregroundStyle(pal.accent) }
                    Spacer()
                }
                if game.players.isEmpty {
                    Text("Waiting for phones to join…").font(.text(30, 700)).foregroundStyle(Color.muted)
                        .frame(maxWidth: .infinity, minHeight: 300, alignment: .center)
                        .background(Color.surface, in: RoundedRectangle(cornerRadius: 24))
                } else {
                    // one row of 4 big cards, then two rows of 4, then rows of 6: the column is about 950 wide and has room for about 530 of cards
                    let n = game.players.count
                    let w: CGFloat = n > 8 ? 120 : n > 4 ? 160 : 230
                    LazyVGrid(columns: Array(repeating: GridItem(.fixed(w + 16), spacing: 18), count: n > 8 ? 6 : 4), alignment: .leading, spacing: 18) {
                        ForEach(game.players) { p in
                            Button { removing = p } label: { PlayerCard(player: p, width: w) }
                                .buttonStyle(.card)
                        }
                    }
                }
                Spacer(minLength: 0)
                SettingsRows()
                HStack(spacing: 30) {
                    BigButton(title: "Start game", enabled: !game.players.isEmpty) { game.startGame() }
                        .prefersDefaultFocus(true, in: lobbyFocus)
                    if !game.setupMsg.isEmpty {
                        Text(game.setupMsg).font(.text(24, 700)).foregroundStyle(Color.hot(game.theme)).lineLimit(3)
                    }
                }
            }
        }
        .padding(.horizontal, 90).padding(.vertical, 20)
        .focusScope(lobbyFocus)
        .confirmationDialog("Remove \(removing?.name ?? "")?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible) {
            Button("Remove from the game", role: .destructive) { if let p = removing { game.kick(p.id) }; removing = nil }
            Button("Cancel", role: .cancel) { removing = nil }
        }
    }
    @Namespace private var lobbyFocus
}

extension Color { static func hot(_ theme: String) -> Color { Palette.of(theme).hot } }

/// The settings, as buttons that step through their choices (the remote's select button).
struct SettingsRows: View {
    @Environment(Game.self) var game
    var body: some View {
        let p = game.prefs, kids = p.mode == "kids"
        let cats: [(String, String)] = kids ? [("main", "Disney & pop"), ("xmas", "Christmas")]
            : [("main", "90s pop"), ("club", "2000s club & dance"), ("eighties", "80s"), ("rock", "Classic rock"), ("screen", "TV & movie hits"), ("xmas", "Christmas")]
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 16) {
                Setting(label: "Who's playing", value: kids ? "Kids" : "Grown-ups") { game.setPrefs { $0.mode = kids ? "adults" : "kids" } }
                Setting(label: "Songs", value: cats.first { $0.0 == p.cat }?.1 ?? cats[0].1) {
                    let i = cats.firstIndex { $0.0 == p.cat } ?? -1
                    game.setPrefs { $0.cat = cats[(i + 1) % cats.count].0 }
                }
                if !kids {
                    Setting(label: "Answers", value: p.answer == "mc" ? "Multiple choice" : "Type or say it") { game.setPrefs { $0.answer = p.answer == "mc" ? "type" : "mc" } }
                }
            }
            HStack(spacing: 16) {
                Setting(label: "Level", value: ["Easy", "Medium", "Hard", "Mixtape"][max(0, min(3, p.level - 1))]) { game.setPrefs { $0.level = p.level % 4 + 1 } }
                Setting(label: "Rounds", value: "\(p.rounds)") {
                    let l = [5, 10, 15, 20]; game.setPrefs { $0.rounds = l[((l.firstIndex(of: p.rounds) ?? 1) + 1) % l.count] }
                }
                Setting(label: "Music starts", value: p.lead == 0 ? "From the start" : "\(p.lead)s before") {
                    let l = [30, 45, 60, 0]; game.setPrefs { $0.lead = l[((l.firstIndex(of: p.lead) ?? 1) + 1) % l.count] }
                }
            }
        }
    }
}

struct Setting: View {
    let label: String, value: String
    let action: () -> Void
    @Environment(Game.self) var game
    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                Text(label.uppercased()).font(.text(15, 800)).kerning(1.2).opacity(0.7)
                Text(value).font(.text(24, 700)).lineLimit(1)
            }
            .padding(.horizontal, 26).padding(.vertical, 12)
        }
        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
    }
}

struct LoadingView: View {
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        VStack(spacing: 34) {
            Text(game.catShort).font(.text(28, 800)).foregroundStyle(pal.accent).textCase(.uppercase).kerning(2)
            Text("Getting the songs ready").font(.display(72)).foregroundStyle(Color.ink)
            ZStack(alignment: .leading) {
                Capsule().fill(Color.surface)
                Capsule().fill(pal.accent).frame(width: max(24, 900 * game.loadFrac))
                    .animation(.easeOut(duration: 0.4), value: game.loadFrac)
            }
            .frame(width: 900, height: 18)
            Text(game.loadText).font(.text(28, 700)).foregroundStyle(Color.muted)
            Button { game.cancelLoading() } label: { Text("Cancel").font(.text(26, 700)).padding(.horizontal, 36).padding(.vertical, 14) }
                .buttonStyle(StageButton(accent: pal.accent))
                .padding(.top, 30)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
