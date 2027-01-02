import SwiftUI

// A round: the round card, the live round (question, countdown, karaoke lyrics), then the reveal and chat mode.

struct RoundView: View {
    @Environment(Game.self) var game
    /// the final round's card is building: the top line and the scores come in at the end
    var building: Bool { FinalBuild.shared.building(game) }
    var body: some View {
        let pal = Palette.of(game.theme)
        VStack(alignment: .leading, spacing: 0) {
            // top bar
            HStack(alignment: .firstTextBaseline, spacing: 20) {
                if game.isDouble {
                    Text("Final round · double points").font(.display(34)).foregroundStyle(Color.gold)
                } else {
                    Text("Round \(game.idx + 1) of \(game.rounds.count)").font(.display(34)).foregroundStyle(Color.ink)
                }
                Text(game.catShort).font(.text(22, 800)).foregroundStyle(pal.accent).textCase(.uppercase).kerning(2)
                Spacer()
            }
            .padding(.bottom, 24)
            .opacity(building ? 0 : 1)
            HStack(alignment: .top, spacing: 50) {
                ZStack {
                    switch game.phase {
                    case .ready?: ReadyCard()
                    case .live?: LiveRound()
                    case .reveal?: if game.chatting { ChatMode() } else { Reveal() }
                    default: Color.clear
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .animation(.easeInOut(duration: 0.35), value: game.phase)
                .animation(.easeInOut(duration: 0.35), value: game.chatting)
                // after the final round the scores stay hidden: they'd give the winner away before See who won
                if !(game.phase == .reveal && (!game.chatting || game.isDouble)) {
                    MiniScores().panel().opacity(building ? 0 : 1).offset(x: building ? 80 : 0)
                }
            }
        }
        .animation(.easeOut(duration: 0.45), value: building)
        .padding(.horizontal, 90).padding(.vertical, 60)
    }
}

/// Before the music: the round number and Start round (it waits until the song has loaded). The final round's card builds
/// (FinalBuild): "Final round" rises out of the horizon, then "Double points", "Everything to play for." and the rest.
struct ReadyCard: View {
    @Environment(Game.self) var game
    var body: some View {
        let fb = FinalBuild.shared, pal = Palette.of(game.theme), final = game.isDouble, step = fb.stepFor(game)
        let rise = fb.riseFor(game), lit = fb.litFor(game)
        VStack(spacing: final ? 20 : 30) {
            Spacer()
            if final {
                Text("Final round").font(.display(120)).foregroundStyle(Color.gold)
                    .shadow(color: Color.gold.opacity(0.55), radius: 20)
                    // small, at the horizon's bright point (the final round's picture: the middle, 72% of the way down), then up
                    // to its place: the same curve moves and grows it. Measured where it's laid out, as it's drawn (no state,
                    // so moving it can't feed back into where it's measured)
                    .visualEffect { content, proxy in
                        let f = proxy.frame(in: .global)
                        return content
                            .scaleEffect(0.03 + 0.97 * rise)
                            .offset(x: (960 - f.midX) * (1 - rise), y: (778 - f.midY) * (1 - rise))
                    }
                    .opacity(lit ? 1 : 0) // lit at once, a speck on the horizon; the rise itself starts slow
                Text("Double points").font(.display(66)).foregroundStyle(Color.ivory)
                    .scaleEffect(step >= 2 ? 1 : 1.7).opacity(step >= 2 ? 1 : 0)
                Text("Everything to play for.").font(.text(34, 700)).foregroundStyle(Color.muted)
                    .opacity(step >= 3 ? 1 : 0).offset(y: step >= 3 ? 0 : 14)
            } else {
                Text("Round \(game.idx + 1)").font(.display(120)).foregroundStyle(Color.ink)
                Text("Phones ready. Listen for the line.").font(.text(34, 700)).foregroundStyle(Color.muted)
            }
            VStack(spacing: 30) {
                if let f = game.film { FilmBadge(film: f, big: true).padding(.top, 6) }
                if !game.songInfo.isEmpty { Text(game.songInfo).font(.text(26, 700)).foregroundStyle(pal.accent) }
                // has the remote from the start, so a click (or ⏯) starts the round at any point of the build
                BigButton(title: game.cueing ? "Loading the song…" : "Start round", enabled: !game.cueing) { game.startRound() }
                    .padding(.top, 20)
                Text("or press ⏯ on the remote").font(.text(22)).foregroundStyle(Color.muted)
            }
            .opacity(step >= 4 ? 1 : 0).offset(y: step >= 4 ? 0 : 24)
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .onAppear { if final && !game.calm { FinalBuild.shared.start(game.idx) } }
        .onDisappear { FinalBuild.shared.stop() }
    }
}

/// The final round's card, built up as the Final Countdown plays (about 4 s): the gold horizon alone, then "Final round" rises
/// out of its bright point (which flashes), small to big; "Double points" stamps in; "Everything to play for." fades up; then
/// the scores, the song and Start round. Reduced motion: built from the start.
@MainActor @Observable final class FinalBuild {
    static let shared = FinalBuild()
    var step = 4          // 0 the horizon alone, 1 rising, 2 double points, 3 everything to play for, 4 built
    var rise = 1.0        // "Final round": 0 a speck at the horizon's bright point, 1 in its place
    var lit = true        // "Final round" showing (it comes up at once, so the speck is seen leaving the horizon)
    var flashOn = false   // the horizon's bright point flashing as the words leave it
    var round: Int? = nil // the round it's building (or built) for: until it starts, the card is held at the start
    @ObservationIgnored private var task: Task<Void, Never>?
    /// where the card is: held at the start until the build begins, so it never shows built first and then jumps back
    func stepFor(_ g: Game) -> Int { !g.isDouble || g.calm ? 4 : round == g.idx ? step : 0 }
    func riseFor(_ g: Game) -> Double { !g.isDouble || g.calm ? 1 : round == g.idx ? rise : 0 }
    func litFor(_ g: Game) -> Bool { !g.isDouble || g.calm ? true : round == g.idx ? lit : false }
    func building(_ g: Game) -> Bool { g.isDouble && g.phase == .ready && stepFor(g) < 4 }
    func start(_ idx: Int) {
        task?.cancel()
        round = idx; step = 0; rise = 0; lit = false; flashOn = false
        task = Task { @MainActor in
            func wait(_ ms: Double) async -> Bool { try? await Task.sleep(nanoseconds: UInt64(ms * 1_000_000)); return !Task.isCancelled }
            guard await wait(600) else { return } // the gold horizon alone first
            withAnimation(.easeOut(duration: 0.3)) { self.lit = true; self.flashOn = true }
            withAnimation(.timingCurve(0.55, 0, 0.3, 1, duration: 2.0)) { self.rise = 1; self.step = 1 } // slow off the horizon, then rushing up
            guard await wait(350) else { return }
            withAnimation(.easeIn(duration: 1.0)) { self.flashOn = false }
            guard await wait(1750) else { return }
            withAnimation(.spring(response: 0.32, dampingFraction: 0.55)) { self.step = 2 }
            guard await wait(700) else { return }
            withAnimation(.easeOut(duration: 0.5)) { self.step = 3 }
            guard await wait(650) else { return }
            withAnimation(.easeOut(duration: 0.45)) { self.step = 4 }
        }
    }
    /// The simulator's pictures: the card held still partway up (they're taken about 2 s after they're asked for).
    func pose(_ idx: Int, rise r: Double, flash: Bool) {
        task?.cancel(); task = nil
        round = idx; step = 1; lit = true; rise = r; flashOn = flash
    }
    func stop() { task?.cancel(); task = nil; round = nil; step = 4; rise = 1; lit = true; flashOn = false }
}

/// The horizon's bright point flashing as "Final round" leaves it.
struct HorizonFlash: View {
    var body: some View {
        let on = FinalBuild.shared.flashOn
        GeometryReader { g in
            // a soft glow: the gradient follows the ellipse's shape and fades out at its edge (no hard rim)
            Rectangle()
                .fill(EllipticalGradient(colors: [Color.ivory.opacity(0.85), Color.gold.opacity(0.45), Color.gold.opacity(0.12), Color.gold.opacity(0)],
                                         center: .center, startRadiusFraction: 0, endRadiusFraction: 0.5))
                .frame(width: g.size.width * 0.8, height: 190)
                .scaleEffect(x: on ? 1 : 0.15, y: on ? 1 : 0.5)
                .opacity(on ? 1 : 0)
                .position(x: g.size.width / 2, y: g.size.height * 0.72)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
}

struct LiveRound: View {
    @Environment(Game.self) var game
    var body: some View {
        let film = game.film
        if let choices = game.current?.choices { withChoices(choices, film) } else { typed(film) }
    }
    /// Typed or spoken answers: the question, a big countdown, the karaoke lyrics.
    func typed(_ film: Film?) -> some View {
        VStack(spacing: film == nil ? 34 : 24) {
            if let film { FilmBadge(film: film, big: false) }
            question(film == nil ? 66 : 58, lines: 3)
            Countdown(size: 220)
            LyricLines()
            Group {
                if !game.songInfo.isEmpty { Text(game.songInfo) }
                else { Text("\(game.answers.count) of \(game.players.count) locked in") }
            }
            .font(.text(26, 700)).foregroundStyle(Color.muted)
            Spacer(minLength: 0)
            HStack { NowPlaying(); Spacer() }
        }
        .frame(maxWidth: .infinity)
    }
    /// Multiple choice: the four options on the TV too (as on the phones, A to D), so everyone watching can play
    /// along. To keep it airy, the countdown is smaller and sits beside the lyrics; the scores panel shows who's in.
    func withChoices(_ choices: [String], _ film: Film?) -> some View {
        VStack(spacing: film == nil ? 34 : 26) {
            if let film { FilmBadge(film: film, big: false) }
            question(film == nil ? 56 : 50, lines: 2)
            ChoiceGrid(choices: choices)
            HStack(spacing: 46) {
                Countdown(size: 150)
                LyricLines(compact: true)
            }
            .frame(maxWidth: 1150)
            if !game.songInfo.isEmpty { Text(game.songInfo).font(.text(24, 700)).foregroundStyle(Color.muted) }
            Spacer(minLength: 0)
            HStack { NowPlaying(); Spacer() }
        }
        .frame(maxWidth: .infinity)
    }
    func question(_ size: CGFloat, lines: Int) -> some View {
        Text(game.current?.song.q ?? "")
            .font(.display(size)).foregroundStyle(Color.ink).multilineTextAlignment(.center)
            .lineLimit(lines).minimumScaleFactor(0.6)
            .frame(maxWidth: 1150)
            .padding(.top, 10)
    }
}

/// The round's countdown ring; it turns hot for the last few seconds.
struct Countdown: View {
    let size: CGFloat
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme), secs = max(0, Int(game.left.rounded(.up))), line = size * 0.064
        ZStack {
            Circle().stroke(Color.white.opacity(0.12), lineWidth: line)
            Circle().trim(from: 0, to: game.progress)
                .stroke(game.incoming ? pal.hot : pal.accent, style: StrokeStyle(lineWidth: line, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.linear(duration: 0.25), value: game.progress)
            Text("\(secs)").font(.display(size * 0.44)).monospacedDigit().foregroundStyle(game.incoming ? pal.hot : Color.ink)
                .scaleEffect(game.incoming ? 1.12 : 1)
                .animation(.spring(response: 0.25, dampingFraction: 0.5), value: secs)
        }
        .frame(width: size, height: size)
    }
}

/// The four options in two rows, lettered A to D in the phones' order; the lightning round's look, a little lighter.
struct ChoiceGrid: View {
    let choices: [String]
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 22), GridItem(.flexible(), spacing: 22)], spacing: 18) {
            ForEach(Array(choices.enumerated()), id: \.offset) { i, c in
                HStack(spacing: 18) {
                    Text(["A", "B", "C", "D"][min(i, 3)]).font(.display(32)).foregroundStyle(pal.accent).frame(width: 44)
                    Text(c).font(.text(30, 800)).foregroundStyle(Color.ink).lineLimit(1).minimumScaleFactor(0.6)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 26).padding(.vertical, 18)
                .background(Color.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.line, lineWidth: 2))
            }
        }
        .frame(maxWidth: 1150)
    }
}

