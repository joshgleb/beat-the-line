// The opening, Apple Music copy only: once a day, "Tap to start", then a short intro cut to the beat of
// "Better Off Alone" (four words, the 12 characters, the logo on the first sung line), then the screen underneath.
// The song starts inside the tap (an iPhone allows nothing else), and the pictures follow the song's real position.
// No music (not signed in, slow to load, or sound off)? The same intro runs silently.
(() => {
  const { $, store } = BTL;
  const params = new URLSearchParams(location.search), ROOT = window.BTL_ROOT || "";
  const BPM = 137, BEAT = 60 / BPM;
  // DROP: the first sung line ("Do you think you're better off alone?", 1:12 on the single). ?drop=71.8 fine-tunes it on this device.
  if (params.get("drop") && isFinite(+params.get("drop"))) store.set("btl-intro-drop", +params.get("drop"));
  const DROP = store.get("btl-intro-drop", 72.0), START = DROP - 16 * BEAT; // 16 beats in: the logo lands on the line
  const SONG = { title: "Better Off Alone", artist: "Alice Deejay" }, LENGTHS = [215, 216, 219]; // the single's lengths
  const DAY_KEY = "btl-intro-day", MUTE_KEY = "btl-intro-mute", SONG_KEY = "btl-intro-song";
  const CUTS = [["pop-star", "main"], ["dj", "club"], ["hair-metal-rocker", "rock"], ["disco-king", "eighties"], ["cowboy", "screen"], ["girl-power", "xmas"],
    ["punk-rebel", "lightning"], ["party-dancer", "kids"], ["boy-band-singer", "club"], ["grunge-rocker", "rock"], ["country-queen", "final"], ["diva", "winner"]];
  const today = () => new Date().toDateString();
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const muted = () => !!store.get(MUTE_KEY, false);
  const LOGO = '<header class="brand"><h1>Beat the <em>Line</em></h1></header>';
  const ICON = '<svg class="on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>'
    + '<svg class="off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

  let el = null, muteBtn = null, music = null, ready = false, tapped = false, running = false, synced = false, anims = [], ref = null, done = 0, ours = false;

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
      <div class="i-wait" role="button" tabindex="0">${LOGO}<span class="i-pill">Tap to start</span><span class="i-note"></span></div>
      <button class="i-skip" type="button">Skip intro</button>`;
    document.body.appendChild(el); document.body.classList.add("intro-on");
    for (const v of [el, document.body]) v.style.setProperty("--b", (BEAT * 1000).toFixed(2) + "ms");
    const w = el.querySelector(".i-wait"); w.addEventListener("click", tap); w.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") tap(); }); setTimeout(() => w.focus?.({ preventScroll: true }), 50);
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

  // ---------- the song: found and queued before the tap, so the tap itself starts it ----------
  async function prepare() {
    ready = false;
    if (muted()) return note("Sound is off");
    note("Getting the music ready…");
    try {
      music = await window.AM.load();
      if (!music.isAuthorized) return note("The music plays once you've signed in to Apple Music");
      let song = store.get(SONG_KEY, null);
      if (!song?.id || song.sf !== music.storefrontId) {
        const v = await window.AM.search(SONG, LENGTHS); if (!v) return note("");
        song = { id: v.id, sf: music.storefrontId }; store.set(SONG_KEY, song);
      }
      if (tapped) return;
      await music.setQueue({ song: song.id, startPlaying: false, startTime: START });
      if (tapped) return;
      ready = ours = true; note("Sound on");
    } catch { note(""); }
  }
  function tap() {
    if (tapped) return; tapped = true;
    el.classList.add("tapped");
    if (!ready || muted()) return go(false);
    try { music.volume = 1; } catch {}
    Promise.resolve(music.play()).catch(() => {}); // straight away, inside the tap
    const t0 = performance.now(); let jumping = false, timer = 0;
    const stop = () => { clearTimeout(timer); music.removeEventListener?.("playbackStateDidChange", wait); };
    function wait() { // the pictures start the moment the song is really playing at the start point
      clearTimeout(timer);
      if (!el || running) return stop();
      if (music.isPlaying && !jumping) {
        // where it was queued? (MusicKit may round the time it reports, so near enough counts)
        if (Math.abs((music.currentPlaybackTime || 0) - START) < 1.2) { stop(); return go(true); }
        jumping = true; try { music.volume = 0; } catch {} // it began from the top: move it there, quietly
        Promise.resolve(music.seekToTime(START)).catch(() => {}).finally(() => { jumping = false; try { music.volume = 1; } catch {} wait(); });
      }
      if (performance.now() - t0 > 3500) { stop(); giveUp(); return go(false); } // too slow: run it silently rather than out of time
      timer = setTimeout(wait, 15);
    }
    music.addEventListener("playbackStateDidChange", wait);
    wait();
  }

  // Gave up waiting: stop it, and if it turns up late, stop it again (it would be out of time) until a game uses the player
  let unhush = () => {};
  function giveUp() {
    stopMusic(true);
    const h = () => { if (music.isPlaying && !ours) try { music.pause(); } catch {} };
    music.addEventListener("playbackStateDidChange", h);
    const t = setTimeout(() => unhush(), 20000);
    unhush = () => { clearTimeout(t); music.removeEventListener?.("playbackStateDidChange", h); unhush = () => {}; };
  }

  // ---------- the intro itself ----------
  let fine = false;
  function go(withMusic) {
    running = true; synced = withMusic; fine = false; store.set(DAY_KEY, today());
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
    if (!(ours && music?.isPlaying)) { if (muteBtn) muteBtn.hidden = true; } // the button stays while the song plays on
    else soften();
  }
  function skip() { if (!tapped) { tapped = true; stopMusic(true); } finish(); }

  // ---------- the song after the intro: it plays on (quieter) on the home screen and in the lobby, and fades when a game starts ----------
  function soften() { fade(0.6, false); }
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
    if (!music || !ours) { if (!tapped && el) prepare(); return; }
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
    unhush(); tapped = running = synced = false; ours = false;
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
    // Once a day, on the home screen or a TV picking up its lobby; never for a player joining by QR, in tests, or with reduced motion
    const force = params.has("intro"), scr = document.body.dataset.screen || "home";
    if (params.get("join") || calm() || (typeof Net !== "undefined" && Net.local && !force)) return;
    if (!force && store.get(DAY_KEY, "") === today()) return;
    if (scr !== "home" && scr !== "lobby") return;
    run();
  });
})();
