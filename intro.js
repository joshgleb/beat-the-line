// The opening, Apple Music copy only: each time the app is opened (not on a reload), "Tap to start", then a short intro cut to the beat of
// "Better Off Alone" (four words, the 12 characters, the logo on a sung line), then the screen underneath.
// The music is Apple's 30-second preview of the song, played by the browser itself (Web Audio), never by MusicKit. Apple's full-song
// player dropped the opening song about 10 s in and was then left unable to start the game's first song, so MusicKit is left
// alone for the game. The sound starts inside the tap (an iPhone allows nothing else) and the pictures follow the audio clock.
// After the intro it plays on, quieter and looping on the beat, under the home screen and the lobby (up to 3 minutes), and fades
// out when a game starts. Sound off, or no music? The same intro runs silently.
(() => {
  const { $, store } = BTL;
  const params = new URLSearchParams(location.search), ROOT = window.BTL_ROOT || "";
  const BPM = 137, BEAT = 60 / BPM;
  const SONG = { title: "Better Off Alone", artist: "Alice Deejay" }, LENGTHS = [215, 216, 219]; // the single's lengths
  const SEEN_KEY = "btl-intro-seen", MUTE_KEY = "btl-intro-mute";
  const CUTS = [["pop-star", "main"], ["dj", "club"], ["hair-metal-rocker", "rock"], ["disco-king", "eighties"], ["cowboy", "screen"], ["girl-power", "xmas"],
    ["punk-rebel", "lightning"], ["party-dancer", "kids"], ["boy-band-singer", "club"], ["grunge-rocker", "rock"], ["country-queen", "final"], ["diva", "winner"]];
  // seen in this visit: kept for this tab only, so a reload doesn't replay it but opening the app again does
  const seen = () => { try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return false; } };
  const markSeen = () => { try { sessionStorage.setItem(SEEN_KEY, "1"); } catch {} };
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const muted = () => !!store.get(MUTE_KEY, false);
  const LOGO = '<header class="brand"><h1>Beat the <em>Line</em></h1></header>';
  const ICON = '<svg class="on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>'
    + '<svg class="off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

  let el = null, muteBtn = null, running = false, synced = false, anims = [], ref = null, done = 0, ours = false;
  // Memory: on an iPhone each picture on screen (and each element mid-animation) is a full-size bitmap, and every sound the page
  // makes goes through one helper process that iOS shuts down when memory runs short. With all 12 cuts held in the page for the
  // whole intro (about 600 MB at 3 pixels per point) the music died right at the hand-off, whichever player made it. So each
  // cut joins the page just before its beat and leaves right after it; the words and the flash leave once they're done.
  let parts = [], partT = 0, tGo = 0;
  const LEAD = 500, TAIL = 150; // ms
  // the tap screen: load (getting the music) · ready · silent (sound off, or no music) · starting (tapped, waiting for the music) · retry
  let state = "load", prep = 0, tries = 0, slowT = 0, want = false, wantT = 0;
  const START_LIMIT = 10000, READY_LIMIT = 15000; // ms: waiting for the music after the tap; for it to be ready before
  // The preview (30 s, about 1:10 to 1:40 of the single), measured from the file: a beat every 0.438 s, the drop and first sung
  // line at 1.733 s, then phrases of 16 beats. The intro starts on the 2nd phrase and the logo lands on the 3rd, just after the song's
  // short break. Afterwards it loops phrases 1 to 3 (21 s), on the beat.
  const PV = { id: "1631123438", beat: 0.438, p1: 1.7329 };
  let P1 = PV.p1; const phrase = n => P1 + n * 16 * PV.beat;
  const BG_LEVEL = 0.5, BG_MAX = 180000; // under the setup screens: half volume, for up to 3 minutes

  // ---------- the pictures ----------
  function art(id) { // [portrait, label, stage, upright stage] from the roster
    const A = window.BTL_ART || {}, c = (A.characters || []).find(x => x.id === id[0]) || {};
    const s = (A.categories || []).find(x => x.id === id[1]) || A.moments?.[id[1]] || {};
    return [ROOT + (c.portrait || ""), c.label || "", ROOT + (s.bg || ""), ROOT + (s.bgUp || s.bg || "")];
  }
  function build() {
    const cuts = CUTS.map((id, k) => {
      const [pic, name, bg, bgUp] = art(id);
      return `<figure class="i-cut${k % 2 ? " flip" : ""}" style="--k:${k};--bg:url('${bg}');--bgu:url('${bgUp}')"><div class="i-cbg"></div><img class="i-cpt" src="${pic}" alt=""><figcaption><small>${String(k + 1).padStart(2, "0")} / 12</small><b>${BTL.esc(name)}</b></figcaption></figure>`;
    }).join("");
    el = document.createElement("div"); el.className = "intro"; el.id = "intro"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<div class="i-spot"></div><i class="i-beam l"></i><i class="i-beam r"></i>
      <p class="i-word" style="--k:0">You know</p><p class="i-word" style="--k:1">the song.</p><p class="i-word hot" style="--k:2">Prove</p><p class="i-word hot" style="--k:3">it.</p>
      ${cuts}<div class="i-logo">${LOGO}<p class="tag">You know the song. Prove it.</p></div><div class="i-flash"></div>
      <div class="i-wait">${LOGO}<button class="i-pill" type="button">Tap to start</button><span class="i-note" aria-live="polite"></span><button class="i-alt" type="button" hidden>Start without sound</button></div>
      <button class="i-skip" type="button">Skip intro</button>`;
    el.querySelectorAll(".i-cpt").forEach(i => i.decode?.().catch(() => {}));
    const B = BEAT * 1000, logo = el.querySelector(".i-logo"), wait = el.querySelector(".i-wait");
    const later = (n, from, to, before) => { n.remove(); return { n, from, to, before }; }; // held back until just before its moment
    parts = [...el.querySelectorAll(".i-word")].map((n, k) => ({ n, from: k * B, to: (k + 1) * B }))
      .concat([...el.querySelectorAll(".i-cut")].map((n, k) => later(n, (4 + k) * B, (5 + k) * B, logo)))
      .concat([later(el.querySelector(".i-flash"), 16 * B, 16 * B + 280, wait)]);
    document.body.appendChild(el); document.body.classList.add("intro-on");
    for (const v of [el, document.body]) v.style.setProperty("--b", (BEAT * 1000).toFixed(2) + "ms");
    const w = el.querySelector(".i-wait"); w.addEventListener("click", tap); setTimeout(() => el?.querySelector(".i-pill")?.focus?.({ preventScroll: true }), 50);
    el.querySelector(".i-alt").addEventListener("click", e => { e.stopPropagation(); if (!running) go(false); });
    el.querySelector(".i-skip").addEventListener("click", skip);
    // load every stage now, so no cut shows up empty
    // and decode them during the tap screen, so the first frames after the tap don't stall (the pictures must keep time)
    const up = matchMedia("(orientation:portrait)").matches;
    CUTS.forEach(id => { const a = art(id), i = new Image(); i.src = up ? a[3] : a[2]; i.decode?.().catch(() => {}); });
    if (!muteBtn) {
      muteBtn = document.createElement("button"); muteBtn.className = "i-mute"; muteBtn.type = "button"; muteBtn.innerHTML = ICON;
      muteBtn.addEventListener("click", toggleMute); document.body.appendChild(muteBtn);
    }
    muteBtn.hidden = false; muteBtn.setAttribute("aria-pressed", String(muted())); muteBtn.setAttribute("aria-label", muted() ? "Sound off" : "Sound on");
  }
  const note = t => { const n = el?.querySelector(".i-note"); if (n) n.textContent = t; };
  function setState(s, pill, text = "") {
    state = s; if (!el) return;
    el.dataset.state = s; el.querySelector(".i-pill").textContent = pill; note(text);
    el.querySelector(".i-alt").hidden = !["retry", "load"].includes(s) || (s === "load" && !el.classList.contains("slow"));
  }
  const waiting = () => ["load", "ready", "silent", "retry"].includes(state); // still on the tap screen, not tapped
  const preparing = () => waiting() || (state === "starting" && want); // still getting the music ready: before the tap, or tapped early

  // ---------- the music: Apple's preview, fetched and decoded before the tap, so the tap itself starts it ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, gain = null, buf = null, loading = null, src = null, t0ctx = 0, lat = 0, level = 1, bgT = 0;
  function context() {
    if (!ctx && AC) {
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {} // an iPhone on silent still plays it, like a song
      ctx = new AC(); gain = ctx.createGain(); gain.connect(ctx.destination);
      // the phone interrupted the sound (another app, a call, or memory running short): say so in the log, and pick it up again
      ctx.onstatechange = () => { log("sound " + ctx.state); if (ours && ctx.state !== "running" && ctx.state !== "closed") setTimeout(revive, 300); };
    }
    return ctx;
  }
  function music() { // once per page: the preview's address from Apple's catalog, then the audio itself
    if (buf) return Promise.resolve(buf);
    loading = loading || (async () => {
      const url = await window.AM.previewUrl(PV.id, SONG, LENGTHS); if (!url) throw new Error("no preview");
      const r = await fetch(url); if (!r.ok) throw new Error("preview " + r.status);
      const data = await r.arrayBuffer(), c = context(); if (!c) throw new Error("no Web Audio");
      const b = await new Promise((res, rej) => { const p = c.decodeAudioData(data, res, rej); if (p?.catch) p.catch(rej); }); // older Safari: callbacks only
      P1 = dropAt(b); if (b.duration < phrase(3) + 0.1) throw new Error("preview too short");
      log(`music ready: ${b.duration.toFixed(1)} s, drop at ${P1.toFixed(2)} s`);
      return b;
    })();
    return loading.then(b => (buf = b), e => { loading = null; throw e; });
  }
  function dropAt(b) { // the quiet-to-loud moment near 1.7 s; if Apple ever changes the preview, its own drop
    const d = b.getChannelData(0), sr = b.sampleRate, w = Math.round(sr * 0.01), rms = i => { let s = 0; for (let k = i; k < i + w; k++) s += d[k] * d[k]; return Math.sqrt(s / w); };
    let base = 0; for (let i = 0; i < sr; i += w) base += rms(i); base /= Math.max(1, Math.floor(sr / w));
    for (let i = Math.round(sr * 0.5); i < Math.min(d.length - w, sr * 4); i += w) if (rms(i) > Math.max(0.1, base * 4)) { const t = i / sr; return Math.abs(t - PV.p1) < 0.15 ? PV.p1 : t; }
    return PV.p1;
  }
  async function prepare() {
    const me = ++prep; clearTimeout(slowT); el?.classList.remove("slow");
    if (muted()) return setState("silent", "Tap to start", "Sound is off");
    if (!AC) return setState("silent", "Tap to start", "This browser can't play the music");
    if (!want) setState("load", "Tap to start");
    // slow? say so, and offer to start without it (the music can still turn up before the tap)
    slowT = setTimeout(() => { if (me === prep && state === "load" && el) { el.classList.add("slow"); setState("load", "Tap to start", "Still loading the music…"); } }, READY_LIMIT);
    try {
      context(); await music();
      if (me !== prep || !preparing()) return;
      clearTimeout(slowT); el?.classList.remove("slow"); tries = 0;
      if (want) { want = false; clearTimeout(wantT); return start(); } // tapped while it got ready: straight in
      setState("ready", "Tap to start", "Sound on");
    } catch (e) {
      log("music didn't load: " + (e?.message || e));
      if (me !== prep || !preparing()) return;
      clearTimeout(slowT); if (want) { want = false; return go(false); } // they've tapped: the intro on its own
      setState("silent", "Tap to start", "The music didn't load, so this one is silent");
    }
  }
  function tap() { // the whole tap screen is the button
    if (!el || running || state === "starting") return;
    if (muted() || state === "silent") return go(false); // sound off, or no music: the intro on its own
    wake(); // inside the tap: lets the browser make sound, now or once the music is ready
    if (state === "load") { // tapped before the music is ready: it starts the moment it is
      want = true; setState("starting", "Starting the music…");
      clearTimeout(wantT); wantT = setTimeout(() => { if (want && el && !running) { want = false; go(false); } }, START_LIMIT);
      return;
    }
    start();
  }
  function wake() {
    const c = context(); if (!c) return;
    try { c.resume?.(); } catch {}
    try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch {} // iPhone: a silent sound in the tap
  }
  async function start() {
    setState("starting", "Starting the music…");
    const c = context();
    if (c.state !== "running") await Promise.race([Promise.resolve(c.resume?.()).catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
    if (!el || running) return;
    if (c.state !== "running") return missed();
    play(phrase(1), 1); go(true);
  }
  function missed() { // the browser didn't start the sound: one more tap (a fresh tap often does it), then the intro on its own
    log("sound didn't start (" + ctx?.state + ")");
    if (++tries < 2) return setState("retry", "Tap again for sound", "The music didn't start");
    go(false);
  }
  function play(at, to) { // the preview from `at` seconds, looping phrases 1 to 3 on the beat
    stopSound(true);
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = phrase(0); src.loopEnd = phrase(3); src.connect(gain);
    level = to; gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.setValueAtTime(muted() ? 0 : to, ctx.currentTime);
    lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
    t0ctx = ctx.currentTime + 0.05; src.start(t0ctx, at); ours = true;
    window.BTL_INTRO_SOUND = { at, loopStart: src.loopStart, loopEnd: src.loopEnd, started: t0ctx };
    log(`playing from ${at.toFixed(2)} s`);
  }
  function ramp(to, secs) { // the volume, smoothly (this works on an iPhone too)
    if (!gain) return; level = to;
    const g = gain.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(muted() ? 0 : to, now + secs);
  }
  function stopSound(now, secs = 0.8) {
    clearTimeout(bgT);
    if (!src) { ours = false; return; }
    const s = src; src = null; ours = false;
    try { if (now) s.stop(); else { ramp(0, secs); s.stop(ctx.currentTime + secs + 0.05); } } catch {}
    if (!el && muteBtn) muteBtn.hidden = true;
    log(now ? "music stopped" : "music fades out");
  }
  function revive() { if (ours && ctx && ctx.state !== "running" && ctx.state !== "closed") Promise.resolve(ctx.resume?.()).catch(() => {}); }
  // an iPhone may only allow it from a tap: the next tap anywhere brings the music back
  for (const ev of ["pointerdown", "touchend"]) document.addEventListener(ev, revive, { capture: true, passive: true });
  const setup = () => ["home", "lobby"].includes(document.body.dataset.screen || "home");
  window.BTL_INTRO_BUSY = () => !!el || (ours && setup()); // the opening, or its music playing on: no reload for an update now
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ours && ctx && ctx.state !== "running") ctx.resume?.().catch?.(() => {}); });

  // ---------- what the music did, on screen with ?debug=1 (for a phone screenshot) ----------
  // kept for this tab, so if the phone ever reloads the page by itself (it does when memory runs out) the lines before it still show
  const T0 = performance.now(), LOG_KEY = "btl-intro-log", LOG = (() => { try { return JSON.parse(sessionStorage.getItem(LOG_KEY)) || []; } catch { return []; } })(); let dbg = null;
  function log(t) {
    LOG.push(((performance.now() - T0) / 1000).toFixed(1).padStart(5) + "  " + t); if (LOG.length > 22) LOG.shift();
    try { sessionStorage.setItem(LOG_KEY, JSON.stringify(LOG)); } catch {}
    if (!params.has("debug")) return;
    if (!dbg) { dbg = document.createElement("pre"); dbg.className = "i-debug"; document.body.appendChild(dbg); }
    dbg.textContent = LOG.join("\n");
  }
  window.BTL_INTRO_LOG = LOG; window.BTL_LOG = log; // the game's Apple player writes here too (apple.js)
  if (params.has("debug")) log(`— page opened (${performance.getEntriesByType?.("navigation")?.[0]?.type || "?"}), version ${typeof APP_VERSION === "undefined" ? "?" : APP_VERSION}`);
  window.BTL_INTRO_STATE = () => ({ playing: ours, gain: gain ? +gain.gain.value.toFixed(3) : null, pos: ctx && ours ? ctx.currentTime - t0ctx - lat : null, ctx: ctx?.state || null });

  // ---------- the intro itself ----------
  function go(withMusic) {
    log(withMusic ? "intro starts with the music" : "intro starts without the music");
    running = true; synced = withMusic; markSeen(); clearTimeout(slowT); clearTimeout(wantT); want = false;
    state = "show"; if (el) el.dataset.state = "show";
    el.classList.add("tapped");
    // the start of the 2nd phrase, on this phone's clock: when the sound scheduled above reaches the speaker
    const t0 = performance.now() + (withMusic ? (t0ctx - ctx.currentTime + lat) * 1000 : 0);
    aim();
    el.classList.add("go"); document.body.classList.add("intro-go");
    const scr = document.querySelector(".screen.active");
    anims = [...el.getAnimations({ subtree: true }), ...(scr ? scr.getAnimations({ subtree: true }).filter(a => ["iRise", "iHide"].includes(a.animationName)) : [])];
    ref = anims.find(a => a.animationName === "iClear");
    // the animations begin on the next frame: line them up with the music
    Promise.all(anims.map(a => a.ready)).then(() => { if (running) { const t = performance.now() - t0; anims.forEach(a => { a.currentTime = t; }); } }).catch(() => {});
    clearTimeout(done); done = setTimeout(finish, BEAT * 19000 + 1400 + Math.max(0, t0 - performance.now()));
    clearInterval(followT); if (withMusic) followT = setInterval(follow, 200);
    tGo = t0; clearInterval(partT); partT = setInterval(stage, 100); stage();
  }
  const clock = () => (ref && ref.currentTime != null ? ref.currentTime : performance.now() - tGo); // ms into the intro, on the beat
  function stage() { // only what's on screen now, or about to be, is in the page
    if (!el) return;
    const t = clock();
    for (const p of parts) {
      if (p.gone) continue;
      if (t >= p.to + TAIL) { // done: out of the page, and out of the beat-keeping
        if (p.n.isConnected) { anims = anims.filter(a => !p.n.contains(a.effect?.target)); p.n.remove(); }
        p.gone = true;
      } else if (!p.n.isConnected && t >= p.from - LEAD) { // its moment is coming: in, already at the right point of its animation
        el.insertBefore(p.n, p.before);
        const as = p.n.getAnimations({ subtree: true }), now = clock(); as.forEach(a => { a.currentTime = now; }); anims.push(...as);
      }
    }
  }
  let followT = 0;
  function follow() { // keep the pictures on the beat with the audio clock (it can stall for a moment on a busy phone)
    if (!running || !synced || !ref || !ctx) return;
    const want = (ctx.currentTime - t0ctx - lat) * 1000, d = want - (ref.currentTime || 0);
    if (want > 0 && want < BEAT * 19000 && Math.abs(d) > 40) anims.forEach(a => { a.currentTime = (a.currentTime || 0) + d; });
  }
  function aim() { // where the big logo goes at the end: the screen's own logo, if it shows one
    const L = el.querySelector(".i-logo"), a = L.querySelector(".brand h1").getBoundingClientRect();
    const t = [...document.querySelectorAll(".screen.active .brand h1")].find(h => h.getClientRects().length);
    const b = t?.getBoundingClientRect();
    if (b && b.width && b.bottom > 0 && b.top < innerHeight) {
      L.style.setProperty("--dx", (b.left + b.width / 2 - a.left - a.width / 2) + "px");
      L.style.setProperty("--dy", (b.top + b.height / 2 - a.top - a.height / 2) + "px");
      L.style.setProperty("--sc", String(b.width / a.width));
    } else { L.style.setProperty("--sc", ".85"); L.style.setProperty("--end", "0"); }
  }
  function finish() {
    clearTimeout(done); clearInterval(followT); clearInterval(partT); parts = []; clearTimeout(wantT); running = false; want = false; prep++; markSeen(); // skipped on the tap screen counts too
    el?.remove(); el = null; anims = []; ref = null;
    document.body.classList.remove("intro-go", "intro-on");
    log(`intro done: ${ours ? "music plays on" : "no music"}`);
    if (!ours) { if (muteBtn) muteBtn.hidden = true; return; }
    if (!setup()) return stopSound(false); // a game had already begun
    ramp(BG_LEVEL, 3); // quieter under the setup screens
    clearTimeout(bgT); bgT = setTimeout(() => stopSound(false, 8), BG_MAX); // and after a while it fades away
  }
  function skip() { finish(); }

  function toggleMute() {
    const off = !muted(); store.set(MUTE_KEY, off);
    muteBtn.setAttribute("aria-pressed", String(off)); muteBtn.setAttribute("aria-label", off ? "Sound off" : "Sound on");
    if (el && !running) { if (state !== "starting") prepare(); return; } // on the tap screen: get it ready again, or say sound is off
    if (!ours) return;
    if (el) return ramp(level, 0.25); // during the intro: silent or back, still on the beat
    if (off) stopSound(false, 0.4);
  }
  // a game starting (or this phone joining one) ends the music
  new MutationObserver(() => {
    if (setup()) return;
    if (el) skip();
    stopSound(false);
  }).observe(document.body, { attributes: true, attributeFilter: ["data-screen"] });

  function run() {
    stopSound(true); running = synced = false; tries = 0; state = "load"; want = false;
    build(); prepare();
  }

  addEventListener("DOMContentLoaded", () => {
    if (!window.BTL_APPLE || !window.AM) return;
    // "Play the intro" on the home screen, to see it again
    const v = document.querySelector("#home .version");
    if (v && !calm()) {
      const row = document.createElement("p"); row.className = "i-again-row";
      row.innerHTML = '<button class="i-again" type="button">▶ Play the intro</button>';
      row.querySelector("button").addEventListener("click", () => { if (!el) run(); });
      v.after(row);
    }
    // Each time the app is opened (not on a reload), on the home screen or a TV picking up its lobby; never for a player joining by QR, in tests, or with reduced motion
    const force = params.has("intro"), scr = document.body.dataset.screen || "home";
    if (params.get("join") || calm() || (typeof Net !== "undefined" && Net.local && !force)) return;
    if (!force && seen()) return;
    if (scr !== "home" && scr !== "lobby") return;
    run();
  });
})();
