import SwiftUI

// The lightning round (bet, then a quick trivia question) and the end (the podium, then the scores).

struct BonusView: View {
    @Environment(Game.self) var game
    @Environment(\.mainFocus) var mainFocus
    var body: some View {
        let pal = Palette.of(game.theme)
        HStack(alignment: .top, spacing: 50) {
            VStack(spacing: 26) {
                Text("Lightning round").font(.display(76)).foregroundStyle(Color.gold)
                if let b = game.bonus {
                    Text("A question about **\(b.t.song)** · \(b.t.artist)").font(.text(28)).foregroundStyle(Color.muted)
                    switch game.phase {
                    case .bet?:
                        Spacer(minLength: 0)
                        if game.betsIn { // a moment between the bets and the question
                            Text("Bets are in!").font(.display(84)).foregroundStyle(Color.ink)
                                .transition(.scale(scale: 1.25).combined(with: .opacity))
                            Text("Here comes the question…").font(.text(34, 700)).foregroundStyle(Color.muted)
                            Spacer(minLength: 0)
                            // stays where the remote is (a click here does nothing), so the next click can't land on Exit
                            HStack { Spacer(); skip.opacity(0.35) }
                        } else {
                            Text("Place your bets!").font(.display(84)).foregroundStyle(Color.ink)
                            Text(game.kids ? "Pick how many points to bet. Get it right and win them. Wrong, or no answer, and you lose them." : "Bet on your phone. Get it right to win your bet. Wrong, or no answer, and you lose it.")
                                .font(.text(30, 700)).foregroundStyle(Color.muted).multilineTextAlignment(.center).frame(maxWidth: 1100)
                            Clock()
                            Spacer(minLength: 0)
                            HStack { Spacer(); skip }
                        }
                    case .trivia?, .bonus?:
                        Text(b.t.q).font(.display(game.phase == .bonus ? 46 : 58)).foregroundStyle(Color.ink).multilineTextAlignment(.center).lineLimit(game.phase == .bonus ? 2 : 3).minimumScaleFactor(0.6).frame(maxWidth: 1200)
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 22), GridItem(.flexible(), spacing: 22)], spacing: 22) {
                            ForEach(Array(b.choices.enumerated()), id: \.offset) { i, c in
                                let done = game.phase == .bonus, right = c == b.t.a
                                HStack(spacing: 18) {
                                    Text(["A", "B", "C", "D"][min(i, 3)]).font(.display(34)).foregroundStyle(pal.accent).frame(width: 50)
                                    Text(c).font(.text(32, 800)).foregroundStyle(Color.ink).lineLimit(2).minimumScaleFactor(0.6)
                                    Spacer(minLength: 0)
                                    if done { Text(right ? "✓" : "✗").font(.text(32, 800)).foregroundStyle(right ? Color.right : Color.wrong) }
                                }
                                .padding(.horizontal, 26).padding(.vertical, 22)
                                .background(done ? (right ? Color.right.opacity(0.22) : Color.black.opacity(0.4)) : Color.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 20))
                                .overlay(RoundedRectangle(cornerRadius: 20).stroke(done && right ? Color.right : Color.line, lineWidth: 2))
                                .opacity(done && !right ? 0.55 : 1)
                            }
                        }
                        .frame(maxWidth: 1250)
                        if game.phase == .trivia { Clock(); Spacer(minLength: 0); HStack { Spacer(); skip } }
                        else {
                            BonusWinners()
                            BonusResults()
                            Spacer(minLength: 0)
                            HStack { Spacer(); BigButton(title: game.idx >= game.rounds.count - 1 ? "See who won" : "Next round") { game.nextRound() } }
                        }
                    default: EmptyView()
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .animation(.easeInOut(duration: 0.35), value: game.phase)
            .animation(.spring(response: 0.4, dampingFraction: 0.7), value: game.betsIn)
            MiniScores().panel()
                .padding(.top, 66) // below Exit, as in a round
        }
        .padding(.horizontal, 90).padding(.vertical, 60)
    }
    var skip: some View {
        Button { game.skipWait() } label: { Text("Don't wait").font(.text(26, 700)).padding(.horizontal, 32).padding(.vertical, 14) }
            .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
            .mainFocus(mainFocus) // the remote lands here, not on Exit
    }
}