/// Karaoke: the last line, then the current one lighting up word by word. The answer is hidden: on the answer line,
/// and anywhere else it shows up on screen before the reveal.
struct LyricLines: View {
    var compact = false // beside the countdown when the options are on screen
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        VStack(spacing: compact ? 10 : 14) {
            if let r = game.current {
                let c = game.lyricIndex
                line(r, c - 1).font(.text(compact ? 26 : 30, 700)).foregroundStyle(Color.muted.opacity(0.8))
                Group {
                    if c < 0 { Text(" ") }
                    else { line(r, c, sung: c == r.i ? nil : game.sungWords) }
                }
                .font(.text(compact ? 36 : 44, 800))
            }
        }
        .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
        .frame(maxWidth: compact ? CGFloat.infinity : 1250, minHeight: compact ? 130 : 150)
        .tint(pal.accent)
    }
    /// A line of lyrics with every copy of the answer as a solid bar (the whole answer line when the answer can't be
    /// found in it word for word). `sung`: how many words have lit up so far.
    func line(_ r: Round, _ i: Int, sung: Int? = nil) -> Text {
        guard i >= 0, i < r.lines.count else { return Text(" ") }
        let words = r.lines[i].text.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        var hide = Lyrics.answerWords(words, song: r.song)
        if i == r.i && hide.isEmpty { hide = Set(words.indices) }
        let bar = Palette.of(game.theme).accent.opacity(0.55)
        var a = AttributedString()
        for (k, w) in words.enumerated() {
            if k > 0 {
                var gap = AttributedString(" ")
                if hide.contains(k) && hide.contains(k - 1) { gap.foregroundColor = Color.clear; gap.backgroundColor = bar }
                a += gap
            }
            var piece = AttributedString(w)
            if hide.contains(k) { piece.foregroundColor = Color.clear; piece.backgroundColor = bar }
            else if let n = sung { piece.foregroundColor = k < n ? Color.ivory : Color.muted }
            a += piece
        }
        return Text(a)
    }
}

