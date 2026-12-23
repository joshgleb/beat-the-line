// The opening, Apple Music copy only: each time the app is opened (not on a reload), "Tap to start", then a short intro cut to the beat of
// "Better Off Alone" (four words, the 12 characters, the logo on the first sung line), then the screen underneath.
// The song starts inside the tap (an iPhone allows nothing else), and the pictures follow the song's real position.
// "Tap to start" shows at once. Tapped before the song is ready? The tap unlocks playback (MusicKit's deferPlayback) and
// the song starts the moment it's ready. "Sign in for sound" when Apple Music isn't signed in; "Tap again" if it didn't start.
// The song plays on under the home screen and the lobby until a game starts; if it fails there, it's picked up once.
// Sound off, or no song after a second try? The same intro runs silently.
(() => {
  const { $, store } = BTL;
  const params = new URLSearchParams(location.search), ROOT = window.BTL_ROOT || "";
  const BPM = 137, BEAT = 60 / BPM;
  // DROP: the first sung line ("Do you think you're better off alone?", 1:12 on the single). ?drop=71.8 fine-tunes it on this device.
  if (params.get("drop") && isFinite(+params.get("drop"))) store.set("btl-intro-drop", +params.get("drop"));
  const DROP = store.get("btl-intro-drop", 72.0), START = DROP - 16 * BEAT; // 16 beats in: the logo lands on the line
  const SONG = { title: "Better Off Alone", artist: "Alice Deejay" }, LENGTHS = [215, 216, 219]; // the single's lengths
  const SEEN_KEY = "btl-intro-seen", MUTE_KEY = "btl-intro-mute", SONG_KEY = "btl-intro-song";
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

  let el = null, muteBtn = null, music = null, running = false, synced = false, anims = [], ref = null, done = 0, ours = false;
  // the tap screen: load (getting the song ready) · ready · signin · silent (sound off, or no song) · starting (tapped, waiting for the song) · retry
  let state = "load", prep = 0, tries = 0, slowT = 0, want = false, wantT = 0, lastPos = 0, songId = "", hooked = null;
  const START_LIMIT = 10000, READY_LIMIT = 15000; // ms: waiting for the song to play after the tap; for it to be ready before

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
    document.body.appendChild(el); document.body.classList.add("intro-on");
    for (const v of [el, document.body]) v.style.setProperty("--b", (BEAT * 1000).toFixed(2) + "ms");
    const w = el.querySelector(".i-wait"); w.addEventListener("click", tap); setTimeout(() => el?.querySelector(".i-pill")?.focus?.({ preventScroll: true }), 50);
    el.querySelector(".i-alt").addEventListener("click", e => { e.stopPropagation(); if (!running) { hush(); go(false); } });
    el.querySelector(".i-skip").addEventListener("click", skip);
    // load every stage now, so no cut shows up empty
    // and decode them during the tap screen, so the first frames after the tap don't stall (the pictures must keep time)
    const up = matchMedia("(orientation:portrait)").matches;
    CUTS.forEach(id => { const a = art(id), i = new Image(); i.src = up ? a[3] : a[2]; i.decode?.().catch(() => {}); });
    el.querySelectorAll(".i-cpt").forEach(i => i.decode?.().catch(() => {}));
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
    el.querySelector(".i-alt").hidden = !["signin", "retry", "load"].includes(s) || (s === "load" && !el.classList.contains("slow"));
  }
  const waiting = () => ["load", "ready", "signin", "silent"].includes(state); // still on the tap screen, not tapped
  const preparing = () => waiting() || (state === "starting" && want); // still getting the song ready: before the tap, or tapped early

  // ---------- the song: found and queued before the tap, so the tap itself starts it ----------
  async function prepare() {
    const me = ++prep; clearTimeout(slowT); el?.classList.remove("slow");
    if (muted()) return setState("silent", "Tap to start", "Sound is off");
    if (!want) setState("load", "Tap to start");
    // slow? say so, and offer to start without it (the song can still turn up before the tap)
    slowT = setTimeout(() => { if (me === prep && state === "load" && el) { el.classList.add("slow"); setState("load", "Tap to start", "Still loading from Apple Music…"); } }, READY_LIMIT);
    const fail = t => {
      if (me !== prep || !preparing()) return;
      clearTimeout(slowT); if (want) { want = false; hush(); return go(false); } // they've tapped: the intro on its own
      setState("silent", "Tap to start", t);
    };
    try {
      music = await window.AM.load();
      hook();
      if (me !== prep || !preparing()) return;
      if (!music.isAuthorized) { clearTimeout(slowT); want = false; return setState("signin", "Sign in for sound", "Apple Music needs you signed in to play the song"); }
      let song = store.get(SONG_KEY, null);
      if (!song?.id || song.sf !== music.storefrontId) {
        const v = await window.AM.search(SONG, LENGTHS); if (!v) return fail("Couldn't find the song, so this one is silent");
        song = { id: v.id, sf: music.storefrontId }; store.set(SONG_KEY, song);
      }
      if (me !== prep || !preparing()) return;
      songId = song.id;
      await music.setQueue({ song: song.id, startPlaying: false, startTime: START });
      if (me !== prep || !preparing()) return;
      clearTimeout(slowT); el?.classList.remove("slow");
      ours = true; tries = 0;
      if (want) { want = false; clearTimeout(wantT); return start(); } // tapped while it got ready: straight in
      setState("ready", "Tap to start", "Sound on");
    } catch { fail("Apple Music didn't answer, so this one is silent"); }
  }
  function tap() { // the whole tap screen is the button
    if (!el || running) return;
    if (state === "starting") return;
    if (state === "signin") return signIn();
    unlock(); // inside the tap: lets the song start later, once it's ready (or after a hiccup), without another tap
    if (state === "load" && !muted()) { // tapped before the song is ready: it starts the moment it is
      want = true; setState("starting", "Starting the music…");
      clearTimeout(wantT); wantT = setTimeout(() => { if (want && el && !running) { want = false; hush(); go(false); } }, START_LIMIT);
      return;
    }
    if ((state === "ready" || state === "retry") && !muted()) return start();
    hush(); go(false); // sound off, or no song: the intro on its own
  }
  function signIn() { // inside the tap, so Apple's sign-in window is allowed to open
    setState("load", "Signing in…");
    Promise.resolve(music.authorize()).catch(() => {}).then(() => {
      if (!el || running) return;
      if (music.isAuthorized) prepare();
      else setState("signin", "Sign in for sound", "Not signed in yet. If no sign-in window opened, open this page in Safari");
    });
  }
  function start() {
    setState("starting", "Starting the music…"); log("play");
    try { music.volume = 1; } catch {}
    let refused = false;
    Promise.resolve(music.play()).catch(err => { refused = true; log("play refused: " + (err?.name || err)); }); // straight away, inside the tap
    const t0 = performance.now(); let jumping = false, timer = 0;
    const stop = () => { clearTimeout(timer); music.removeEventListener?.("playbackStateDidChange", wait); };
    function wait() { // the pictures start the moment the song is really playing at the start point
      clearTimeout(timer);
      if (!el || running || state !== "starting") return stop();
      if (music.isPlaying && !jumping) {
        // where it was queued? (MusicKit may round the time it reports, so near enough counts)
        if (Math.abs((music.currentPlaybackTime || 0) - START) < 1.2) { stop(); return go(true); }
        jumping = true; try { music.volume = 0; } catch {} // it began from the top: move it there, quietly
        Promise.resolve(music.seekToTime(START)).catch(() => {}).finally(() => { jumping = false; try { music.volume = 1; } catch {} wait(); });
      }
      if (!jumping && ((refused && !music.isPlaying) || performance.now() - t0 > START_LIMIT)) { stop(); return missed(); }
      timer = setTimeout(wait, 15);
    }
    music.addEventListener("playbackStateDidChange", wait);
    wait();
  }
  function missed() { // the song didn't start: one more tap (a fresh tap often does it), then the intro on its own
    try { music.pause(); } catch {}
    if (++tries < 2) {
      setState("retry", "Tap again for sound", "The music didn't start");
      const late = () => { if (state !== "retry") return music.removeEventListener?.("playbackStateDidChange", late); if (music.isPlaying) try { music.pause(); } catch {} };
      return music.addEventListener("playbackStateDidChange", late); // it turned up late: stop it, it would be out of time
    }
    hush(); go(false);
  }
  function hush() { if (ours && music) giveUp(); } // no song with this intro: stop it, and any late start
  function unlock() { try { (music || window.MusicKit?.getInstance?.())?.deferPlayback?.(); } catch {} }
  // ---------- if the song fails (Apple can drop it partway through): the pictures carry on, and the song is picked up once ----------
  // A drop is an error, or the song stopping when nobody stopped it. Up to 3 times: play again; else load it again where it
  // stopped and play; else the next tap anywhere on the home screen or in the lobby starts it (an iPhone may want a tap).
  const setup = () => ["home", "lobby"].includes(document.body.dataset.screen || "home");
  const hideMute = () => { if (!el && muteBtn) muteBtn.hidden = true; };
  let drops = 0, fixing = false, tapArmed = false;
  function hook() {
    if (!music || hooked === music) return; hooked = music;
    log("Apple Music " + (window.MusicKit?.version || "") + (/CriOS/.test(navigator.userAgent) ? " · Chrome" : /FxiOS|EdgiOS/.test(navigator.userAgent) ? " · other browser" : ""));
    music.addEventListener("playbackTimeDidChange", () => { if (ours && music.isPlaying) lastPos = music.currentPlaybackTime || lastPos; });
    music.addEventListener("playbackStateDidChange", () => {
      const S = window.MusicKit?.PlaybackStates || {}, st = music.playbackState;
      log(`state ${Object.keys(S).find(k => S[k] === st) || st} at ${(music.currentPlaybackTime || 0).toFixed(1)}s`);
      if (ours && songId && state === "show" && !muted() && !music.isPlaying && [S.paused, S.stopped, S.ended, S.completed, S.none].includes(st)) dropped("stopped");
    });
    music.addEventListener("mediaPlaybackError", e => {
      log(`error ${e?.errorCode || e?.reason || e?.name || ""}: ${e?.description || e?.message || e || ""}`.slice(0, 120));
      if (!ours || !songId) return;
      if (state === "starting" && !running) return; // still starting: the wait above handles it ("Tap again")
      dropped("error");
    });
  }
  function dropped(why) {
    if (fixing) return;
    if (!setup() && !running) { ours = false; return hideMute(); }
    if (lastPos > LENGTHS[0] - 4) { log("the song ended"); ours = false; return hideMute(); } // it simply finished
    synced = false; // the pictures (if still showing) go on by themselves
    if (++drops > 3) { log("dropped too often: stopped"); ours = false; return hideMute(); }
    const at = Math.max(START, lastPos); fixing = true;
    log(`dropped (${why}) at ${at.toFixed(1)}s: playing again`);
    Promise.resolve(music.play()).catch(err => log("play refused: " + (err?.name || err)));
    setTimeout(() => {
      if (music.isPlaying) { fixing = false; return log("playing again ✓"); }
      log(`loading it again at ${at.toFixed(1)}s`);
      Promise.resolve(music.setQueue({ song: songId, startPlaying: false, startTime: at })).then(() => ours && music.play()).catch(err => log("reload refused: " + (err?.name || err)));
      setTimeout(() => {
        fixing = false;
        if (music.isPlaying) return log("playing again ✓");
        log("waiting for a tap to carry on"); armTap();
      }, 3500);
    }, 1500);
  }
  function armTap() { // inside the next tap: allowed to start it
    if (tapArmed) return; tapArmed = true;
    const h = () => {
      document.removeEventListener("click", h, true); tapArmed = false;
      if (!ours || !setup() || music.isPlaying) return;
      unlock(); Promise.resolve(music.play()).then(() => log("carried on after the tap ✓"), err => log("tap: play refused: " + (err?.name || err)));
    };
    document.addEventListener("click", h, true);
  }

  // ---------- what the song did, on screen with ?debug=1 (for a phone screenshot) ----------
  const T0 = performance.now(), LOG = []; let dbg = null;
  function log(t) {
    LOG.push(((performance.now() - T0) / 1000).toFixed(1).padStart(5) + "  " + t); if (LOG.length > 16) LOG.shift();
    if (!params.has("debug")) return;
    if (!dbg) { dbg = document.createElement("pre"); dbg.className = "i-debug"; document.body.appendChild(dbg); }
    dbg.textContent = LOG.join("\n");
  }
  window.BTL_INTRO_LOG = LOG;

  // Gave up waiting: stop it, and if it turns up late, stop it again (it would be out of time) until a game uses the player
  let unhush = () => {};
  function giveUp() {
    if (!music) return;
    stopMusic(true);
    const h = () => { if (music.isPlaying && !ours) try { music.pause(); } catch {} };
    music.addEventListener("playbackStateDidChange", h);
    const t = setTimeout(() => unhush(), 20000);
    unhush = () => { clearTimeout(t); music.removeEventListener?.("playbackStateDidChange", h); unhush = () => {}; };
  }

  // ---------- the intro itself ----------
  let fine = false;
  function go(withMusic) {
    log(withMusic ? "intro starts with the song" : "intro starts without the song");
    running = true; synced = withMusic; fine = false; markSeen(); clearTimeout(slowT); clearTimeout(wantT); want = false;
    state = "show"; if (el) el.dataset.state = "show";
    el.classList.add("tapped");
    const t0 = performance.now(); // the song's start point, on this phone's clock
    aim();
    el.classList.add("go"); document.body.classList.add("intro-go");
    const scr = document.querySelector(".screen.active");
    anims = [...el.getAnimations({ subtree: true }), ...(scr ? scr.getAnimations({ subtree: true }).filter(a => ["iRise", "iHide"].includes(a.animationName)) : [])];
    ref = anims.find(a => a.animationName === "iClear");
    // the animations begin on the next frame: line them up with the time since the song started
    Promise.all(anims.map(a => a.ready)).then(() => { if (running) { const t = performance.now() - t0; anims.forEach(a => { a.currentTime = t; }); } }).catch(() => {});
    clearTimeout(done); done = setTimeout(finish, BEAT * 19000 + 1400);
    if (withMusic) music.addEventListener("playbackTimeDidChange", follow);
  }
  function follow() { // keep the pictures on the beat if the song drifts or stalls (only when MusicKit reports fractions of a second)
    if (!running || !synced || !ref) return;
    const pos = music.currentPlaybackTime || 0; if (pos % 1) fine = true; if (!fine) return;
    const want = (pos - START) * 1000, d = want - (ref.currentTime || 0);
    if (want > 0 && want < BEAT * 16000 && Math.abs(d) > 80) anims.forEach(a => { a.currentTime = (a.currentTime || 0) + d; });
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
    clearTimeout(done); running = false;
    music?.removeEventListener?.("playbackTimeDidChange", follow);
    el?.remove(); el = null; anims = []; ref = null;
    document.body.classList.remove("intro-go", "intro-on");
    log(`intro done: ${ours && music?.isPlaying ? "song plays on" : "no song"}`);
    if (!(ours && music?.isPlaying)) { if (muteBtn) muteBtn.hidden = true; } // the button stays while the song plays on until a game starts
    else fade(0.65, false); // a little quieter under the setup screens (an iPhone ignores this: its volume buttons decide)
  }
  function skip() { if (!running) hush(); finish(); }

  // ---------- the song after the intro: it plays on under the home screen and the lobby, and fades when a game starts ----------
  function stopMusic(now) {
    if (!ours || !music) return;
    if (now) { try { music.pause(); } catch {} ours = false; return; }
    fade(0, true);
  }
  let fading = 0;
  function fade(to, stop) {
    clearInterval(fading);
    let v = (() => { try { return music.volume ?? 1; } catch { return 1; } })();
    fading = setInterval(() => {
      v += Math.sign(to - v) * 0.06;
      if (Math.abs(v - to) < 0.07) {
        clearInterval(fading);
        if (stop) { try { music.pause(); } catch {} ours = false; try { music.volume = 1; } catch {} if (muteBtn) muteBtn.hidden = true; }
        else try { music.volume = to; } catch {}
        return;
      }
      try { music.volume = v; } catch {}
    }, 70);
  }
  function toggleMute() {
    const off = !muted(); store.set(MUTE_KEY, off);
    muteBtn.setAttribute("aria-pressed", String(off)); muteBtn.setAttribute("aria-label", off ? "Sound off" : "Sound on");
    if (el && !running) { if (state !== "starting") { if (off) hush(); prepare(); } return; } // on the tap screen: get it ready again, or say sound is off
    if (!music || !ours) return;
    if (off) { try { music.pause(); } catch {} }
    else { Promise.resolve(music.play()).catch(() => {}); } // this tap is allowed to start it again
    if (!el && off) muteBtn.hidden = true;
  }
  // a game starting (or this phone joining one) ends the song
  new MutationObserver(() => {
    const s = document.body.dataset.screen || "home";
    if (s !== "home" && s !== "lobby") { unhush(); if (el) skip(); stopMusic(false); }
  }).observe(document.body, { attributes: true, attributeFilter: ["data-screen"] });

  function run() {
    unhush(); running = synced = false; ours = false; tries = 0; state = "load"; want = false; drops = 0; lastPos = 0;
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
