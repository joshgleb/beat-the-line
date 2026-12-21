// The TV device: runs the game, plays the music, shows everything on the big screen.
window.TV = (() => {
  const { $, store, esc, shuffle, sleep, show, norm, judge, fetchLyrics, findVideo, tone, keepAwake } = BTL;
  const CACHE_KEY = "btl-cache-v1", NUDGE_KEY = "btl-nudge-v1", KEY_KEY = "btl-ytkey", PREF_KEY = "btl-prefs", TVNAME_KEY = "btl-tvname";
  const MIN_COUNTDOWN = 10;

  const prefs = store.get(PREF_KEY, { rounds: 10, lead: 30 });
  const players = new Map(); // id -> {id, name, score, conn, online}
  let game = null, code = "", hosting = false;
  let yt = null, ytReady = false, loop = 0, fader = 0, answerTimer = 0, loadAbort = null;

  // ---------- lobby ----------
  function open() {
    show("lobby");
    keepAwake();
    $("roundCount").value = String(prefs.rounds);
    $("lead").value = String(prefs.lead);
    keyStatus();
    loadYouTube();
    if (hosting) return;
    hosting = true;
    store.set("btl-role", "tv");
    // If no code shows up within 10 seconds, say so and offer a retry.
    const watchdog = setTimeout(() => {
      if (code) return;
      $("netStatus").innerHTML = `Still connecting… <button class="btn tiny" id="netRetry">Try again</button><br><span class="small">If this keeps happening, turn off any VPN, ad blocker or iCloud Private Relay and try again.</span>`;
      $("netRetry").onclick = () => location.reload();
    }, 10000);
    if (typeof Peer === "undefined" && !Net.local) { $("netStatus").textContent = "The connection part of the app didn't load. Close the app fully and reopen it."; return; }
    try { Net.host({
      onReady(c) {
        code = c;
        store.set("btl-hostcode", c);
        $("code").textContent = c;
        $("netStatus").textContent = "Ready for players";
        const url = location.origin + location.pathname + "?join=" + c + (Net.local ? "&local=1" : "");
        try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch {}
      },
      onJoin(conn) {
        let me = null;
        conn.onData(m => {
          if (m.t === "hello") {
            const name = String(m.name || "Player").slice(0, 16).trim() || "Player";
            me = players.get(m.cid) || [...players.values()].find(p => p.id !== "tv" && p.name.toLowerCase() === name.toLowerCase() && !p.online);
            if (me) { me.conn = conn; me.online = true; me.name = name; me.avatar = AV.valid(m.avatar); }
            else { me = { id: String(m.cid || Math.random()), name: uniqueName(name), avatar: AV.valid(m.avatar), score: 0, conn, online: true }; players.set(me.id, me); }
            renderPlayers(); broadcast();
          } else if (me) onPlayerMsg(me, m);
        });
        conn.onClose(() => { if (me) { me.online = false; renderPlayers(); } });
      },
      onError(type) { clearTimeout(watchdog); $("netStatus").textContent = "Connection trouble (" + type + "). Check the internet, then close and reopen the app."; },
    }, store.get("btl-hostcode", "")); } catch (err) { clearTimeout(watchdog); $("netStatus").textContent = "Couldn't start the game connection: " + err.message; }
  }
  function uniqueName(n) { let name = n, k = 2; while ([...players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) name = n + " " + k++; return name; }

  function renderPlayers() {
    const list = [...players.values()];
    $("lobbyPlayers").innerHTML = list.map(p => `<li data-pid="${esc(p.id)}" class="${p.online || p.id === "tv" ? "" : "off"}">${AV.full(p.avatar)}<span>${esc(p.name)}${p.id === "tv" ? " (here)" : ""}</span><button data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button></li>`).join("");
    $("noPlayers").hidden = list.length > 0;
    renderMini();
  }
  $("lobbyPlayers").addEventListener("click", e => {
    const id = e.target.dataset.id; if (!id) return;
    const p = players.get(id); p?.conn?.send({ t: "kicked" }); players.delete(id); renderPlayers();
  });
  $("tvName").value = store.get(TVNAME_KEY, "");
  let tvAvatar = AV.isValid(store.get("btl-tvavatar", "")) || AV.random();
  AV.picker($("tvAv"), tvAvatar, id => { tvAvatar = id; store.set("btl-tvavatar", id); const p = players.get("tv"); if (p) { p.avatar = id; renderPlayers(); broadcast(); } });
  $("tvPlayForm").addEventListener("submit", e => {
    e.preventDefault();
    const n = $("tvName").value.trim(); if (!n) return;
    store.set(TVNAME_KEY, n);
    const p = players.get("tv");
    if (p) p.name = n; else players.set("tv", { id: "tv", name: uniqueName(n), avatar: tvAvatar, score: 0, conn: null, online: true });
    renderPlayers(); broadcast();
  });

  const savePrefs = () => { prefs.rounds = +$("roundCount").value; prefs.lead = +$("lead").value; store.set(PREF_KEY, prefs); };
  $("roundCount").addEventListener("change", savePrefs);
  $("lead").addEventListener("change", savePrefs);
  function keyStatus() { $("keyStatus").textContent = store.get(KEY_KEY, "") ? "Key saved on this device." : "No key saved yet."; }
  $("saveKey").addEventListener("click", () => { const k = $("ytKey").value.trim(); if (k) { store.set(KEY_KEY, k); $("ytKey").value = ""; } keyStatus(); });

  // ---------- preparing a game ----------
  async function prepare() {
    savePrefs();
    const key = store.get(KEY_KEY, "");
    // Demo: the person holding the device always plays, even if they forgot to tap Join.
    if (window.BTL_DEMO && !players.has("tv")) { if (!$("tvName").value.trim()) $("tvName").value = "You"; $("tvPlayForm").requestSubmit(); }
    if (!players.size) { $("setupMsg").textContent = "Get at least one player in first."; return; }
    if (!key && !window.BTL_DEMO) { $("setupMsg").textContent = "Add your YouTube key first."; return; }
    $("setupMsg").textContent = "";
    keepAwake();
    show("loading");
    const want = prefs.rounds, cache = store.get(CACHE_KEY, {}), rounds = [];
    loadAbort = new AbortController();
    let problem = "";
    for (const song of shuffle(window.SONGS)) {
      if (rounds.length >= want) break;
      $("loadText").textContent = `Finding “${song.title}” · ${rounds.length} of ${want} ready`;
      $("loadBar").style.width = (rounds.length / want * 100) + "%";
      try {
        let c = cache[song.id];
        if (window.BTL_DEMO) c = demoRound(song);
        else if (!c || c.a !== song.a) {
          const ly = await fetchLyrics(song, loadAbort.signal);
          if (!ly) { cache[song.id] = { a: song.a, fail: true }; continue; }
          const vid = await findVideo(song, ly.duration, key, loadAbort.signal);
          if (!vid) continue;
          c = cache[song.id] = { a: song.a, videoId: vid.id, lines: ly.lines, i: ly.i, at: ly.at };
          store.set(CACHE_KEY, cache);
        }
        if (c.fail || c.at < MIN_COUNTDOWN) continue;
        rounds.push({ song, ...c });
      } catch (err) {
        if (err.name === "AbortError") return;
        if (err.yt === "quotaExceeded") { problem = "YouTube's daily search limit is used up. Songs already found still work; new ones can be found tomorrow."; break; }
        if (err.yt === "keyInvalid" || err.yt === "forbidden" || /API key/i.test(err.message)) { problem = "YouTube didn't accept the key. Check it was copied fully and YouTube Data API v3 is enabled."; break; }
        console.warn(song.title, err);
        await sleep(200);
      }
    }
    store.set(CACHE_KEY, cache);
    if (!rounds.length) { show("lobby"); $("setupMsg").textContent = problem || "Couldn't load any songs. Check the internet connection and try again."; return; }
    players.forEach(p => p.score = 0);
    game = { rounds, idx: 0, note: problem || (rounds.length < want ? `Found ${rounds.length} songs this time.` : "") };
    show("round");
    setupRound();
  }
  function demoRound(song) {
    const at = 18 + Math.round(Math.random() * 10);
    return { a: song.a, videoId: "demo", lines: [{ t: 0, text: "♪ ♪ ♪" }, { t: at, text: song.a }, { t: at + 3, text: "♪ ♪ ♪" }], i: 1, at };
  }
  $("startGame").addEventListener("click", prepare);
  $("cancelLoad").addEventListener("click", () => { loadAbort?.abort(); show("lobby"); });

  // ---------- YouTube player ----------
  function loadYouTube() {
    if (yt || window.BTL_DEMO) return;
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player("yt", {
        width: "100%", height: "100%",
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, iv_load_policy: 3, fs: 0, origin: location.origin },
        events: { onReady: () => { ytReady = true; }, onStateChange: e => { if (e.data === 1) { $("tapHint").hidden = true; $("playerWrap").classList.remove("big"); } }, onError },
      });
    };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
    yt = "loading";
  }
  function setPlayer(p) { yt = p; ytReady = true; } // used by preview mode
  const Y = () => (ytReady && typeof yt === "object" ? yt : null);
  function onError() {
    const r = game?.rounds[game.idx];
    if (r) { const cache = store.get(CACHE_KEY, {}); delete cache[r.song.id]; store.set(CACHE_KEY, cache); }
    stopAll();
    $("songInfo").textContent = "That video wouldn't play. Skipping…";
    setTimeout(nextRound, 1500);
  }
  function checkPlaying() {
    setTimeout(() => { const y = Y(); if (y && game?.phase === "live" && y.getPlayerState() !== 1) { $("tapHint").hidden = false; $("playerWrap").classList.add("big"); } }, 2500);
  }

  // ---------- a round ----------
  const nudge = r => store.get(NUDGE_KEY, {})[r.song.id] || 0;
  const deadline = r => r.at + nudge(r);
  const cur = () => game.rounds[game.idx];

  function panel(name) { for (const id of ["ready", "live", "reveal"]) $(id).hidden = id !== name; }

  function setupRound() {
    stopAll();
    const r = cur();
    Object.assign(game, { phase: "ready", locked: new Set(), attempts: [], winner: null });
    $("roundNo").textContent = `Round ${game.idx + 1} of ${game.rounds.length}`;
    $("songInfo").textContent = game.note || ""; game.note = "";
    $("readySong").textContent = `${r.song.title} · ${r.song.artist}`;
    panel("ready");
    r.start = prefs.lead ? Math.max(0, deadline(r) - prefs.lead) : 0;
    Y()?.cueVideoById({ videoId: r.videoId, startSeconds: r.start });
    renderMini(); updateTvAnswer(); broadcast();
    $("playBtn").focus();
  }

  function startRound() {
    if (game?.phase !== "ready") return;
    const y = Y(), r = cur();
    if (!y) { $("songInfo").textContent = "Music player still loading…"; return; }
    game.phase = "live";
    panel("live");
    $("songInfo").textContent = `${r.song.title} · ${r.song.artist}`;
    $("question").textContent = r.song.q;
    renderAttempts();
    y.setVolume(100); y.unMute?.(); y.seekTo(r.start, true); y.playVideo();
    checkPlaying();
    updateTvAnswer(); broadcast();
    tick();
  }

  function lyricHtml(text, isAnswerLine, r, masked) {
    if (!isAnswerLine) return esc(text);
    const parts = text.split(/(\s+)/), tgt = norm(r.song.a).trim().split(" "), nw = parts.map(w => norm(w).trim());
    for (let s = 0; s < nw.length; s++) {
      let k = s, j = 0; const idx = [];
      while (k < nw.length && j < tgt.length) { if (nw[k] === "") { k++; continue; } if (nw[k] !== tgt[j]) break; idx.push(k); k++; j++; }
      if (j === tgt.length) {
        const a = idx[0], b = idx[idx.length - 1];
        const mid = parts.slice(a, b + 1).join("");
        return esc(parts.slice(0, a).join("")) + (masked ? `<span class="mask">${esc(mid)}</span>` : `<mark>${esc(mid)}</mark>`) + esc(parts.slice(b + 1).join(""));
      }
    }
    return masked ? `<span class="mask">${esc(text)}</span>` : esc(text);
  }

  let lastSent = -1;
  function tick() {
    if (game?.phase !== "live") return;
    const r = cur(), y = Y();
    const t = y?.getCurrentTime?.() || r.start, dl = deadline(r), left = dl - t;
    $("timeBar").style.width = Math.max(0, Math.min(100, left / Math.max(dl - r.start, 1) * 100)) + "%";
    $("timeLeft").textContent = Math.max(0, Math.ceil(left));
    document.querySelector(".timer").classList.toggle("hurry", left <= 5);
    let c = -1;
    for (let i = 0; i < r.lines.length && r.lines[i].t <= t; i++) c = i;
    const line = i => i < 0 ? "" : lyricHtml(r.lines[i].text, i === r.i, r, true);
    $("lyricPrev").innerHTML = line(c - 1);
    $("lyricNow").innerHTML = line(c);
    const secs = Math.max(0, Math.ceil(left));
    if (secs !== lastSent) { lastSent = secs; broadcast({ left: secs }); }
    if (left <= 0) return reveal(null);
    loop = requestAnimationFrame(tick);
  }

  // ---------- answers (the song keeps playing) ----------
  function onPlayerMsg(p, m) { if (m.t === "answer") answer(p, m.text); else if (m.t === "emote") emote(p); }
  function answer(p, text) {
    text = String(text || "").trim().slice(0, 60);
    if (game?.phase !== "live" || game.locked.has(p.id) || !text) return;
    const r = cur(), ok = judge(text, r.song);
    game.attempts.push({ id: p.id, name: p.name, text, ok });
    p.score += ok ? 1 : -1;
    if (!ok) game.locked.add(p.id);
    renderAttempts(); renderMini();
    if (ok) {
      game.winner = p.id;
      tone(660, .12, "sine", .25); setTimeout(() => tone(990, .25, "sine", .25), 120);
      return reveal(p, true);
    }
    tone(150, .4, "sawtooth", .15);
    updateTvAnswer();
    const stillIn = [...players.values()].filter(q => !game.locked.has(q.id) && (q.online || q.id === "tv"));
    broadcast({ news: `${p.name} guessed wrong` });
    if (!stillIn.length) reveal(null, true);
  }

  $("tvAnswer").addEventListener("submit", e => {
    e.preventDefault();
    const p = players.get("tv"); if (!p) return;
    answer(p, $("tvAnswerText").value); $("tvAnswerText").value = "";
  });
  function updateTvAnswer() {
    const p = players.get("tv"), live = game?.phase === "live";
    $("tvAnswer").hidden = !(p && live && !game.locked.has("tv"));
    $("tvOut").hidden = !(p && live && game.locked.has("tv"));
  }

  // ---------- reveal ----------
  function reveal(winner, playLine) {
    const r = cur(), y = Y();
    cancelAnimationFrame(loop); clearInterval(answerTimer);
    game.phase = "reveal";
    if (!winner && !playLine) tone(196, 0.45);
    panel("reveal"); updateTvAnswer();
    $("revealWho").textContent = winner ? `${winner.name} got it!` : "Nobody got it";
    $("revealAv").innerHTML = winner ? AV.full(winner.avatar, "win") : "";
    $("answerBig").textContent = r.song.a;
    const full = r.lines[r.i].text;
    $("answerLine").innerHTML = norm(full) === norm(r.song.a) ? "" : "“" + lyricHtml(full, true, r, false) + "”";
    document.querySelector(".fix").open = false;
    renderAttempts();
    showNudge(r);
    if (playLine) { y?.setVolume(100); y?.seekTo(Math.max(0, r.lines[r.i].t + nudge(r) - 1.5), true); y?.playVideo(); }
    playOutLine(r);
    broadcast();
    $("nextBtn").focus();
  }
  function playOutLine(r) {
    cancelAnimationFrame(loop);
    const end = (r.lines[r.i + 1]?.t ?? deadline(r) + 4) + nudge(r) + 0.6;
    const step = () => {
      if (game?.phase !== "reveal") return;
      if ((Y()?.getCurrentTime?.() || 0) >= end) return fadeOut();
      loop = requestAnimationFrame(step);
    };
    loop = requestAnimationFrame(step);
  }
  function fadeOut() {
    let v = 100; clearInterval(fader);
    fader = setInterval(() => { const y = Y(); v -= 10; if (v <= 0) { clearInterval(fader); y?.pauseVideo(); y?.setVolume(100); } else y?.setVolume(v); }, 80);
  }
  $("replayBtn").addEventListener("click", () => {
    const r = cur(), y = Y(); if (!y) return;
    clearInterval(fader); y.setVolume(100);
    y.seekTo(Math.max(0, r.lines[Math.max(0, r.i - 1)].t + nudge(r) - 0.3), true); y.playVideo();
    playOutLine(r);
  });

  // attempts list; on the reveal screen each one can be overturned
  function renderAttempts() {
    const html = (fix) => game.attempts.map((a, i) => `<li class="${a.ok ? "ok" : "no"}"><span>${a.ok ? "✓" : "✗"} ${AV.svg(players.get(a.id)?.avatar, "av xs")} ${esc(a.name)}: ${a.text ? "“" + esc(a.text) + "”" : "no answer"}</span>${fix ? `<button class="btn tiny ghost" data-fix="${i}">${a.ok ? "Actually wrong" : "Actually right"}</button>` : ""}</li>`).join("");
    $("attempts").innerHTML = html(false);
    $("revealAttempts").innerHTML = html(true);
  }
  $("revealAttempts").addEventListener("click", e => {
    const i = e.target.dataset.fix; if (i == null) return;
    const a = game.attempts[+i], p = players.get(a.id);
    a.ok = !a.ok;
    if (p) p.score += a.ok ? 2 : -2; // swap a −1 for a +1, or back
    if (a.ok && !game.winner) { game.winner = a.id; $("revealWho").textContent = `${a.name} got it!`; $("revealAv").innerHTML = AV.full(p?.avatar, "win"); renderMini(); }
    renderAttempts(); renderMini(); broadcast();
  });

  function showNudge(r) { const n = nudge(r); $("nudgeVal").textContent = n ? `adjusted ${n > 0 ? "+" : ""}${n.toFixed(1)}s` : ""; }
  document.querySelectorAll("[data-nudge]").forEach(b => b.addEventListener("click", () => {
    const r = cur(), all = store.get(NUDGE_KEY, {});
    all[r.song.id] = Math.round(((all[r.song.id] || 0) + +b.dataset.nudge) * 10) / 10; // − = buzzer earlier
    store.set(NUDGE_KEY, all); showNudge(r);
  }));

  // ---------- scores / flow ----------
  const ranked = () => [...players.values()].sort((a, b) => b.score - a.score);
  function renderMini() {
    $("miniScores").innerHTML = ranked().map(p => {
      const out = game?.phase === "live" && game.locked?.has(p.id);
      return `<li data-pid="${esc(p.id)}" class="${p.online || p.id === "tv" ? "" : "off"}">${AV.full(p.avatar, out ? "out" : "")}<span>${esc(p.name)} <b>${p.score}</b></span></li>`;
    }).join("");
  }
  // a player's character does its signature move (tapped on their phone)
  const lastEmote = {};
  function emote(p) {
    if (Date.now() - (lastEmote[p.id] || 0) < 1200) return;
    lastEmote[p.id] = Date.now();
    document.querySelectorAll(`[data-pid="${CSS.escape(p.id)}"] .avf:not(.out)`).forEach(el => AV.play(el));
  }
  $("miniScores").addEventListener("click", e => { const li = e.target.closest("[data-pid=tv]"); if (li) emote(players.get("tv")); });
  function nextRound() {
    stopAll(); Y()?.pauseVideo?.();
    if (!game) return;
    if (++game.idx >= game.rounds.length) return endGame();
    setupRound();
  }
  function endGame() {
    stopAll(); Y()?.pauseVideo?.();
    const top = ranked()[0];
    $("podium").innerHTML = top ? AV.full(top.avatar, "win") + `<p>${esc(top.name)} wins!</p>` : "";
    $("finalScores").innerHTML = ranked().map(p => `<li><span class="who">${AV.svg(p.avatar, "av md")}${esc(p.name)}</span><span>${p.score}</span></li>`).join("");
    game.phase = "end"; updateTvAnswer(); broadcast();
    show("end");
  }
  function stopAll() { cancelAnimationFrame(loop); clearInterval(fader); clearInterval(answerTimer); Y()?.setVolume?.(100); }

  $("playBtn").addEventListener("click", startRound);
  $("nextBtn").addEventListener("click", nextRound);
  $("skipBtn").addEventListener("click", () => game && nextRound());
  $("quitBtn").addEventListener("click", () => game && endGame());
  $("againBtn").addEventListener("click", prepare);
  $("lobbyBtn").addEventListener("click", () => { game = null; show("lobby"); broadcast(); });
  document.addEventListener("keydown", e => {
    if (e.target.matches("input,select,textarea") || !game) return;
    if (e.code === "Space" && game.phase === "ready") { e.preventDefault(); startRound(); }
  });

  // ---------- telling the phones what's happening ----------
  function broadcast(extra = {}) {
    const r = game && game.rounds[game.idx];
    const board = ranked().map(p => ({ name: p.name, score: p.score, avatar: p.avatar }));
    for (const p of players.values()) {
      if (!p.conn) continue;
      const s = {
        t: "state", phase: game ? game.phase : "lobby", you: { name: p.name, score: p.score, avatar: p.avatar },
        round: game ? game.idx + 1 : 0, total: game ? game.rounds.length : 0, board, ...extra,
      };
      if (r && game.phase !== "ready" && game.phase !== "end") s.question = r.song.q;
      if (r) s.song = `${r.song.title} · ${r.song.artist}`;
      if (game?.phase === "live") s.locked = game.locked.has(p.id);
      if (game?.phase === "reveal") { s.answer = r.song.a; s.winner = players.get(game.winner)?.name || ""; const mine = game.attempts.filter(a => a.id === p.id).pop(); s.myResult = mine ? mine.ok : null; }
      p.conn.send(s);
    }
  }

  return { open, setPlayer };
})();