struct Clock: View {
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        ZStack {
            Circle().stroke(Color.white.opacity(0.12), lineWidth: 12)
            Circle().trim(from: 0, to: Double(game.bonusLeft) / Double(max(1, game.bonusTotal)))
                .stroke(game.bonusLeft <= 5 ? pal.hot : Color.gold, style: StrokeStyle(lineWidth: 12, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.linear(duration: 1), value: game.bonusLeft)
            Text("\(game.bonusLeft)").font(.display(70)).monospacedDigit().foregroundStyle(Color.ink)
        }
        .frame(width: 170, height: 170)
    }
}

/// The lightning round's result in one line: who got it right (or that nobody did).
struct BonusWinners: View {
    @Environment(Game.self) var game
    var body: some View {
        let pal = Palette.of(game.theme)
        let right = game.ranked().filter { game.bonus?.res[$0.id]?.ok == true }
        let names = right.map(\.name)
        let list = names.count > 2 ? names.dropLast().joined(separator: ", ") + " & " + names.last! : names.joined(separator: " & ")
        Group {
            if right.isEmpty { Text("Nobody got it this time!").foregroundStyle(Color.ink) }
            else { (Text("⚡ ") + Text(list).foregroundColor(pal.accent) + Text(" got it right!")).foregroundStyle(Color.ink) }
        }
        .font(.display(46)).lineLimit(2).minimumScaleFactor(0.6).multilineTextAlignment(.center)
    }
}

/// Everyone's bet and what it won or lost: right answers first (biggest win first), then no answer, then wrong answers.
struct BonusResults: View {
    @Environment(Game.self) var game
    var body: some View {
        let res = { (p: Player) -> (bet: Int, pick: String?, ok: Bool, pts: Int) in
            let r = game.bonus?.res[p.id]; return (r?.bet ?? 0, r?.pick, r?.ok ?? false, r?.pts ?? 0)
        }
        let order = { (p: Player) in res(p).ok ? 0 : res(p).pick == nil ? 1 : 2 }
        let list = game.ranked().enumerated().sorted { x, y in
            let a = order(x.element), b = order(y.element)
            if a != b { return a < b }
            if res(x.element).pts != res(y.element).pts { return res(x.element).pts > res(y.element).pts }
            return x.offset < y.offset
        }.map(\.element)
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 300, maximum: 420), spacing: 16)], spacing: 14) {
            ForEach(list) { p in
                let r = res(p)
                HStack(spacing: 12) {
                    Thumb(player: p, size: 48)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(p.name).font(.text(22, 800)).foregroundStyle(Color.ink).lineLimit(1)
                        Text(r.pick == nil ? "no answer" : (r.ok ? "✓ bet " : "✗ bet ") + r.bet.formatted()).font(.text(18, 700)).foregroundStyle(Color.muted).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    Spacer(minLength: 4)
                    Text(r.pts > 0 ? "+\(r.pts)" : r.pts < 0 ? "−\(-r.pts)" : "0").font(.display(30)).monospacedDigit()
                        .foregroundStyle(r.pts > 0 ? Color.right : r.pts < 0 ? Color.wrong : Color.muted)
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(r.ok ? Color.right.opacity(0.16) : Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(r.ok ? Color.right : Color.clear, lineWidth: 2))
            }
        }
        .frame(maxWidth: 1300)
    }
}

