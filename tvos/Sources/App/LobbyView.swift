import SwiftUI

// The join screen (step 3 of the lobby): the code and QR for phones, everyone who's joined, how a round works,
// the settings in one line (a box to change them), Start game, and whether the songs are ready (they're found
// while people join). Menu on the remote goes back to the music.

struct LobbyView: View {
    @Environment(Game.self) var game
    @State private var removing: Player? = nil
    @State private var clearing = false
    @State private var settingsOpen = false
    @FocusState private var onStart: Bool
    var body: some View {
        let pal = Palette.of(game.theme)
        let kids = game.prefs.mode == "kids"
        let music = game.musicChoices.first { $0.id == game.prefs.cat }?.name ?? game.catShort
        VStack(alignment: .leading, spacing: 30) {
            SetupBar(step: 3, crumb: (kids ? "Kids" : "Grown-ups", music))
            HStack(alignment: .top, spacing: 70) {
                joining(pal).frame(width: 460, alignment: .leading)
                VStack(alignment: .leading, spacing: 22) {
                    players(pal)
                    if game.players.count <= 6 { HowARound(accent: pal.accent) }
                    SettingsLine { settingsOpen = true }
                    HStack(spacing: 30) {
                        BigButton(title: "Start game", enabled: !game.players.isEmpty) { game.startGame() }
                            .focused($onStart)
                        SongsStatus()
                    }
                    Text("Menu on the remote goes back to change the music").font(.text(20, 600)).foregroundStyle(Color.muted)
                }
            }
        }
        .frame(maxHeight: .infinity, alignment: .top) // the step bar where the other steps have it
        .padding(.horizontal, 90).padding(.vertical, 20)
        .defaultFocus($onStart, true)
        .confirmationDialog("Remove \(removing?.name ?? "")?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible) {
            Button("Remove from the game", role: .destructive) { if let p = removing { game.kick(p.id) }; removing = nil }
            Button("Cancel", role: .cancel) { removing = nil }
        }
        .clearPlayersDialog($clearing, game: game)
        .fullScreenCover(isPresented: $settingsOpen) { SettingsBox().presentationBackground(.clear) }
        .onChange(of: TestHooks.shared.openSettings) { _, v in settingsOpen = v }
        .onAppear {
            game.prepareSongs()
            // the remote starts on Start game (once the music step's tiles have faded out)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { if !game.players.isEmpty { onStart = true } }
        }
    }

    func joining(_ pal: Palette) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            ZStack {
                RoundedRectangle(cornerRadius: 26, style: .continuous).fill(Color.white)
                if !game.code.isEmpty, let qr = QR.image(game.joinURL) {
                    Image(uiImage: qr).interpolation(.none).resizable().scaledToFit().padding(22)
                } else {
                    ProgressView().tint(.black)
                }
            }
            .frame(width: 330, height: 330)
            Text("Scan with your phone's camera").font(.text(28, 700)).foregroundStyle(Color.ink)
            Text("or go to **joshgleb.github.io/beat-the-line/next/beta** and enter").font(.text(22)).foregroundStyle(Color.muted)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 12) {
                ForEach(Array(Array(game.code.isEmpty ? "····" : game.code).enumerated()), id: \.offset) { _, ch in
                    Text(String(ch)).font(.display(60)).foregroundStyle(Color.ink)
                        .frame(width: 80, height: 90)
                        .background(Color.surface, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(pal.accent.opacity(0.6), lineWidth: 2))
                }
            }
            Text(game.netStatus).font(.text(22)).foregroundStyle(Color.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder func players(_ pal: Palette) -> some View {
        HStack(alignment: .center) {
            HStack(alignment: .firstTextBaseline) {
                Text("Players").font(.display(48)).foregroundStyle(Color.ink)
                if !game.players.isEmpty { Text("\(game.players.count)").font(.display(40)).foregroundStyle(pal.accent) }
            }
            Spacer()
            if !game.players.isEmpty { ClearPlayersButton { clearing = true } }
        }
        if game.players.isEmpty {
            Text("Waiting for phones to join…").font(.text(30, 700)).foregroundStyle(Color.muted)
                .frame(maxWidth: .infinity, minHeight: 240, alignment: .center)
                .background(.black.opacity(0.4), in: RoundedRectangle(cornerRadius: 24))
        } else {
            // up to 4: one row of big cards; 5–6: one row; 7–12: two rows of 6; more: rows of 8 (the column is about 1050 wide)
            let n = game.players.count
            let w: CGFloat = n > 12 ? 92 : n > 6 ? 110 : n > 4 ? 140 : 190
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(w + 16), spacing: 18), count: n > 12 ? 8 : n > 4 ? 6 : 4), alignment: .leading, spacing: 18) {
                ForEach(game.players) { p in
                    Button { removing = p } label: { PlayerCard(player: p, width: w) }
                        .buttonStyle(.card)
                }
            }
        }
    }
}

