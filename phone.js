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
    if ((c || auto) && $("joinCode").value && $("joinName").value) connect();
    else ($("joinCode").value ? $("joinName") : $("joinCode")).focus();
  }

  $("joinForm").addEventListener("submit", e => { e.preventDefault(); auto = false; connect(); });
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
  function onState(s) {
    if (s.t === "kicked") { joined = false; link?.close(); show("pjoin"); $("joinMsg").textContent = "You were removed from the game."; return; }
    if (s.t !== "state") return;
    const prev = state;
    state = s;
    $("pName").textContent = s.you.name;
    $("pAv").innerHTML = AV.svg(s.you.avatar);
    const figState = s.phase === "live" && s.locked ? "out" : s.phase === "reveal" && s.winner === s.you.name ? "win" : "";
    const figKey = s.you.avatar + figState;
    if ($("pFig").dataset.key !== figKey) { $("pFig").dataset.key = figKey; $("pFig").innerHTML = AV.full(s.you.avatar, figState); }
    $("pScore").textContent = s.you.score;
    $("pRound").textContent = s.round ? `Round ${s.round} of ${s.total}` + (s.phase === "live" && s.left != null ? ` · ${s.left}s left` : "") : "";
    $("pQuestion").textContent = s.question || "";
    const form = $("pAnswer"), status = $("pStatus");
    status.className = "pstatus";
    const canAnswer = s.phase === "live" && !s.locked;
    if (!canAnswer) stopMic();
    if (canAnswer && !(prev.phase === "live" && prev.round === s.round)) { $("pAnswerText").value = ""; sending = false; }
    form.hidden = !canAnswer || sending;

    switch (s.phase) {
      case "lobby": status.textContent = "You're in! Waiting for the game to start."; break;
      case "ready": status.textContent = "Get ready…"; break;
      case "live":
        if (s.locked) { status.textContent = "Wrong. −1, you're out this round."; status.classList.add("no"); if (!prev.locked) navigator.vibrate?.([80, 60, 80]); }
        else if (sending) status.textContent = "Checking…";
        else status.textContent = s.news || "";
        break;
      case "reveal": {
        const won = s.winner && s.winner === s.you.name;
        status.innerHTML = (won ? "You got it! +1<br>" : "") + `Answer: <b>${esc(s.answer)}</b><br>` + (won ? "" : s.winner ? `${esc(s.winner)} got it` : "Nobody got it");
        status.classList.add(won ? "ok" : s.myResult === false ? "no" : "x");
        if (won && prev.phase !== "reveal") navigator.vibrate?.(60);
        break;
      }
      case "end": {
        const place = s.board.findIndex(b => b.name === s.you.name) + 1;
        const suf = ["th", "st", "nd", "rd"][place % 10 > 3 || [11, 12, 13].includes(place % 100) ? 0 : place % 10];
        status.innerHTML = `Game over. You came <b>${place}${suf}</b><br>` + s.board.map(b => `${AV.svg(b.avatar, "av xs")} ${esc(b.name)} ${b.score}`).join(" · ");
        break;
      }
    }
  }

  $("pFig").addEventListener("click", () => {
    const el = $("pFig").querySelector(".avf");
    if (!el || el.classList.contains("out") || el.classList.contains("move")) return;
    AV.play(el); conn?.send({ t: "emote" }); navigator.vibrate?.(20);
  });

  // ---------- answering ----------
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