/// The podium builds from last place up: 4th place down one at a time (last first), then 3rd, 2nd, a breath with a drum roll,
/// then the winner (and only then their victory song).
struct EndView: View {
    @Environment(Game.self) var game
    @FocusState private var playAgain: Bool
    var body: some View {
        let list = game.ranked(), step = game.podiumStep
        // fits the TV's safe area (about 1760×960): stands 620 tall at most, title, the rest, buttons
        VStack(spacing: 16) {
            Text(step == 3 && list.first != nil ? "\(list[0].name) wins!" : "And the winner is…")
                .font(.display(72)).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(step == 3 ? Color.gold : Color.ink)
                .contentTransition(.opacity)
            HStack(alignment: .bottom, spacing: 50) {
                stand(list, 1, height: 130, show: step >= 2)
                stand(list, 0, height: 190, show: step >= 3)
                stand(list, 2, height: 90, show: step >= 1)
            }
            .frame(maxHeight: .infinity, alignment: .bottom)
            if list.count > 3 {
                // everyone else in one row: up to 6, then "and N more" (each phone shows the whole board). They come up one by
                // one from last place ("and N more" first), toward the podium; the row keeps its room so nothing moves.
                let lastShown = min(8, list.count - 1), extra = list.count > 9, up = game.restShown
                HStack(spacing: 18) {
                    ForEach(Array(list.enumerated().dropFirst(3).prefix(6)), id: \.element.id) { k, p in
                        let on = up > (extra ? 1 : 0) + (lastShown - k)
                        HStack(spacing: 10) {
                            Text("\(k + 1)").font(.display(24)).foregroundStyle(Color.muted)
                            Thumb(player: p, size: 44)
                            Text(p.name).font(.text(22, 700)).foregroundStyle(Color.ink).lineLimit(1)
                            Text("\(p.score)").font(.display(24)).monospacedDigit().foregroundStyle(Color.ink)
                        }
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(.black.opacity(0.45), in: Capsule())
                        .opacity(on ? 1 : 0).offset(y: on ? 0 : 36).scaleEffect(on ? 1 : 0.9)
                    }
                    if extra {
                        Text("and \(list.count - 9) more").font(.text(22, 700)).foregroundStyle(Color.muted)
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .opacity(up >= 1 ? 1 : 0)
                    }
                }
                .animation(.spring(response: 0.45, dampingFraction: 0.7), value: up)
            }
            HStack(alignment: .bottom, spacing: 24) {
                NowPlaying()
                Spacer()
                if step == 3 {
                    Button { game.newGame() } label: { Text("New music or settings").font(.text(26, 700)).padding(.horizontal, 32).padding(.vertical, 16) }
                        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
                    BigButton(title: "Play again") { game.playAgain() }
                        .environment(\.mainFocus, nil) // this screen keeps its own focus
                        .focused($playAgain) // the remote starts on Play again, not the button beside it
                } else {
                    Button { game.skipPodium() } label: { Text("Skip").font(.text(26, 700)).padding(.horizontal, 32).padding(.vertical, 16) }
                        .buttonStyle(StageButton(accent: Palette.of(game.theme).accent))
                        .focused($playAgain) // the remote starts on Skip (then Play again), not on Exit
                }
            }
        }
        .padding(.horizontal, 40).padding(.vertical, 10)
        .animation(.spring(response: 0.55, dampingFraction: 0.7), value: step)
        .onChange(of: step) { _, _ in DispatchQueue.main.async { playAgain = true } }
        .onAppear { playAgain = true }
    }
    @ViewBuilder func stand(_ list: [Player], _ k: Int, height: CGFloat, show: Bool) -> some View {
        if k < list.count {
            let p = list[k], first = k == 0
            VStack(spacing: 10) {
                PlayerCard(player: p, width: first ? 220 : 180, crown: first)
                Text("\(p.score)").font(.display(first ? 46 : 36)).monospacedDigit().foregroundStyle(first ? Color.gold : Color.ink)
                ZStack {
                    RoundedRectangle(cornerRadius: 14).fill(first ? Color.gold.opacity(0.3) : Color.white.opacity(0.1))
                    Text(["1st", "2nd", "3rd"][k]).font(.display(first ? 50 : 36)).foregroundStyle(first ? Color.gold : Color.ink)
                }
                .frame(width: first ? 260 : 210, height: height)
            }
            .opacity(show ? 1 : 0)
            .offset(y: show ? 0 : 60)
        }
    }
}