extension Color { static func hot(_ theme: String) -> Color { Palette.of(theme).hot } }

/// Clear all players: empties the board for a new group (the grown-ups' game is over and the kids are up) without
/// closing the app. In the lobby and on Who's playing; asks first.
struct ClearPlayersButton: View {
    let action: () -> Void
    @Environment(Game.self) var game
    var body: some View {
        Button(action: action) { Text("Clear all players").font(.text(22, 700)).padding(.horizontal, 26).padding(.vertical, 12) }
            .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
    }
}
extension View {
    func clearPlayersDialog(_ shown: Binding<Bool>, game: Game) -> some View {
        let n = game.players.count
        return confirmationDialog(n == 1 ? "Clear the 1 player?" : "Clear all \(n) players?", isPresented: shown, titleVisibility: .visible) {
            Button("Clear all players", role: .destructive) { game.clearPlayers() }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Their phones go back to the join screen, so a new group can join.") }
    }
}

/// Three steps for anyone new to the game.
struct HowARound: View {
    let accent: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("HOW A ROUND WORKS").font(.text(18, 800)).kerning(2).foregroundStyle(accent)
            HStack(alignment: .top, spacing: 26) {
                step(1, "A song plays on the TV")
                step(2, "The music stops just before the line")
                step(3, "Answer the question on your phone")
            }
        }
        .padding(.horizontal, 28).padding(.vertical, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(Color.line, lineWidth: 2))
    }
    func step(_ n: Int, _ s: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(n)").font(.text(20, 800)).foregroundStyle(Color.bg).frame(width: 36, height: 36).background(accent, in: Circle())
            Text(s).font(.text(24, 700)).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The game settings in one line ("Easy · 5 rounds · music starts 30s before · type or say it"); opens the box.
struct SettingsLine: View {
    let open: () -> Void
    @Environment(Game.self) var game
    var body: some View {
        Button(action: open) {
            HStack(spacing: 22) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("SETTINGS").font(.text(15, 800)).kerning(1.2).opacity(0.7)
                    Text(Self.summary(game.prefs)).font(.text(24, 700)).lineLimit(1).minimumScaleFactor(0.7)
                }
                HStack(spacing: 8) {
                    Text("Change").font(.text(22, 800))
                    Image(systemName: "chevron.right").font(.system(size: 20, weight: .bold))
                }
                .padding(.leading, 10)
            }
            .padding(.horizontal, 30).padding(.vertical, 12)
        }
        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
    }
    static func summary(_ p: Prefs) -> String {
        var parts = [SettingsBox.levels[max(0, min(3, p.level - 1))], "\(p.rounds) rounds", p.lead == 0 ? "music from the start" : "music starts \(p.lead)s before"]
        if p.mode != "kids" { parts.append(p.answer == "mc" ? "multiple choice" : "type or say it") }
        return parts.joined(separator: " · ")
    }
}

/// Beside Start game: the songs being found while people join, then "Songs ready" (or why there aren't enough).
struct SongsStatus: View {
    @Environment(Game.self) var game
    var body: some View {
        Group {
            if !game.setupMsg.isEmpty {
                Text(game.setupMsg).font(.text(24, 700)).foregroundStyle(Color.hot(game.theme)).lineLimit(3)
            } else if game.prepReady {
                if game.prepNote.isEmpty {
                    Label("Songs ready", systemImage: "checkmark.circle.fill").font(.text(26, 700)).foregroundStyle(Color.right)
                } else {
                    Text(game.prepNote).font(.text(24, 700)).foregroundStyle(Color.hot(game.theme)).lineLimit(3)
                }
            } else {
                HStack(spacing: 14) {
                    ProgressView()
                    Text(game.prepCount == 0 ? "Getting the songs ready…" : "Getting the songs ready · \(game.prepCount) of \(game.prefs.rounds)")
                        .font(.text(24, 700)).foregroundStyle(Color.muted)
                }
            }
        }
        .animation(.easeOut(duration: 0.3), value: game.prepReady)
    }
}

