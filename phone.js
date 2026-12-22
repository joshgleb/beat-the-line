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
    $("joinMsg").textContent = "";
    // Reopening the app mid-game (or this tab reloading): rejoin quietly. Scanning the code: make your look again.
    const sameTab = c && sessionStorage.getItem("btl-joined") === c.toUpperCase();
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
        conn = c; joined = true; clearTimeout(retry); clearTimeout(waitTimer);
        try { sessionStorage.setItem("btl-joined", code); } catch {}
        c.send({ t: "hello", name, cid, avatar, prop, photo: photo || undefined });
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

  // ---------- your look: a selfie (or a character) dressed for the category ----------
  let photo = LOOK.okPhoto(store.get("btl-photo", "")) ? store.get("btl-photo", "") : null;
  let prop = LOOK.slot(store.get("btl-prop", 0)), stream = null, lookMode = "", lookKey = "";
  const lookDone = () => sessionStorage.getItem("btl-look") === code; // made their look for this game (this tab)
  function lookPanel(s) {
    const show = s.phase === "lobby" || s.phase === "end";
    $("pLook").hidden = !show;
    if (!show) { stopCam(); return; }
    if (!lookMode) lookMode = lookDone() ? "ready" : "edit";
    const key = [lookMode, s.theme, prop, photo ? photo.length : 0, avatar].join();
    if (key === lookKey) return; lookKey = key;
    const me = { name: s.you.name, avatar, prop, photo };
    const p = $("pLook"); p.dataset.mode = lookMode;
    $("lookTitle").textContent = { edit: "Make your look", cam: "Put your face in the oval", chars: "Pick a character", ready: "Your look" }[lookMode];
    $("lookPreview").innerHTML = lookMode === "cam" ? "" : LOOK.card(me, s.theme, "phone-card", false);
    $("lookCamProp").innerHTML = LOOK.propSvg(s.theme, prop);
    $("lookProps").innerHTML = [-1, 0, 1, 2, 3].map(n => `<button type="button" class="prop-pick" data-prop="${n}" aria-pressed="${n === prop}">${n < 0 ? '<span class="none">✕</span>' : `<svg viewBox="0 8 100 104">${LOOK.propSvg(s.theme, n)}</svg>`}<small>${n < 0 ? "None" : esc(LOOK.propNames(s.theme)[n])}</small></button>`).join("");
    $("lookPhoto").textContent = photo ? "Retake photo" : "Take my photo";
    if (lookMode === "chars") AV.picker($("pPick"), photo ? "" : avatar, id => {
      avatar = id; photo = null; store.set("btl-avatar", id); store.set("btl-photo", "");
      conn?.send({ t: "avatar", avatar: id }); conn?.send({ t: "look", photo: null, prop }); setMode("edit");
    });
  }
  const setMode = m => { lookMode = m; lookKey = ""; if (m !== "cam") stopCam(); lookPanel(state); };
  function sendLook() { conn?.send({ t: "look", photo: photo || null, prop }); }
  $("lookProps").addEventListener("click", e => {
    const b = e.target.closest("[data-prop]"); if (!b) return;
    prop = +b.dataset.prop; store.set("btl-prop", prop); navigator.vibrate?.(15);
    if (lookMode !== "cam") sendLook();
    lookKey = ""; lookPanel(state);
  });
  $("lookPhoto").addEventListener("click", startCam);
  $("lookChar").addEventListener("click", () => setMode("chars"));
  $("lookCancel").addEventListener("click", () => setMode("edit"));
  $("lookDone").addEventListener("click", () => { try { sessionStorage.setItem("btl-look", code); } catch {} sendLook(); setMode("ready"); });
  $("lookChange").addEventListener("click", () => setMode("edit"));
  $("lookPreview").addEventListener("click", () => { if (lookMode === "ready") { conn?.send({ t: "emote" }); const el = $("lookPreview").firstElementChild; el?.classList.remove("bump"); void el?.offsetWidth; el?.classList.add("bump"); } });
  async function startCam() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } }, audio: false });
      $("lookVideo").srcObject = stream; setMode("cam"); await $("lookVideo").play();
    } catch { $("lookMsg").textContent = "The camera didn't open. Allow camera access for this site, or pick a character instead."; setMode("edit"); }
  }
  function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
  $("lookSnap").addEventListener("click", () => {
    const v = $("lookVideo"), vw = v.videoWidth, vh = v.videoHeight; if (!vw) return;
    // same 5:6 crop the preview shows, mirrored like the preview, shrunk to 200x240 (a small photo, sent only to the TV)
    let sw = vw, sh = vw * 6 / 5; if (sh > vh) { sh = vh; sw = vh * 5 / 6; }
    const c = document.createElement("canvas"); c.width = 200; c.height = 240;
    const x = c.getContext("2d"); x.translate(200, 0); x.scale(-1, 1);
    x.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, 200, 240);
    photo = c.toDataURL("image/jpeg", 0.72); store.set("btl-photo", photo); $("lookMsg").textContent = "";
    tone(1400, 0.05, "sine", 0.1); sendLook(); setMode("edit");
  });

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
    const me = { name: s.you.name, avatar: s.you.avatar, prop: s.you.prop, photo: s.you.photo ? photo : null };
    $("pAv").innerHTML = me.photo ? LOOK.thumb(me, s.theme, "av") : AV.svg(s.you.avatar);
    const res = s.phase === "reveal" ? s.result : null;
    const figState = res ? (res.ok ? (s.fastest === s.you.name ? "win" : "move") : "out") : "";
    const figKey = [s.you.avatar, figState, s.theme, s.you.prop, !!me.photo].join();
    if ($("pFig").dataset.key !== figKey) { $("pFig").dataset.key = figKey; $("pFig").innerHTML = me.photo ? LOOK.card(me, s.theme, "phone-fig " + figState, false) : AV.full(s.you.avatar, figState, LOOK.propSvg(s.theme, s.you.prop)); }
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

    lookPanel(s);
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
