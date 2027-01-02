import Foundation

// Playing a game: loading the songs, the rounds, the reveal, the lightning round and the podium (tv.js).
extension Game {
    // ---------- preparing a game ----------
    var pool: [Song] {
        let kids = prefs.mode == "kids"
        if prefs.cat == "xmas" { return content.songs["xmas"] ?? [] }
        if !kids, ["club", "eighties", "rock", "screen", "country", "hiphop", "punk", "onehit", "toons"].contains(prefs.cat) { return content.songs[prefs.cat] ?? [] }
        if kids && ["kidspop", "cartoons"].contains(prefs.cat) { return content.songs[prefs.cat] ?? [] }
        return content.songs[kids ? "kids" : "main"] ?? []
    }
    /// Easy: hooks first, then medium. Medium: medium, then a mix. Hard: deep cuts, then medium. Mixtape: all three, evenly.
    func pickOrder(_ list: [Song], _ level: Int) -> [Song] {
        let recent = Set(store.get("recent", [String]()))
        func by(_ n: Int) -> [Song] { let l = shuffle(list.filter { ($0.lv ?? 2) == n }); return l.filter { !recent.contains($0.id) } + l.filter { recent.contains($0.id) } }
        switch level {
        case 1: return by(1) + by(2) + by(3)
        case 3: return by(3) + by(2) + by(1)
        case 4:
            var lists = [by(1), by(2), by(3)], out: [Song] = []
            while lists.contains(where: { !$0.isEmpty }) { for k in lists.indices where !lists[k].isEmpty { out.append(lists[k].removeLast()) } }
            return out
        default: return by(2) + shuffle(by(1) + by(3))
        }
    }
    func demoFound(_ song: Song) -> Found {
        let at = Double(18 + random(11))
        let lines = [LyricLine(t: 0, text: "♪ ♪ ♪"), LyricLine(t: at, text: song.a), LyricLine(t: at + 3, text: "♪ ♪ ♪")]
        return Found(a: song.a, videoId: "demo-" + song.id, art: "", lines: lines, i: 1, at: at, hits: [Hit(i: 1, at: at)], dur: 200)
    }
    func fits(_ opts: [LyricOption], _ d: Double?) -> LyricOption? {
        guard let d, d > 0 else { return nil }
        return opts.filter { abs($0.duration - d) <= 4 }.sorted { abs($0.duration - d) < abs($1.duration - d) }.first
    }
    func hitFor(_ lines: [LyricLine], _ song: Song, _ hits: [Hit]) -> Hit? {
        Lyrics.pickHit(Lyrics.contextHits(lines, song, hits), lines: lines, song: song, lead: Double(prefs.lead), minCountdown: Game.minCountdown, random: random)
    }

    /// Finds the next game's songs in the background for the current settings (the join screen and the podium call
    /// this). Settings that change the songs start it again; the same settings keep what's found or being found.
    public func prepareSongs() {
        let key = songsKey
        if key == prepKey && (prepTask != nil || prepped?.key == key) { return }
        prepTask?.cancel()
        prepKey = key; prepped = nil; prepReady = false; prepNote = ""; prepCount = 0
        progress(0, prefs.rounds)
        if !cacheLoaded { cache = store.get("cache", Cache()); cacheLoaded = true }
        prepSerial += 1
        let serial = prepSerial, want = prefs.rounds
        prepTask = Task { @MainActor [weak self] in
            guard let self else { return }
            let (got, problem) = await self.gather()
            guard !Task.isCancelled, self.prepSerial == serial else { return }
            self.prepTask = nil
            self.prepped = (key, got, problem)
            self.prepCount = got.count; self.prepReady = true
            self.prepNote = got.count >= min(3, want) ? "" : (problem.isEmpty ? "Couldn't load enough songs. Check the internet connection, then press Start game to try again." : problem)
            if self.startWhenReady { self.startWhenReady = false; self.begin() }
        }
    }
    func progress(_ n: Int, _ want: Int) {
        prepCount = n
        loadText = n == 0 ? "Finding songs…" : "\(n) of \(want) songs ready"; loadFrac = Double(n) / Double(max(want, 1))
    }

