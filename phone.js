// A player's phone: join with the code, then say or type answers while the song plays.
window.Phone = (() => {
  const { $, store, esc, show, tone, keepAwake } = BTL;
  const NAME_KEY = "btl-name", CID_KEY = "btl-cid";
  let cid = store.get(CID_KEY, "");
  if (!cid) { cid = Math.random().toString(36).slice(2, 12); store.set(CID_KEY, cid); }
  let avatar = "", conn = null, link = null, code = "", state = {}, retry = 0, joined = false;

  // c: code from a scanned QR; auto: reopening the app, rejoin last game by itself
  let auto = false, waitTimer = 0;
  function open(c, isAuto) {
    show("pjoin");
    store.set("btl-role", "player");
    auto = !!isAuto;
    $("joinCode").value = (c || store.get("btl-lastcode", "") || "").toUpperCase();
    $("joinName").value = store.get(NAME_KEY, "");
    avatar = AV.isValid(store.get("btl-avatar", "")) || AV.random();
    AV.picker($("joinAv"), avatar, id => { avatar = id; store.set("btl-avatar", id); });
    step(1);
    // Reopening the app mid-game: rejoin quietly. Scanning the code: pick a character every time.
    // (this tab already joined this game, e.g. the page reloaded: rejoin quietly too)
    const sameTab = c && sessionStorage.getItem("btl-joined") === c.toUpperCase();
    if ((auto || sameTab) && $("joinCode").value && $("joinName").value) connect();
    else if (c && $("joinName").value) step(2);
    else ($("joinCode").value ? $("joinName") : $("joinCode")).focus();
  }
  function step(n) {
    $("joinForm").dataset.step = n; $("joinMsg").textContent = "";
    if (n === 2) $("joinWho").textContent = `${$("joinName").value.trim()} · game ${$("joinCode").value.trim().toUpperCase()}`;
  }
  $("joinBack").addEventListener("click", () => step(1));
  $("joinForm").addEventListener("submit", e => {
    e.preventDefault(); auto = false;
    if ($("joinForm").dataset.step === "1") {
      const code = $("joinCode").value.trim(), name = $("joinName").value.trim();
      if (code.length !== 4) { $("joinMsg").textContent = "The code is the 4 letters on the TV."; return; }
      if (!name) { $("joinMsg").textContent = "Add your name."; $("joinName").focus(); return; }
      $("joinName").blur(); return step(2);
    }
    connect();
  });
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
        conn = c; joined = true; clearTimeout(retry); clearTimeout(waitTimer);
        try { sessionStorage.setItem("btl-joined", code); } catch {}
        c.send({ t: "hello", name, cid, avatar });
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
  function lost() {
    $("pConn").textContent = "Lost connection. Reconnecting…";
    clearTimeout(retry);
    retry = setTimeout(() => { joined = true; connect(); }, 2500);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && joined && $("pConn").textContent) connect(); });

  // ---------- show what the TV says ----------
  const ord = n => n + (["th", "st", "nd", "rd"][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]);
  function onState(s) {
    if (s.t === "kicked") { joined = false; link?.close(); show("pjoin"); $("joinMsg").textContent = "You were removed from the game."; return; }
    if (s.t !== "state") return;
    const prev = state;
    state = s;
    if (s.theme) document.body.dataset.theme = s.theme;
    // 5 seconds before the line: buzz (where the phone allows it), flash and beep so everyone looks up.
    if (s.phase === "live" && s.left > 0 && s.left <= 5 && !(prev.phase === "live" && prev.round === s.round && prev.left <= 5)) {
      navigator.vibrate?.([120, 80, 120]);
      tone(880, 0.08, "sine", 0.12); setTimeout(() => tone(1175, 0.1, "sine", 0.12), 140);
      const b = document.body; b.classList.remove("lookup"); void b.offsetWidth; b.classList.add("lookup");
    }
    if (s.phase !== "live") document.body.classList.remove("lookup");
    $("pName").textContent = s.you.name;
    $("pAv").innerHTML = AV.svg(s.you.avatar);
    const res = s.phase === "reveal" ? s.result : null;
    const figState = res ? (res.ok ? (s.fastest === s.you.name ? "win" : "move") : "out") : "";
    const figKey = s.you.avatar + figState;
    if ($("pFig").dataset.key !== figKey) { $("pFig").dataset.key = figKey; $("pFig").innerHTML = AV.full(s.you.avatar, figState); }
    $("pScore").textContent = s.you.score;
    $("pRound").textContent = s.round ? `Round ${s.round} of ${s.total}` + (s.double ? " · Double points!" : "") + (s.phase === "live" && s.left != null ? ` · ${s.left}s left` : "") : "";
    $("pQuestion").textContent = s.question || "";
    const form = $("pAnswer"), status = $("pStatus");
    status.className = "pstatus";
    const canAnswer = s.phase === "live" && !s.locked;
    if (!canAnswer) stopMic();
    if (s.phase === "live" && !(prev.phase === "live" && prev.round === s.round)) { $("pAnswerText").value = ""; sending = false; }
    if (s.locked) sending = false;
    const mc = canAnswer && !!s.choices;
    form.hidden = !canAnswer || sending || mc;
    const pc = $("pChoices"), key = mc && !sending ? s.round + s.choices.join("|") : "";
    pc.hidden = !key;
    if (pc.dataset.key !== key) {
      pc.dataset.key = key;
      pc.innerHTML = key ? s.choices.map((c, i) => `<button type="button" class="ch ch${i}" data-choice="${esc(c)}"><i>${"ABCD"[i]}</i>${esc(c)}</button>`).join("") : "";
    }

    const pick = s.phase === "lobby" || s.phase === "end";
    $("pPickBox").hidden = !pick;
    if (pick && $("pPick").dataset.av !== s.you.avatar) {
      $("pPick").dataset.av = s.you.avatar;
      // Tap a new character to switch; tap your own to make it dance on the TV.
      AV.picker($("pPick"), s.you.avatar, id => {
        if (id === avatar) { conn?.send({ t: "emote" }); return; }
        avatar = id; store.set("btl-avatar", id); conn?.send({ t: "avatar", avatar: id }); navigator.vibrate?.(20);
      });
    }
    switch (s.phase) {
      case "lobby": status.textContent = "You're in! Waiting for the game to start."; break;
      case "ready": status.textContent = s.double ? "Final round. Double points!" : "Get ready…"; break;
      case "live":
        if (s.locked) { status.innerHTML = "Locked in ✓<br><small>Waiting for the line…</small>"; status.classList.add("x"); if (!prev.locked) navigator.vibrate?.(40); }
        else if (sending) status.textContent = "Sending…";
        else status.textContent = s.choices ? "Tap your answer. Faster scores more!" : "Faster answers score more. You get one try.";
        break;
      case "reveal": {
        const head = !res ? "No answer" : res.ok ? `Right! +${res.pts}` : res.pts ? `Wrong −${Math.abs(res.pts)}` : "Not this time!";
        const fire = res?.ok && s.you.streak >= 3 ? `<br><b class="flame">🔥 ${s.you.streak} in a row! You're on fire</b>` : "";
        status.innerHTML = `<b class="big">${head}</b><br>Answer: <b>${esc(s.answer)}</b><br>You're ${ord(s.rank)} with ${s.you.score}${fire}`;
        status.classList.add(res?.ok ? "ok" : res ? "no" : "x");
        if (prev.phase !== "reveal") navigator.vibrate?.(res?.ok ? 60 : [80, 60, 80]);
        break;
      }
      case "end":
        status.innerHTML = `Game over. You came <b>${ord(s.rank)}</b><br>` + s.board.map(b => `${AV.svg(b.avatar, "av xs")} ${esc(b.name)} ${b.score}`).join(" · ");
        break;
    }
  }


  $("pFig").addEventListener("click", () => {
    const el = $("pFig").querySelector(".avf");
    if (!el || el.classList.contains("out") || el.classList.contains("move")) return;
    AV.play(el); conn?.send({ t: "emote" }); navigator.vibrate?.(20);
  });

  // ---------- answering ----------
  $("pChoices").addEventListener("click", e => {
    const b = e.target.closest("[data-choice]");
    if (!b || state.phase !== "live" || state.locked || sending) return;
    navigator.vibrate?.(20);
    submit(b.dataset.choice); onState(state);
  });
  let sending = false;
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