/// Time's up → the answer → right and wrong, row by row → everyone slides into their new place.
struct Reveal: View {
    @Environment(Game.self) var game
    var body: some View {
        let step = game.revealStep, big = game.players.count > 6 // big parties: results in two columns, a smaller heading
        VStack(spacing: big ? 12 : 22) {
            if step == 0 {
                Spacer()
                Text("Time's up!").font(.display(130)).foregroundStyle(Color.ink)
                    .transition(.scale(scale: 1.4).combined(with: .opacity))
                Spacer()
            } else if let r = game.current {
                VStack(spacing: 10) {
                    Text("THE LINE").font(.text(22, 800)).kerning(3).foregroundStyle(Color.muted)
                    Text(r.song.a).font(.display(big ? 64 : 92)).foregroundStyle(Color.ivory).multilineTextAlignment(.center)
                        .lineLimit(2).minimumScaleFactor(0.5)
                        .transition(.scale(scale: 1.3).combined(with: .opacity))
                    Text(answerLine(r)).font(.text(26, 700)).foregroundStyle(Color.muted).lineLimit(2).multilineTextAlignment(.center)
                    if step >= 2 { Tally().transition(.opacity) }
                }
                .frame(maxWidth: 1400)
                if step >= 2 { Results().transition(.opacity) }
                Spacer(minLength: 0)
                HStack(alignment: .bottom) {
                    NowPlaying()
                    Spacer()
                    BigButton(title: nextTitle) { step == 3 ? game.nextRound() : game.skipBuildUp() }
                }
            }
        }
        .animation(.spring(response: 0.45, dampingFraction: 0.75), value: step)
        .frame(maxWidth: .infinity)
    }
    var nextTitle: String {
        if game.idx >= game.rounds.count - 1 { return "See who won" }
        return game.nextIsBonus ? "Lightning round" : "Next round"
    }
    func answerLine(_ r: Round) -> AttributedString {
        let full = r.lines.indices.contains(r.i) ? r.lines[r.i].text : ""
        var out = AttributedString()
        if Answers.norm(full) != Answers.norm(r.song.a), let parts = Lyrics.answerParts(full, answer: r.song.a) {
            let (pre, mid, post) = parts
            out += AttributedString("“" + pre)
            var m = AttributedString(mid); m.foregroundColor = Color.ivory
            out += m
            out += AttributedString(post + "” · ")
        }
        out += AttributedString("\(r.song.title) · \(r.song.artistName)")
        return out
    }
}