    /// Start game: straight to Round 1 when the songs were found while people joined; otherwise the loading screen
    /// until they are.
    public func startGame() {
        guard screen == .lobby || screen == .end else { return }
        if players.isEmpty { setupMsg = "No players yet: scan the code with a phone to join."; return }
        setupMsg = ""
        stopAll(); music.pause(); nowPlaying = nil
        finaleCued = false; sounds.play(.finaleLoad)
        if prepped?.key == songsKey { begin(); return }
        screen = .loading
        startWhenReady = true
        prepareSongs()
        progress(prepCount, prefs.rounds)
    }
    /// Back to the join screen from the loading screen (the songs go on being found).
    public func cancelLoading() { startWhenReady = false; screen = .lobby; setup = .join; phase = nil; broadcast() }

    /// Looks up songs for the current settings until there are enough: the lyrics timed to Apple's recording, and
    /// where the line comes. Returns what it found, and a problem to show if Apple Music turned the app away.
    func gather() async -> (rounds: [Round], problem: String) {
        let want = prefs.rounds
        var got: [Round] = [], used = Set<String>(), problem = ""
        for song in pickOrder(pool, prefs.level) {
            if Task.isCancelled { return (got, problem) }
            if got.count >= want { break }
            if used.contains(song.title) { continue } // one question per song per game
            progress(got.count, want)
            do {
                var c = cache.found[song.id]
                if demo { c = demoFound(song) }
                else if c == nil || c!.a != song.a || c!.dur <= 0 {
                    if let f = cache.failed[song.id], Date().timeIntervalSince(f) < 14 * 86400, c == nil { continue }
                    c = nil
                    try await Task.sleep(nanoseconds: 350_000_000) // pace lookups so the lyrics site doesn't turn us away
                    // every synced-lyrics version, so the one timed to Apple's recording can be picked
                    let opts = try await lyrics.options(song).filter { hitFor($0.lines, song, $0.hits) != nil }
                    guard !opts.isEmpty else { cache.failed[song.id] = Date(); continue }
                    let vkey = song.title + "|" + song.artist
                    if let n = cache.none[vkey], Date().timeIntervalSince(n) < 14 * 86400 { continue }
                    let known = cache.vids[vkey] ?? content.allSongs.filter { $0.title == song.title && $0.artist == song.artist }.compactMap { cache.found[$0.id]?.videoId }.first
                    var vid: CatalogHit? = nil
                    if let k = known, fits(opts, cache.durs[k]) != nil { vid = CatalogHit(id: k, dur: cache.durs[k]!, art: "") }
                    else { vid = try await finder.find(song, durations: opts.map(\.duration)) }
                    var ly: LyricOption? = nil
                    if let v = vid { ly = fits(opts, v.dur); if ly == nil { vid = nil } else { cache.durs[v.id] = v.dur } }
                    guard let v = vid, let l = ly, let h0 = l.hits.first else { cache.none[vkey] = Date(); store.put("cache", cache); continue }
                    cache.vids[vkey] = v.id
                    let art = v.art.isEmpty ? (cache.found.values.first { $0.videoId == v.id }?.art ?? "") : v.art
                    c = Found(a: song.a, videoId: v.id, art: art, lines: l.lines, i: h0.i, at: h0.at, hits: l.hits, dur: l.duration > 0 ? l.duration : 1)
                    cache.found[song.id] = c; store.put("cache", cache)
                }
                guard let f = c else { continue }
                if hitFor(f.lines, song, f.hits) == nil { continue } // line too early for this listening time
                if got.contains(where: { $0.videoId == f.videoId }) { continue } // never the same music twice in a game
                got.append(Round(song: song, videoId: f.videoId, art: f.art, lines: f.lines, i: f.i, at: f.at, hits: f.hits, dur: f.dur))
                used.insert(song.title)
            } catch is CancellationError { return (got, problem) }
            catch let e as CatalogError where e.status == 401 || e.status == 403 {
                problem = "Apple Music didn't accept the app's request (\(e.status)). Check Apple Music is signed in on this Apple TV."; break
            } catch { try? await Task.sleep(nanoseconds: 200_000_000) }
        }
        store.put("cache", cache)
        return (got, problem)
    }

