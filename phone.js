// A player's phone: join with the code, then say or type answers while the song plays.
window.Phone = (() => {
  const { $, store, esc, show, tone, keepAwake } = BTL;
  const NAME_KEY = "btl-name", CID_KEY = "btl-cid";
  let cid = store.get(CID_KEY, "");
  if (!cid) { cid = Math.random().toString(36).slice(2, 12); store.set(CID_KEY, cid); }
  let avatar = "", conn = null, link = null, code = "", state = {}, retry = 0, joined = false, endedEarly = false;

  // c: code from a scanned QR; auto: reopening the app, rejoin last game by itself
  let auto = false, waitTimer = 0;
  function open(c, isAuto) {
    show("pjoin");
    store.set("btl-role", "player");
    auto = !!isAuto;
    $("joinCode").value = (c || store.get("btl-lastcode", "") || "").toUpperCase();
    $("joinName").value = store.get(NAME_KEY, "");
    $("joinMsg").textContent = "";
    // Reopening the app mid-game (or this tab reloading): rejoin quietly. Scanning the code: make your look again.
    const sameTab = c && sessionStorage.getItem("btl-joined") === c.toUpperCase();
    // Nothing is picked for you: joining a game starts at "Pick your character" (the owner's request), and the TV gets no
    // character or photo until you choose one. Only rejoining (the app reopened mid-game, the tab reloaded) keeps your look.
    const back = auto || sameTab;
    avatar = back ? ART.isValid(store.get("btl-avatar", "")) || "" : "";
    if (!back) photo = null;
    if ((auto || sameTab) && $("joinCode").value && $("joinName").value) connect();
    else ($("joinCode").value ? $("joinName") : $("joinCode")).focus();
  }
  $("joinForm").addEventListener("submit", e => { e.preventDefault(); auto = false; $("joinName").blur(); connect(); });
  function connect() {
    code = $("joinCode").value.trim().toUpperCase();
    const name = $("joinName").value.trim();
    if (code.length !== 4) { $("joinMsg").textContent = "The code is the 4 letters on the TV."; return; }
    if (!name) { $("joinMsg").textContent = "Add your name."; $("joinName").focus(); return; }
    store.set(NAME_KEY, name); store.set("btl-lastcode", code);
    $("joinMsg").textContent = "Joining…";
    tone(1, 0.01, "sine", 0.0001); // unlock sound on iPhone while we have a tap
    keepAwake();
    link?.close();
    link = Net.join(code, {
      onOpen(c) {
        conn = c; joined = true; clearTimeout(retry); clearTimeout(waitTimer); lostAt = 0;
        try { sessionStorage.setItem("btl-joined", code); } catch {}
        c.send({ t: "hello", name, cid, avatar, prop, badge, win, photo: photo || undefined, ready: lookDone() });
        c.onData(onState);
        c.onClose(lost);
        $("pConn").textContent = "";
        show("pgame");
      },
      onFail(why) {
        if (!joined) {
          if (why === "nogame" && auto) {
            // the TV may not be on yet: keep checking quietly
            $("joinMsg").textContent = `Waiting for game ${code} to start on the TV…`;
            clearTimeout(waitTimer); waitTimer = setTimeout(() => { if (auto && !joined) connect(); }, 4000);
          } else $("joinMsg").textContent = why === "nogame" ? "No game with that code. Check the TV." : "Couldn't connect. Check the internet and try again.";
        }
        else lost();
      },
    });
  }
  // The TV went away (its app closed, or the Wi-Fi dropped): keep trying by ourselves. The TV keeps its code, so when it's back
  // everyone is back in, with their look. After a while, say what to do.
  let lostAt = 0;
  function lost() {
    lostAt = lostAt || Date.now();
    $("pConn").textContent = Date.now() - lostAt > 20000 ? "Can't reach the TV. Open the game on the TV again and this phone rejoins by itself." : "Lost the TV. Reconnecting…";
    clearTimeout(retry);
    retry = setTimeout(() => { joined = true; connect(); }, 2500);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && joined && $("pConn").textContent) connect(); });

  // ---------- your look: a selfie (or a character) dressed for the category ----------
  let photo = LOOK.okPhoto(store.get("btl-photo", "")) ? store.get("btl-photo", "") : null;
  let prop = LOOK.slot(store.get("btl-prop", 0)), stream = null, lookMode = "", lookKey = "";
  let badge = null; store.set("btl-badge", null); // badges (icons instead of a character) are gone: a character or a photo
  let win = LOOK.okWin(store.get("btl-win", null)), songsBack = "edit", songsNext = "edit"; // victory song: one of five for the look
  const lookDone = () => sessionStorage.getItem("btl-look") === code; // made their look for this game (this tab)
  // A look of their own: a selfie or a character picked from this roster (btl-char). New players, and anyone
  // whose character was from before, start by picking: step 1 the character, step 2 its victory song.
  const hasLook = () => !!photo || (store.get("btl-char", false) && !!ART.isValid(avatar));
  const toSongs = (back, next) => { songsBack = back; songsNext = next; setMode("songs"); };
  let firstRun = false; // going through the two steps for the first time (shows "Step 1 of 2")
  function lookPanel(s) {
    const show = s.phase === "lobby" || s.phase === "end";
    $("pLook").hidden = !show;
    if (!show) { stopCam(); return; }
    if (!lookMode) { lookMode = lookDone() ? "ready" : "chars"; firstRun = lookMode === "chars"; } // everyone picks when they join
    const key = [lookMode, s.theme, ART.kids(), prop, photo ? photo.length : 0, avatar, badge, s.you.name, win].join();
    if (key === lookKey) return; lookKey = key;
    const me = { name: s.you.name, avatar, prop, photo, badge, win };
    const first = !hasLook(), p = $("pLook"); p.dataset.mode = lookMode; p.dataset.first = first ? "1" : ""; p.dataset.kind = photo ? "photo" : badge !== null ? "badge" : "char"; // characters are painted as they are: no props
    const step = firstRun ? { chars: 1, songs: 2 }[lookMode] : 0;
    $("lookTitle").innerHTML = (step ? `<small class="look-step">Step ${step} of 2</small>` : "") + { edit: "Your look", cam: "Put your face in the oval", chars: "Pick your character", songs: "Pick your victory song", ready: "Your look" }[lookMode];
    $("lookWin").innerHTML = LOOK.winLabel(me);
    if (lookMode === "songs") $("pWins").innerHTML = LOOK.winRow(me);
    $("lookPreview").innerHTML = lookMode === "cam" ? "" : LOOK.card(me, s.theme, "phone-card", false);
    $("lookCamProp").innerHTML = LOOK.propSvg(s.theme, prop);
    $("lookProps").innerHTML = LOOK.propRow(s.theme, prop);
    $("lookPhoto").textContent = photo ? "Retake photo" : "Take my photo";
    if (lookMode === "chars") ART.picker($("pPick"), photo || badge !== null ? "" : avatar, id => {
      avatar = id; photo = null; badge = null; store.set("btl-avatar", id); store.set("btl-char", true); store.set("btl-photo", ""); store.set("btl-badge", null);
      conn?.send({ t: "avatar", avatar: id }); conn?.send({ t: "look", photo: null, prop, badge: null });
      setTimeout(() => toSongs("chars", "edit"), 220); // a moment to see it picked, then its five songs
    });
  }
  const setMode = m => {
    lookMode = m; lookKey = ""; if (m === "edit" || m === "ready") firstRun = false; if (m !== "cam") stopCam(); lookPanel(state);
    if (state.phase === "lobby") $("pStatus").textContent = endedEarly ? "The host ended that game. You're still in for the next one." : m === "ready" ? "You're in! Waiting for the game to start." : "";
  };
  function sendLook() { conn?.send({ t: "look", photo: photo || null, prop, badge, win }); }
  $("lookWin").addEventListener("click", () => { const m = lookMode === "ready" ? "ready" : "edit"; toSongs(m, m); });
  $("pWins").addEventListener("click", e => {
    const b = e.target.closest("[data-win]"); if (!b) return;
    win = LOOK.okWin(b.dataset.win); store.set("btl-win", win); navigator.vibrate?.(15);
    sendLook(); setMode(songsNext);
  });
  $("lookProps").addEventListener("click", e => {
    const b = e.target.closest("[data-prop]"); if (!b) return;
    prop = +b.dataset.prop; store.set("btl-prop", prop); navigator.vibrate?.(15);
    if (lookMode !== "cam") sendLook();
    lookKey = ""; lookPanel(state);
  });
  $("lookPhoto").addEventListener("click", startCam);
  $("lookChar").addEventListener("click", () => setMode("chars"));
  $("lookCancel").addEventListener("click", () => setMode(lookMode === "songs" ? songsBack : hasLook() ? "edit" : "chars"));
  $("lookDone").addEventListener("click", () => { try { sessionStorage.setItem("btl-look", code); } catch {} sendLook(); conn?.send({ t: "look", ready: true }); setMode("ready"); });
  $("lookChange").addEventListener("click", () => { try { sessionStorage.removeItem("btl-look"); } catch {} conn?.send({ t: "look", ready: false }); setMode("edit"); });
  async function startCam() {
    try {
      stream = await LOOK.startCam($("lookVideo")); setMode("cam");
    } catch { $("lookMsg").textContent = "The camera didn't open. Allow camera access for this site, or pick a character instead."; setMode(hasLook() ? "edit" : "chars"); }
  }
  function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
  $("lookSnap").addEventListener("click", () => {
    const shot = LOOK.snap($("lookVideo")); if (!shot) return;
    photo = shot; store.set("btl-photo", photo); badge = null; store.set("btl-badge", null); $("lookMsg").textContent = "";
    tone(1400, 0.05, "sine", 0.1); sendLook(); toSongs("edit", "edit"); // a selfie has its own five songs
  });

  // ---------- show what the TV says ----------
  const ord = n => n + (["th", "st", "nd", "rd"][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]);
  function onState(s) {
    if (s.t === "kicked") { joined = false; link?.close(); show("pjoin"); $("joinMsg").textContent = s.why === "cleared" ? "The host cleared the players for a new game. Join again to play." : "You were removed from the game."; return; }
    if (s.t !== "state") return;
    const prev = state;
    state = s;
    // the host left the game part-way (Exit on the TV): everyone is back in the lobby, still in for the next game
    if (s.phase === "lobby" && prev.phase && !["lobby", "end"].includes(prev.phase)) endedEarly = true;
    if (s.phase !== "lobby") endedEarly = false;
    if (s.theme) document.body.dataset.theme = s.theme;
    // a Kids game shows kid portraits (hosts before v52 only say so during a game: their kids' themes tell the lobby)
    ART.setKids(s.kids ?? ["kids", "kidspop", "cartoons"].includes(s.theme));
    // the same special looks as the TV: lightning round, final round, and the winner's phone
    document.body.classList.toggle("bonusing", ["bet", "trivia", "bonus"].includes(s.phase));
    document.body.classList.toggle("finale", !!s.double && ["ready", "live", "reveal"].includes(s.phase));
    document.body.classList.toggle("top-player", s.phase === "end" && s.rank === 1 && !s.suspense);
    // 5 seconds before the line: buzz (where the phone allows it), flash and beep so everyone looks up.
    if (s.phase === "live" && s.left > 0 && s.left <= 5 && !(prev.phase === "live" && prev.round === s.round && prev.left <= 5)) {
      navigator.vibrate?.([120, 80, 120]);
      tone(880, 0.08, "sine", 0.12); setTimeout(() => tone(1175, 0.1, "sine", 0.12), 140);
      const b = document.body; b.classList.remove("lookup"); void b.offsetWidth; b.classList.add("lookup");
    }
    if (s.phase !== "live") document.body.classList.remove("lookup");
    if (s.phase === "bet" && prev.phase !== "bet") { // lightning round: everyone look up
      navigator.vibrate?.([60, 40, 60]); [660, 990, 1320].forEach((f, i) => setTimeout(() => tone(f, 0.06, "square", 0.06), i * 70));
      const b = document.body; b.classList.remove("lookup"); void b.offsetWidth; b.classList.add("lookup");
    }
    $("pName").textContent = s.you.name;
    const me = { name: s.you.name, avatar: s.you.avatar, prop: s.you.prop, photo: s.you.photo ? photo : null, badge: LOOK.badgeSlot(s.you.badge) };
    $("pAv").innerHTML = LOOK.thumb(me, s.theme, "av");
    const res = s.phase === "reveal" && !s.suspense ? s.result : null; // suspense: the TV is still revealing it
    const figState = res ? (res.ok ? (s.fastest === s.you.name ? "win" : "move") : "out") : "";
    const figKey = [s.you.avatar, figState, s.theme, ART.kids(), s.you.prop, !!me.photo, me.badge].join();
    if ($("pFig").dataset.key !== figKey) { $("pFig").dataset.key = figKey; $("pFig").innerHTML = LOOK.card(me, s.theme, "phone-fig " + figState, false); }
    // the new total waits for the TV too, and after the final round for the podium (it would tell you who won)
    if (!s.suspense && !(s.double && s.phase === "reveal")) $("pScore").textContent = s.you.score;
    $("pRound").textContent = s.phase === "end" ? "Final results" : s.bonus ? "⚡ Lightning round" : s.round ? `Round ${s.round} of ${s.total}` + (s.double ? " · Double points!" : "") + (s.phase === "live" && s.left != null ? ` · ${s.left}s left` : "") : "";
    $("pQuestion").textContent = s.question || "";
    // the song that's playing and who sings it, as in the TV's corner (only while it plays, never before a round)
    const np = s.phase === "live" && s.np;
    $("pNow").hidden = !np;
    if (np) { $("pNowTitle").textContent = np.title || ""; $("pNowArtist").textContent = String(np.artist || "").replace(/^\*/, ""); }
    // lightning round: the TV's clock, on the phone too (gold, then hot for the last five seconds)
    const clock = $("pClock"), timed = (s.phase === "bet" || s.phase === "trivia") && s.left > 0 && s.of > 0;
    clock.hidden = !timed;
    if (timed) {
      clock.textContent = s.left; clock.classList.toggle("hurry", s.left <= 5);
      clock.style.setProperty("--p", (s.left / s.of * 100).toFixed(1));
      const done = s.phase === "bet" ? s.bonus?.bet != null : !!s.bonus?.picked;
      if (s.left === 5 && prev.left !== 5 && !done) navigator.vibrate?.([60, 40, 60]); // five seconds left and you haven't chosen
    }
    const form = $("pAnswer"), status = $("pStatus");
    status.className = "pstatus";
    const canAnswer = s.phase === "live" && !s.locked;
    if (!canAnswer) stopMic();
    if (s.phase === "live" && !(prev.phase === "live" && prev.round === s.round)) { $("pAnswerText").value = ""; sending = false; }
    if (s.locked) sending = false;
    const mc = canAnswer && !!s.choices;
    form.hidden = !canAnswer || sending || mc;
    const opts = mc && !sending ? s.choices : s.phase === "trivia" && !s.bonus?.picked ? s.bonus.choices : null;
    const pc = $("pChoices"), key = opts ? s.phase + s.round + opts.join("|") : "";
    pc.hidden = !key;
    if (pc.dataset.key !== key) {
      pc.dataset.key = key; choicesAt = Date.now();
      pc.innerHTML = key ? opts.map((c, i) => `<button type="button" class="ch ch${i}" data-choice="${esc(c)}"><i>${"ABCD"[i]}</i>${esc(c)}</button>`).join("") : "";
    }

    // the bet buttons go as soon as bets close (the TV says "Bets are in!"), so a late tap can't land on an answer
    const bets = s.phase === "bet" && s.bonus?.bet == null && !s.bonus?.closed ? s.bonus.options : null, pb = $("pBets");
    pb.hidden = !bets;
    if (bets && pb.dataset.key !== bets.join()) { pb.dataset.key = bets.join(); pb.innerHTML = bets.map((v, i) => `<button type="button" class="btn${i === bets.length - 1 ? " all-in" : " ghost"}" data-bet="${v}">${v ? v : "No bet"}${i === bets.length - 1 ? "<small>max</small>" : ""}</button>`).join(""); }
    if (!bets) pb.dataset.key = "";
    lookPanel(s);
    switch (s.phase) {
      case "lobby": status.textContent = endedEarly ? "The host ended that game. You're still in for the next one." : lookMode === "ready" ? "You're in! Waiting for the game to start." : ""; break; // only once they've made their look
      case "ready": status.textContent = s.double ? "Final round. Double points!" : "Get ready…"; break;
      case "live":
        if (s.locked) { status.innerHTML = "Locked in ✓<br><small>Waiting for the line…</small>"; status.classList.add("x"); if (!prev.locked) navigator.vibrate?.(40); }
        else if (sending) status.textContent = "Sending…";
        else status.textContent = s.choices ? "Tap your answer. Faster scores more!" : "Faster answers score more. You get one try.";
        break;
      case "reveal": {
        if (s.suspense) { status.innerHTML = `<b class="big">Time's up!</b><br>Eyes on the TV…`; status.classList.add("x"); break; } // the TV is revealing it
        const head = !res ? "No answer" : res.ok ? `Right! +${res.pts}` : res.pts ? `Wrong −${Math.abs(res.pts)}` : "Not this time!";
        const fire = res?.ok && s.you.streak >= 3 ? `<br><b class="flame">🔥 ${s.you.streak} in a row! You're on fire</b>` : "";
        // after the final round: no place or total (the podium on the TV shows who won)
        const where = s.double ? "Who won? Eyes on the TV…" : `You're ${ord(s.rank)} with ${s.you.score}`;
        status.innerHTML = `<b class="big">${head}</b><br>Answer: <b>${esc(s.answer)}</b><br>${where}${fire}`;
        status.classList.add(res?.ok ? "ok" : res ? "no" : "x");
        if (prev.phase !== "reveal" || prev.suspense) navigator.vibrate?.(res?.ok ? 60 : [80, 60, 80]);
        break;
      }
      case "bet":
        if (s.bonus.closed) { // a moment between the bets and the question
          status.innerHTML = `<b class="big">Bets are in!</b><br>Here comes the question…` + (s.bonus.bet != null ? `<br><small>Your bet: ${s.bonus.bet}</small>` : `<br><small>No bet this time</small>`);
          status.classList.add("x");
          break;
        }
        status.innerHTML = s.bonus.bet == null
          ? `A question about <b>${esc(s.bonus.song)}</b><br><small>Right wins your bet. Wrong, or no answer, loses it.</small>`
          : `Bet locked in: <b>${s.bonus.bet}</b> ✓<br><small>The question comes when the clock runs out</small>`;
        if (s.bonus.bet != null) status.classList.add("x");
        break;
      case "trivia":
        if (s.bonus.picked) { status.innerHTML = `Locked in ✓<br><small>The answer shows when time's up</small>`; status.classList.add("x"); }
        else status.innerHTML = `Tap your answer. Your bet: <b>${s.bonus.bet ?? 0}</b>`;
        break;
      case "bonus": {
        const r = s.bonus.res;
        const head = !r?.pick ? "No answer" : r.ok ? (r.pts ? `Right! +${r.pts}` : "Right! (you bet 0)") : r.pts ? `Wrong −${Math.abs(r.pts)}` : "Not this time!";
        status.innerHTML = `<b class="big">${head}</b><br>Answer: <b>${esc(s.bonus.answer)}</b><br>You're ${ord(s.rank)} with ${s.you.score}`;
        status.classList.add(r?.ok ? "ok" : r?.pick ? "no" : "x");
        if (prev.phase !== "bonus") navigator.vibrate?.(r?.ok ? 60 : [80, 60, 80]);
        break;
      }
      case "end":
        if (s.suspense) { status.innerHTML = `<b class="big">And the winner is…</b><br>Eyes on the TV!`; status.classList.add("x"); break; }
        status.innerHTML = `Game over. You came <b>${ord(s.rank)}</b><br>` + s.board.map(b => `${boardPic(b)} ${esc(b.name)} ${b.score}`).join(" · ");
        break;
    }
  }


  // a small picture in the final scores: the character, the badge, or (selfies stay on the TV) the initial on a record
  const boardPic = b => b.photo || LOOK.badgeSlot(b.badge) !== null || !ART.isValid(b.avatar) ? `<span class="board-pic">${LOOK.badge(b, b.photo || !ART.isValid(b.avatar) ? 0 : b.badge)}</span>` : ART.img(b.avatar, "av xs");

  // ---------- answering ----------
  $("pChoices").addEventListener("click", e => {
    const b = e.target.closest("[data-choice]");
    // the lightning question's answers ignore taps for a moment after they appear: a tap meant for a bet lands here
    if (b && state.phase === "trivia" && Date.now() - choicesAt < 700) return;
    if (b && state.phase === "trivia" && !state.bonus?.picked) { conn?.send({ t: "pick", text: b.dataset.choice }); state.bonus.picked = b.dataset.choice; navigator.vibrate?.(20); return onState(state); }
    if (!b || state.phase !== "live" || state.locked || sending) return;
    navigator.vibrate?.(20);
    submit(b.dataset.choice); onState(state);
  });
  $("pBets").addEventListener("click", e => {
    const b = e.target.closest("[data-bet]");
    if (!b || state.phase !== "bet" || state.bonus?.bet != null) return;
    conn?.send({ t: "bet", amount: +b.dataset.bet }); state.bonus.bet = +b.dataset.bet; navigator.vibrate?.(20); onState(state);
  });
  let sending = false, choicesAt = 0;
  $("pAnswer").addEventListener("submit", e => { e.preventDefault(); submit($("pAnswerText").value); });
  function submit(text) {
    text = String(text).trim();
    if (state.phase !== "live" || state.locked || !text || sending) return;
    stopMic();
    sending = true;
    conn?.send({ t: "answer", text });
    $("pAnswer").hidden = true;
    $("pStatus").textContent = "Checking…";
    $("pAnswerText").blur();
  }

  // say it: the phone turns speech into text (iPhone Safari and Chrome support this)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  if (!SR) { $("micBtn").hidden = true; $("pAnswerText").placeholder = "Type it (or use the keyboard's mic)"; }
  $("micBtn").addEventListener("click", () => {
    if (rec) return stopMic();
    try {
      rec = new SR(); rec.lang = "en-US"; rec.interimResults = true; rec.maxAlternatives = 1;
      let finalText = "";
      rec.onresult = e => {
        let txt = ""; for (const r of e.results) txt += r[0].transcript;
        $("pAnswerText").value = txt;
        if (e.results[e.results.length - 1].isFinal) finalText = txt;
      };
      rec.onend = () => { const t = finalText || $("pAnswerText").value; rec = null; $("micBtn").textContent = "Tap and say it"; $("micBtn").classList.remove("on"); if (t.trim()) submit(t); };
      rec.onerror = () => { rec = null; $("micBtn").textContent = "Mic didn't work. Type it"; $("micBtn").classList.remove("on"); };
      rec.start();
      $("micBtn").textContent = "Listening… tap when done"; $("micBtn").classList.add("on");
    } catch { $("micBtn").hidden = true; }
  });
  function stopMic() { try { rec?.stop(); } catch {} }

  return { open };
})();