struct Tally: View {
    @Environment(Game.self) var game
    var body: some View {
        let n = game.players.count, right = game.players.filter { game.answers[$0.id]?.ok == true }.count
        let text: String = n == 0 ? "" : n > 1 && right == n ? "Everyone got it!" : right == 0 ? (n > 1 ? "Nobody got it" : "Missed it") : "\(right) of \(n) got it right"
        Text(text).font(.text(28, 800)).foregroundStyle(right > 0 ? Color.right : Color.wrong)
            .padding(.horizontal, 20).padding(.vertical, 8)
            .background((right > 0 ? Color.right : Color.wrong).opacity(0.12), in: Capsule())
    }
}

/// The scoreboard rows: they appear in last round's order, then slide to their new places.
struct Results: View {
    @Environment(Game.self) var game
    var body: some View {
        let settled = game.revealStep == 3, final = game.isDouble
        // the final round: everyone stays where they were, with no totals or places (they'd give the winner away)
        let order = settled && !final ? game.ranked() : game.previousOrder()
        let shown = settled ? order.count : game.rowsShown
        let rank = Dictionary(uniqueKeysWithValues: game.ranked().enumerated().map { ($0.element.id, $0.offset) })
        // more than 6 players: two columns (1–6 on the left, the rest on the right) so everyone fits on screen
        let cols = order.count > 6 ? 2 : 1, per = (order.count + cols - 1) / max(cols, 1)
        let tall = cols > 1, compact = per > 6
        HStack(alignment: .top, spacing: 18) {
            ForEach(0..<cols, id: \.self) { c in
                VStack(spacing: tall ? 6 : 10) {
                    ForEach(Array(order.enumerated()).filter { $0.offset / per == c }, id: \.element.id) { k, p in
                        ResultRow(player: p, rank: rank[p.id] ?? k, tall: tall, compact: compact, final: final)
                            .opacity(k < shown ? 1 : 0)
                            .offset(x: k < shown ? 0 : -40)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .top)
            }
        }
        .frame(maxWidth: tall ? 1580 : 1250)
        .animation(.spring(response: 0.5, dampingFraction: 0.8), value: order.map(\.id))
        .animation(.easeOut(duration: 0.2), value: shown)
    }
}

struct ResultRow: View {
    let player: Player, rank: Int, tall: Bool
    var compact = false // more than 12 players: no second line
    var final = false   // the final round: the round's points only, no place or total
    @Environment(Game.self) var game
    /// places moved up (+) or down (-) since last round
    var moved: Int {
        guard !final, game.revealStep == 3, game.idx > 0, let was = game.prevRank[player.id] else { return 0 }
        return was - rank
    }
    var body: some View {
        let a = game.answers[player.id], settled = game.revealStep == 3
        let pts = settled ? (a?.pts ?? 0) : 0
        let tint: Color = a == nil ? .clear : a!.ok ? .right : .wrong
        HStack(spacing: tall ? 14 : 20) {
            if !final {
                HStack(spacing: 4) {
                    Text("\(rank + 1)").font(.display(tall ? 24 : 28)).monospacedDigit().foregroundStyle(Color.muted)
                    if moved > 0 { Text("▲\(moved)").font(.text(16, 800)).foregroundStyle(Color.right) }
                    if moved < 0 { Text("▼\(-moved)").font(.text(16, 800)).foregroundStyle(Color.wrong) }
                }
                .frame(width: tall ? 64 : 80, alignment: .leading)
            }
            Text(a == nil ? "–" : a!.ok ? "✓" : "✗").font(.text(tall ? 24 : 30, 800)).foregroundStyle(a == nil ? Color.muted : tint)
                .frame(width: tall ? 38 : 46, height: tall ? 38 : 46).background(tint.opacity(0.18), in: Circle())
            Thumb(player: player, size: compact ? 40 : tall ? 50 : 60)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 10) {
                    Text(player.name).font(.text(tall ? 24 : 28, 800)).foregroundStyle(Color.ink).lineLimit(1)
                    if game.fastest == player.id && settled { Text("⚡ Fastest").font(.text(18, 800)).foregroundStyle(Color.gold) }
                    if player.streak >= 3 && settled { Text("🔥\(player.streak)").font(.text(20, 800)) }
                }
                if !compact {
                    Text(a == nil ? "no answer" : a!.ok ? "got it" : "said “\(a!.text)”").font(.text(tall ? 18 : 20)).foregroundStyle(Color.muted).lineLimit(1)
                }
            }
            Spacer()
            Text(pts > 0 ? "+\(pts)" : pts < 0 ? "\(pts)" : "–").font(.display(tall ? 26 : 30)).monospacedDigit()
                .foregroundStyle(pts > 0 ? Color.right : pts < 0 ? Color.wrong : Color.muted)
                .frame(width: tall ? 100 : 130, alignment: .trailing)
            if !final {
                Text("\(settled ? player.score : game.before[player.id] ?? player.score)").font(.display(tall ? 28 : 34)).monospacedDigit()
                    .foregroundStyle(rank == 0 && settled ? Color.gold : Color.ink)
                    .frame(width: tall ? 110 : 140, alignment: .trailing)
                    .contentTransition(.numericText())
            }
        }
        .padding(.horizontal, tall ? 16 : 24).padding(.vertical, compact ? 4 : tall ? 6 : 10)
        .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(game.fastest == player.id && settled ? Color.gold.opacity(0.7) : Color.line, lineWidth: 2))
        .background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 18))
        .animation(.easeOut(duration: 0.6), value: settled)
    }
}