    /// The found songs become the game's rounds (one try: the next Start game finds new songs).
    func begin() {
        guard let p = prepped, p.key == songsKey else { return }
        prepped = nil; prepKey = ""; prepReady = false; prepCount = 0
        var got = p.rounds
        let problem = p.problem, want = prefs.rounds, kids = prefs.mode == "kids"
        if got.count < min(3, want) {
            screen = .lobby; setup = .join
            setupMsg = problem.isEmpty ? "Couldn't load enough songs. Check the internet connection and try again." : problem
            prepNote = ""
            return
        }
        for p in players { p.score = 0; p.streak = 0; p.prevStreak = 0 }
        store.put("recent", Array((got.map(\.song.id) + store.get("recent", [String]())).prefix(60)))
        if prefs.level == 4 { got = shuffle(got) }
        rounds = got; idx = 0
        self.kids = kids; mc = kids || prefs.answer == "mc"
        bonusAt = Game.bonusSlots(got.count); bonusDone = []
        triviaQueue = pickTrivia()
        note = problem.isEmpty ? (got.count < want ? "Found \(got.count) songs this time." : "") : problem
        screen = .round
        setupRound()
        Task { @MainActor [weak self] in await self?.ensureThemes(); await self?.prepareLightning() }
    }

    // ---------- a round ----------
    public var deadline: Double { current?.at ?? 0 }

    func setupRound() {
        stopAll()
        guard var r = current else { return }
        phase = .ready; answers = [:]; fastest = nil; chatting = false; playing = false
        prevRank = rankMap(); revealStep = 3; rowsShown = 0; nowPlaying = nil
        songInfo = note; note = ""
        if idx == 0 { lightsUp() } // the first round's card: the set switches on
        if let h = hitFor(r.lines, r.song, r.hits) { r.i = h.i; r.at = h.at } // varies where in the song the line comes
        r.start = prefs.lead > 0 ? max(0, r.at - Double(prefs.lead)) : 0
        r.choices = mc ? shuffle([r.song.a] + r.song.c) : nil
        rounds[idx] = r
        lyricIndex = -1; sungWords = 0; left = r.at - r.start; progress = 1
        // Start round waits until the song has loaded (never stuck: after 12 s it can be pressed anyway)
        cueing = true
        let round = idx, s = seq
        Task { @MainActor [weak self] in
            guard let self else { return }
            let ok = await self.music.cue(id: r.videoId, start: r.start)
            if self.idx == round && self.seq == s { self.cueing = false; if !ok { self.songFailed() } }
        }
        later(12) { [weak self] in self?.cueing = false }
        if isDouble && !finaleCued { finaleCued = true; sounds.play(.finale(true)) }
        broadcast()
    }

    public func startRound() {
        guard phase == .ready, let r = current else { return }
        phase = .live; songInfo = ""; playing = true
        if isDouble { sounds.play(.finale(false)) }
        nowPlaying = ("Now playing", r.song.title, r.song.artistName)
        lastTick = -1; lastSent = -1; fixAt = .distantPast
        music.seek(to: r.start); music.play()
        checkPlaying(0)
        broadcast()
        tick()
    }
    /// A song can take a few seconds to load: keep waiting while the player says it's loading (up to ~15 s).
    func checkPlaying(_ tries: Int) {
        later(tries == 0 ? 2.5 : 2) { [weak self] in
            guard let self, self.phase == .live || self.phase == .end else { return }
            if self.music.isPlaying { if self.songInfo == "Starting the music…" { self.songInfo = "" }; return }
            if tries < 6 { if self.phase == .live { self.songInfo = "Starting the music…" }; self.checkPlaying(tries + 1); return }
            self.songFailed()
        }
    }
    func songFailed() {
        if phase == .end { nowPlaying = nil; return } // the victory song wouldn't play: keep the winner screen
        guard phase == .ready || phase == .live, let r = current else { return }
        cache.found[r.song.id] = nil; store.put("cache", cache)
        stopAll(); music.pause()
        songInfo = "That song wouldn't play. Skipping…"
        later(1.5) { [weak self] in self?.nextRound() }
    }