/// Level, rounds, when the music starts and (grown-ups) answers: a row each; a row opens its choices.
/// Menu on the remote goes back from the choices to the rows, then closes the box.
struct SettingsBox: View {
    static let levels = ["Easy", "Medium", "Hard", "Mixtape"], rounds = [5, 10, 15, 20], leads = [30, 45, 60, 0]
    @Environment(Game.self) var game
    @Environment(\.dismiss) var dismiss
    @State private var editing: Int? = nil
    @FocusState private var focus: Int?
    struct Row { let label: String, choices: [String], current: Int, pick: (Int) -> Void }
    var rows: [Row] {
        let p = game.prefs, g = game
        var r = [
            Row(label: "Level", choices: Self.levels, current: max(0, min(3, p.level - 1))) { i in g.setPrefs { $0.level = i + 1 } },
            Row(label: "Rounds", choices: Self.rounds.map { "\($0)" }, current: Self.rounds.firstIndex(of: p.rounds) ?? 1) { i in g.setPrefs { $0.rounds = Self.rounds[i] } },
            Row(label: "Music starts", choices: Self.leads.map { $0 == 0 ? "From the start" : "\($0)s before the line" }, current: Self.leads.firstIndex(of: p.lead) ?? 1) { i in g.setPrefs { $0.lead = Self.leads[i] } },
        ]
        if p.mode != "kids" {
            r.append(Row(label: "Answers", choices: ["Type or say it", "Multiple choice"], current: p.answer == "mc" ? 1 : 0) { i in g.setPrefs { $0.answer = i == 1 ? "mc" : "type" } })
        }
        return r
    }
    var body: some View {
        content.onChange(of: TestHooks.shared.settingRow) { _, v in editing = v }
    }
    @ViewBuilder var content: some View {
        let accent = Palette.of(game.theme).accent, list = rows
        if let e = editing, list.indices.contains(e) {
            let row = list[e]
            ChoiceBox(title: row.label, choices: row.choices, current: row.current, accent: accent) { i in
                if i != row.current { row.pick(i) }
                editing = nil; focus = e
            }
            .onExitCommand { editing = nil; focus = e }
        } else {
            ZStack {
                Color.black.opacity(0.62).ignoresSafeArea()
                VStack(alignment: .leading, spacing: 16) {
                    Text("SETTINGS").font(.text(22, 800)).kerning(2.4).foregroundStyle(accent).padding(.leading, 8)
                    ForEach(list.indices, id: \.self) { i in
                        Button { editing = i } label: {
                            HStack(spacing: 20) {
                                Text(list[i].label).font(.text(30, 800))
                                Spacer(minLength: 20)
                                Text(list[i].choices.indices.contains(list[i].current) ? list[i].choices[list[i].current] : "").font(.text(28, 700)).opacity(0.8)
                                Image(systemName: "chevron.right").font(.system(size: 24, weight: .bold))
                            }
                            .padding(.horizontal, 32).padding(.vertical, 16)
                            .frame(width: 680)
                        }
                        .buttonStyle(StageButton(accent: accent))
                        .focused($focus, equals: i)
                    }
                    HStack {
                        Text("Press a row to change it · Menu closes this").font(.text(18, 600)).foregroundStyle(Color.muted)
                        Spacer()
                        Button { dismiss() } label: { Text("Done").font(.text(24, 800)).padding(.horizontal, 30).padding(.vertical, 10) }
                            .buttonStyle(StageButton(accent: accent))
                            .focused($focus, equals: 99)
                    }
                    .padding(.leading, 8).padding(.top, 6)
                }
                .padding(.horizontal, 44).padding(.vertical, 40)
                .frame(width: 780)
                .background(Color(hex: "#1a1726").opacity(0.97), in: RoundedRectangle(cornerRadius: 34))
                .overlay(RoundedRectangle(cornerRadius: 34).stroke(Color.line, lineWidth: 2))
                .shadow(color: .black.opacity(0.6), radius: 40, y: 20)
            }
            .defaultFocus($focus, 0)
        }
    }
}

/// A setting's choices in a box over the lobby. Select picks one; the remote's Menu button closes it unchanged.
struct ChoiceBox: View {
    let title: String, choices: [String], current: Int, accent: Color
    let pick: (Int) -> Void
    @FocusState private var focus: Int?
    var body: some View {
        ZStack {
            Color.black.opacity(0.62).ignoresSafeArea()
            VStack(alignment: .leading, spacing: 16) {
                Text(title.uppercased()).font(.text(22, 800)).kerning(2.4).foregroundStyle(accent).padding(.leading, 8)
                ForEach(choices.indices, id: \.self) { i in
                    Button { pick(i) } label: {
                        HStack(spacing: 20) {
                            Text(choices[i]).font(.text(30, 700)).lineLimit(1)
                            Spacer(minLength: 20)
                            if i == current { Image(systemName: "checkmark").font(.system(size: 26, weight: .heavy)) }
                        }
                        .padding(.horizontal, 32).padding(.vertical, 16)
                        .frame(width: 600)
                    }
                    .buttonStyle(StageButton(accent: accent, primary: i == current))
                    .focused($focus, equals: i)
                }
                Text("Menu on the remote keeps it as it is").font(.text(18, 600)).foregroundStyle(Color.muted).padding(.leading, 8).padding(.top, 4)
            }
            .padding(.horizontal, 44).padding(.vertical, 40)
            .background(Color(hex: "#1a1726").opacity(0.97), in: RoundedRectangle(cornerRadius: 34))
            .overlay(RoundedRectangle(cornerRadius: 34).stroke(Color.line, lineWidth: 2))
            .shadow(color: .black.opacity(0.6), radius: 40, y: 20)
        }
        .defaultFocus($focus, current)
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