/// After the reveal has sunk in: the song plays on, everyone chats; the leader and what's next.
struct ChatMode: View {
    @Environment(Game.self) var game
    var body: some View {
        let r = game.current, top = game.ranked().first, left = game.rounds.count - game.idx - 1
        VStack(spacing: 24) {
            Spacer()
            Text("NOW PLAYING").font(.text(22, 800)).kerning(3).foregroundStyle(Color.muted)
            Text(r?.song.title ?? "").font(.display(96)).foregroundStyle(Color.ink).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.5)
            Text(r?.song.artistName ?? "").font(.text(38, 700)).foregroundStyle(Color.muted)
            if let top, left > 0 { Text("Leader: \(top.name) · \(top.score)").font(.text(30, 800)).foregroundStyle(Color.gold).padding(.top, 20) } // not after the final round
            Text(left > 1 ? "\(left) rounds to go" : left == 1 ? "Last round next · double points!" : "Final results next").font(.text(28, 700)).foregroundStyle(Color.muted)
            Spacer()
            HStack(spacing: 24) {
                Button { game.showScores() } label: { Text("Scores").font(.text(28, 700)).padding(.horizontal, 36).padding(.vertical, 16) }
                    .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
                BigButton(title: left > 0 ? (game.nextIsBonus ? "Lightning round" : "Next round") : "See who won") { game.nextRound() }
            }
        }
        .frame(maxWidth: .infinity)
    }
}