    /// Called many times a second while a round plays: the countdown, the karaoke lyrics, the end of the round.
    public func tick() {
        guard phase == .live, let r = current else { return }
        let raw = music.currentTime
        // Safety net: playing well before the start point (it began from the top) → jump to the start point.
        if raw > 0 && raw < r.start - 3 && music.isPlaying && Date().timeIntervalSince(fixAt) > 3 { fixAt = Date(); music.seek(to: r.start) }
        let t = max(r.start, raw), dl = r.at, l = dl - t
        left = l; progress = max(0, min(1, l / max(dl - r.start, 1)))
        let whole = Int(l.rounded(.up))
        if incoming && whole != lastTick { lastTick = whole; sounds.play(.tick(last: whole == 1)) }
        var c = -1
        for (k, line) in r.lines.enumerated() { if line.t <= t { c = k } else { break } }
        let next = c + 1 < r.lines.count ? r.lines[c + 1].t : (c >= 0 ? r.lines[c].t + 4 : 0)
        let frac = c < 0 ? 0 : max(0, min(1, (t - r.lines[c].t) / max(next - r.lines[c].t, 0.5)))
        let words = c < 0 ? 0 : r.lines[c].text.split(whereSeparator: { $0.isWhitespace }).count
        lyricIndex = c; sungWords = c == r.i ? 0 : Int((Double(words) * min(1, frac * 1.15)).rounded(.up))
        let secs = max(0, whole)
        if secs != lastSent { lastSent = secs; broadcast(extra: ["left": .int(secs)]) }
        if l <= 0 { reveal() }
    }

    // ---------- answers: everyone gets one, locked in until the reveal ----------
    func pointsFor(_ a: Answer) -> Int { (a.ok ? Game.WIN + a.bonus : a.miss) * (a.double ? 2 : 1) }
    func answer(_ p: Player, _ raw: String) {
        let text = String(raw.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60))
        guard phase == .live, answers[p.id] == nil, !text.isEmpty, let r = current else { return }
        let t = max(r.start, music.currentTime), dl = r.at
        let frac = max(0, min(1, (dl - t) / max(dl - r.start, 1)))
        if let ch = r.choices, !ch.contains(text) { return }
        let ok = r.choices != nil ? text == r.song.a : Answers.judge(text, r.song)
        answers[p.id] = Answer(id: p.id, name: p.name, text: text, ok: ok, bonus: Int((Double(Game.SPEED) * frac).rounded()), left: max(0, dl - t), double: isDouble, miss: kids ? 0 : Game.WRONG)
        sounds.play(.lock)
        broadcast()
    }

    // ---------- the reveal: answers, points, the leaderboard; the song keeps playing ----------
    func rankMap() -> [String: Int] { var m: [String: Int] = [:]; for (i, p) in ranked().enumerated() { m[p.id] = i }; return m }
    func reveal() {
        guard phase == .live, let r = current else { return }
        phase = .reveal
        before = Dictionary(uniqueKeysWithValues: players.map { ($0.id, $0.score) })
        for (id, var a) in answers { a.pts = pointsFor(a); answers[id] = a; player(id)?.score += a.pts }
        for p in players { p.prevStreak = p.streak; p.streak = answers[p.id]?.ok == true ? p.prevStreak + 1 : 0 }
        pickFastest()
        songInfo = ""; nowPlaying = nil
        _ = r
        buildUp()
        broadcast()
    }
    func pickFastest() {
        let right = answers.values.filter(\.ok).sorted { $0.left > $1.left }
        fastest = right.first?.id
        if rounds.indices.contains(idx) { rounds[idx].fastest = fastest }
    }
    /// The reveal build-up (about 2.5 s): time's up → the answer → right and wrong, row by row → everyone moves to their place.
    func buildUp() {
        if calm { revealStep = 3; rowsShown = players.count; hold = false; landing(); return }
        hold = true; revealStep = 0; rowsShown = 0
        sounds.play(.sting)
        let n = players.count
        later(0.75) { [weak self] in self?.revealStep = 1; self?.sounds.play(.chord) }
        let beat = max(0.09, min(0.16, 1.0 / Double(max(n, 1))))
        later(1.45) { [weak self] in self?.revealStep = 2 }
        let order = previousOrder()
        for (k, p) in order.enumerated() {
            later(1.45 + Double(k) * beat) { [weak self] in
                guard let self else { return }
                self.rowsShown = k + 1
                if let a = self.answers[p.id] { self.sounds.play(a.ok ? .right(k) : .wrong) }
            }
        }
        later(1.45 + Double(n) * beat + 0.25) { [weak self] in self?.landing() }
    }
    /// last round's order (the rows start there, then slide to their new places)
    public func previousOrder() -> [Player] {
        let list = ranked()
        return list.enumerated().sorted { (prevRank[$0.element.id] ?? 1_000_000, $0.offset) < (prevRank[$1.element.id] ?? 1_000_000, $1.offset) }.map(\.element)
    }
    /// The last step (or a skip): everyone slides into place, the fastest player is cheered, and the phones hear how they did.
    public func landing() {
        guard phase == .reveal else { return }
        seq += 1 // stops the build-up's remaining steps
        revealStep = 3; rowsShown = players.count
        sounds.play(fastest != nil ? .fanfare : .miss)
        if hold { hold = false; broadcast() }
        // after the reveal has sunk in, the screen settles into chat mode while the song keeps playing
        later(13) { [weak self] in if self?.phase == .reveal { self?.chatting = true } }
    }
    /// The host pressed the remote during the reveal: skip the build-up, or leave chat mode.
    public func skipBuildUp() { if phase == .reveal && revealStep != 3 { landing() } }
    public func showScores() { chatting = false }
    /// A wrong call fixed by the host: right becomes wrong, or wrong becomes right.
    public func flip(_ id: String) {
        guard phase == .reveal, var a = answers[id] else { return }
        let was = a.pts; a.ok.toggle(); a.pts = pointsFor(a); answers[id] = a
        if let p = player(id) { p.score += a.pts - was; p.streak = a.ok ? p.prevStreak + 1 : 0 }
        pickFastest(); broadcast()
    }

    /// Next round (or the lightning round, or the winner). A song still playing doesn't just cut off: a swoosh swells
    /// for half a second, the song stops at its peak, and the swoosh falls away after it (an app can't fade Apple Music).
    public func nextRound() {
        guard !leaving else { return }
        if music.isPlaying {
            leaving = true
            sounds.play(.swoosh)
            later(Game.swooshPeak) { [weak self] in self?.moveOn() }
            return
        }
        moveOn()
    }
    func moveOn() {
        stopAll(); music.pause(); playing = false
        guard !rounds.isEmpty else { return }
        if phase == .reveal && bonusAt.contains(idx) && !bonusDone.contains(idx) { startBonus(); return }
        idx += 1
        if idx >= rounds.count { idx = rounds.count - 1; endGame(); return }
        setupRound()
    }
    /// the lightning round is on screen
    public var inBonus: Bool { phase == .bet || phase == .trivia || phase == .bonus }
    /// a lightning round comes before the next song
    public var nextIsBonus: Bool { bonusAt.contains(idx) && !bonusDone.contains(idx) && !triviaQueue.isEmpty }
    public func skipRound() { if phase == .ready || phase == .live { nextRound() } }

    // ---------- the end: a slow build from last place up (the rest one by one, 3rd, 2nd, a breath), then the winner ----------
    /// 4th place down, as the podium shows them: up to six in a row, with "and N more" beyond; each comes up on its own.
    public static func restSteps(_ players: Int) -> Int { max(0, min(players, 9) - 3) + (players > 9 ? 1 : 0) }
    public func endGame() {
        stopAll(); music.pause(); playing = false; sounds.play(.finale(false))
        nowPlaying = nil
        let list = ranked(), top = list.first
        phase = .end; screen = .end
        hold = top != nil && !calm; podiumStep = hold ? 0 : 3
        let rest = Game.restSteps(list.count)
        restShown = hold ? 0 : rest
        broadcast()
        prepareSongs()
        if let top { playVictory(top) } // cued now, played when the winner goes up (its name would give it away)
        if !hold { crowned(); return }
        // last place first, about a second apart (quicker in a big party), then 3rd, 2nd, a breath, and the winner
        var t = 1.2
        let gap = rest > 4 ? 0.7 : 0.9
        for k in 0..<rest { later(t) { [weak self] in self?.restShown = k + 1; self?.sounds.play(.tick(last: false)) }; t += gap }
        if rest > 0 { t += 0.4 }
        let stands = list.count >= 3 ? [1, 2] : list.count == 2 ? [2] : []
        for (n, step) in stands.enumerated() {
            let last = n == stands.count - 1 // then a breath, with a drum roll, before the winner
            later(t) { [weak self] in self?.podiumStep = step; self?.sounds.play(.stand(step - 1)); if last { self?.sounds.play(.roll) } }
            t += last ? 2.3 : 1.5
        }
        later(t) { [weak self] in self?.crowned() }
    }
    public func crowned() {
        guard phase == .end else { return }
        seq += 1
        podiumStep = 3; restShown = Game.restSteps(players.count)
        sounds.play(.fanfare)
        if let w = pendingWin { pendingWin = nil; startVictory(w.name, w.song) }
        if hold { hold = false; broadcast() }
    }
    public func skipPodium() { if phase == .end && podiumStep != 3 { crowned() } }
    public func backToLobby() {
        stopAll(); music.pause(); playing = false; nowPlaying = nil; sounds.play(.finale(false))
        phase = nil; rounds = []; idx = 0; bonus = nil; screen = .lobby; setup = .join
        broadcast()
        prepareSongs()
    }
    /// Play again: same music and settings, straight into a new game.
    public func playAgain() { backToLobby(); startGame() }
    /// New music or settings: back through the steps (who's playing, the music, joining); everyone stays in.
    public func newGame() { backToLobby(); setup = .who }
    /// Exit (the corner button, or Back on the remote), at any point in a game or while it loads: the music stops and the
    /// phones go back to their lobby, still joined. To the start (who's playing, then the music), or straight to the lobby.
    public func exitGame(toStart: Bool) {
        if screen == .loading { cancelLoading() } else if screen != .lobby { backToLobby() }
        if toStart { setup = .who }
    }

    // ---------- lightning round: bet on a quick trivia question about a song from the category ----------
    /// two per ten songs: after rounds 4, 8, 12, 16 (never right before the final double-points round's reveal)
    static func bonusSlots(_ n: Int) -> Set<Int> { var s = Set<Int>(); if n >= 5 { for k in 1...(n / 5) where 4 * k < n { s.insert(4 * k - 1) } }; return s }
    func pickTrivia() -> [Trivia] {
        let pool = content.trivia[theme] ?? content.trivia["main"] ?? [], recent = store.get("trivia-recent", [String]())
        return shuffle(pool.filter { !recent.contains($0.id) }) + shuffle(pool.filter { recent.contains($0.id) })
    }
    func round50(_ n: Double) -> Int { Int((n / 50).rounded()) * 50 }
    func maxBet(_ p: Player) -> Int { max(500, round50(Double(max(0, p.score)) / 2)) }
    public func betOptions(_ p: Player) -> [Int] { let m = maxBet(p); var out: [Int] = []; for v in [0, round50(Double(m) / 5), round50(Double(m) / 2), m] where !out.contains(v) { out.append(v) }; return out }
    func startBonus() {
        bonusDone.insert(idx)
        guard !triviaQueue.isEmpty else { nextRound(); return }
        let t = triviaQueue.removeFirst()
        store.put("trivia-recent", Array(([t.id] + store.get("trivia-recent", [String]()).filter { $0 != t.id }).prefix(40)))
        bonus = Bonus(t: t, choices: shuffle([t.a] + t.c))
        phase = .bet; betsIn = false; chatting = false; nowPlaying = nil; songInfo = ""
        sounds.play(.zap); sounds.play(.thunder)
        bonusClock(Game.betSecs) { [weak self] in self?.askBonus() } // first, so the phones get its clock with the new screen
        broadcast()
        playLightning(t)
    }
    /// Music under the lightning round, from the bet to the result. The next round's song stops it (nextRound).
    func playLightning(_ t: Trivia) {
        Task { @MainActor [weak self] in
            guard let self, let s = await self.lightningSong(t) else { return }
            let still = { self.inBonus && self.bonus?.t.id == t.id }
            guard still() else { return }
            if await self.music.cue(id: s.id, start: s.start), still() { self.music.play() }
        }
    }
    func prepareLightning() async { for t in triviaQueue.prefix(bonusAt.count) { _ = await lightningSong(t) } }
    /// The song the question is about, from just before its first chorus. If its title or words give the answer away
    /// ("shake it like a…?"), or Apple hasn't got it, the first that works of: another recording of it in the library,
    /// another of the artist's songs from the same kind of music, a big hit from the category that isn't in this game.
    public func lightningSong(_ t: Trivia, theme: String? = nil) async -> LightningSong? {
        if let s = bolts[t.id] { return s }
        if demo { let s = LightningSong(id: "demo-" + t.id, start: 40, title: t.song, artist: t.artist); bolts[t.id] = s; return s }
        let key = { (s: String) in " " + Answers.norm(s).trimmingCharacters(in: .whitespaces) + " " }
        let answer = key(t.a)
        let holds = { (s: String) in answer.count > 4 && key(s).contains(answer) }
        let th = theme ?? self.theme
        // never a Christmas song outside Christmas, nor a grown-ups' song in the kids' game
        let kidsShelf = ["kids", "kidspop", "cartoons"]
        let fitsTheme = { (k: String) in th == "xmas" ? k == "xmas" : kidsShelf.contains(th) ? kidsShelf.contains(k) : k != "xmas" && !kidsShelf.contains(k) }
        let shelf = Content.shelves.filter(fitsTheme)
            .flatMap { k in (content.songs[k] ?? []).map { (k, $0) } }
        let inGame = Set(rounds.map { key($0.song.title) })
        var picks = [Song(id: "bolt-" + t.id, title: t.song, artist: t.artist, q: "", a: "")]
        var seen: Set<String> = []
        let add = { (s: Song) in let k = key(s.title) + "|" + key(s.artistName); if !seen.contains(k) { seen.insert(k); picks.append(s) } }
        seen.insert(key(t.song) + "|" + key(t.artist))
        for (_, s) in shelf where key(s.title) == key(t.song) { add(s) }
        for (k, s) in shelf where k == th && key(s.artistName) == key(t.artist) { add(s) }
        for (_, s) in shelf where key(s.artistName) == key(t.artist) { add(s) }
        let mine = picks.count
        for (k, s) in shuffle(shelf.filter { $0.0 == th && ($0.1.lv ?? 1) <= 1 && !inGame.contains(key($0.1.title)) }) where k == th { add(s) }
        var tries = 0
        for (n, s) in picks.enumerated() {
            if holds(s.title) { continue }
            if n >= mine { tries += 1; if tries > 4 { break } }
            let sheets = (try? await lyrics.sheets(s)) ?? []
            if sheets.contains(where: { holds($0.lines.map(\.text).joined(separator: " ")) }) { continue }
            var hit = sheets.isEmpty ? nil : try? await finder.find(s, durations: sheets.map(\.duration))
            if hit == nil { hit = try? await finder.find(s, durations: []) }
            guard let v = hit else { continue }
            var start = fits(sheets, v.dur).flatMap { Lyrics.chorusStart($0.lines) } ?? -1
            if start < 0 || start > v.dur * 0.45 { start = min(45, v.dur * 0.25) }
            start = max(0, min(start, v.dur - 75)) // the bet, the question and the result fit before the end
            let found = LightningSong(id: v.id, start: start, title: s.title, artist: s.artistName)
            bolts[t.id] = found
            return found
        }
        return nil
    }
    func bonusClock(_ secs: Int, _ done: @escaping () -> Void) {
        seq += 1
        bonusTotal = secs; bonusLeft = secs
        for k in 1...secs {
            later(Double(k)) { [weak self] in
                guard let self else { return }
                self.bonusLeft = secs - k
                if self.bonusLeft > 0 && self.bonusLeft <= 5 { self.sounds.play(.bonusTick) }
                if self.bonusLeft == 0 { done() } else { self.broadcast() } // the phones show the same clock
            }
        }
    }
    func placeBet(_ p: Player, _ raw: Double) { // a bet sent as the clock ran out still counts: the question isn't up yet
        guard phase == .bet, var b = bonus, b.bets[p.id] == nil else { return }
        var amount = Int(raw.rounded())
        if !betOptions(p).contains(amount) { amount = max(0, min(maxBet(p), amount)) }
        b.bets[p.id] = amount; bonus = b
        sounds.play(.lock)
        broadcast() // the clock runs out like a round's, even once everyone has bet (Don't wait moves on sooner)
    }
    /// The host moved on before the lightning round's clock ran out. Just after the question goes up, a press is ignored:
    /// it was meant for the bets (a second click on Don't wait, which stays in the same place), and it would skip the question.
    public func skipWait() {
        if phase == .bet { askBonus() }
        else if phase == .trivia && Date().timeIntervalSince(askedAt) >= Game.askGuardSecs * timeScale { revealBonus() }
    }
    /// Bets close (the clock ran out, or Don't wait): "Bets are in!" for a moment, with no buttons on the phones (a late tap on
    /// a bet would land on an answer), then the question with its own clock.
    func askBonus() {
        guard phase == .bet, !betsIn else { return }
        betsIn = true; seq += 1; bonusLeft = 0 // stops the bet clock
        sounds.play(.lock)
        broadcast()
        later(betsInSecs) { [weak self] in self?.showQuestion() }
    }
    func showQuestion() {
        guard phase == .bet, betsIn else { return }
        betsIn = false; phase = .trivia; askedAt = Date()
        sounds.play(.ask)
        bonusClock(Game.pickSecs) { [weak self] in self?.revealBonus() }
        broadcast()
    }
    func pickBonus(_ p: Player, _ text: String) {
        guard phase == .trivia, var b = bonus, b.picks[p.id] == nil, b.choices.contains(text) else { return }
        b.picks[p.id] = text; bonus = b
        sounds.play(.lock)
        broadcast() // the clock runs out like a round's, even once everyone has answered
    }
    func revealBonus() {
        guard phase == .trivia, var b = bonus else { return }
        phase = .bonus; seq += 1
        for p in players {
            let bet = b.bets[p.id] ?? 0, pick = b.picks[p.id], ok = pick == b.t.a
            let pts = ok ? bet : -bet // whatever you wager, you lose if you're wrong or don't answer (kids too)
            p.score += pts; b.res[p.id] = BonusResult(bet: bet, pick: pick, ok: ok, pts: pts)
        }
        bonus = b
        sounds.play(b.res.values.contains(where: \.ok) ? .fanfare : .miss)
        broadcast()
    }

    // ---------- victory songs: each player's walk-off track ----------
    /// A victory song ready to play: found with lyrics timing (shared with rounds), or a victory-only find
    func winEntry(_ s: Song) -> (id: String, art: String, hook: Double)? {
        if let f = cache.found[s.id], f.dur > 0 { return (f.videoId, f.art, f.hits.first?.at ?? f.at) }
        if let w = cache.wins[s.id] { return (w.videoId, w.art, w.at) }
        return nil
    }
    /// Look up a victory song: a recording that matches a synced-lyrics version if there is one, else any recording.
    func findWin(_ s: Song) async -> Bool {
        if demo { cache.wins[s.id] = WinFound(videoId: "demo-" + s.id, art: "", at: 40); return true }
        let opts = (try? await lyrics.options(s)) ?? []
        let vkey = s.title + "|" + s.artist
        var vid: CatalogHit? = nil
        if let k = cache.vids[vkey], fits(opts, cache.durs[k]) != nil { vid = CatalogHit(id: k, dur: cache.durs[k]!, art: "") }
        else if !opts.isEmpty { vid = try? await finder.find(s, durations: opts.map(\.duration)) }
        let ly = vid.flatMap { fits(opts, $0.dur) }
        if vid == nil { vid = try? await finder.find(s, durations: []) } // no length to match: the best match by name and artist
        guard let v = vid else { return false }
        if let l = ly, let h0 = l.hits.first {
            cache.found[s.id] = Found(a: s.a, videoId: v.id, art: v.art, lines: l.lines, i: h0.i, at: h0.at, hits: l.hits, dur: l.duration > 0 ? l.duration : 1)
            cache.vids[vkey] = v.id; cache.durs[v.id] = v.dur
        } else { cache.wins[s.id] = WinFound(videoId: v.id, art: v.art, at: opts.first?.hits.first?.at ?? 57) }
        store.put("cache", cache)
        return true
    }
    func ensureThemes() async {
        var seen = Set<String>()
        for p in players { if let s = winSong(p, kids: kids), !seen.contains(s.id) { seen.insert(s.id); if winEntry(s) == nil { _ = await findWin(s) } } }
    }
    /// Always the winner's own songs: their pick; if it isn't found yet, it's looked up now, then their other victory songs.
    func playVictory(_ p: Player) {
        let kidsGame = kids
        Task { @MainActor [weak self] in
            guard let self else { return }
            let still = { self.phase == .end }
            let pick = self.winSong(p, kids: kidsGame), rest = self.winList(p).filter { $0.id != pick?.id && !(kidsGame && self.content.grownUp.contains($0.id)) }
            var s: Song? = nil
            if let pk = pick { if self.winEntry(pk) != nil { s = pk } else if await self.findWin(pk) { s = pk } }
            if s == nil { s = rest.first { self.winEntry($0) != nil } }
            for alt in rest where s == nil && still() { if await self.findWin(alt) { s = alt } }
            guard let song = s, still(), let e = self.winEntry(song) else { return }
            self.victoryId = song.id
            if await self.music.cue(id: e.id, start: max(0, e.hook - 12)), still() { // starts just before the big hook
                // the song (and "Ana's victory song") waits for the winner to go up; if the podium's already built, now
                if self.podiumStep == 3 { self.startVictory(p.name, song) } else { self.pendingWin = (p.name, song) }
            }
        }
    }
    func startVictory(_ name: String, _ song: Song) {
        guard phase == .end else { return }
        music.play()
        nowPlaying = ("\(name)'s victory song", song.title, song.artistName)
    }
}