/// TV & movie hits, kids' films and cartoon theme songs: the film or show the song is from, with its soundtrack's cover
/// (or the words alone when Apple's album doesn't show it). Big on the round card, a tag above the question while the song plays.
struct FilmBadge: View {
    let film: Film
    let big: Bool
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme), side: CGFloat = big ? 230 : 118
        HStack(spacing: big ? 30 : 20) {
            if let art = film.art, let url = URL(string: art.replacingOccurrences(of: "{w}", with: "600").replacingOccurrences(of: "{h}", with: "600")) {
                AsyncImage(url: url) { img in img.resizable().scaledToFill() } placeholder: { Color.white.opacity(0.07) }
                    .frame(width: side, height: side)
                    .clipShape(RoundedRectangle(cornerRadius: big ? 18 : 12))
                    .overlay(RoundedRectangle(cornerRadius: big ? 18 : 12).stroke(Color.white.opacity(0.16), lineWidth: 1.5))
                    .shadow(color: .black.opacity(0.6), radius: 18, y: 10)
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(film.kind == "tv" ? "From the TV show" : film.kind == "cartoon" ? "From the cartoon" : "From the movie")
                    .font(.text(big ? 24 : 20, 800)).kerning(3).textCase(.uppercase).foregroundStyle(Color.muted)
                Text(film.from).font(.display(big ? 64 : 44)).foregroundStyle(pal.accent)
                    .lineLimit(2).minimumScaleFactor(0.6).multilineTextAlignment(.leading)
            }
            .frame(maxWidth: big ? 760 : 820, alignment: .leading)
        }
    }
}
