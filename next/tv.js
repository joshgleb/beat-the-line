// The TV device: runs the game, plays the music, shows everything on the big screen.
window.TV = (() => {
  const { $, store, esc, shuffle, sleep, show, norm, judge, pickHit, contextHits, fetchLyrics, findVideo, checkVideo, tone, audio, thunder, keepAwake } = BTL;
  const APPLE = !!window.BTL_APPLE; // the Apple Music beta (beta/ folder) shares all of this code
  const REPORT_KEY = "btl-reports", CACHE_KEY = APPLE ? "btl-am-cache-v1" : "btl-cache-v1", NUDGE_KEY = "btl-nudge-v1", KEY_KEY = "btl-ytkey", PREF_KEY = "btl-prefs", TVNAME_KEY = "btl-tvname";
  const MIN_COUNTDOWN = 10;

  const prefs = store.get(PREF_KEY, { rounds: 10, lead: 45, level: 1, v: 2 });
  if (!prefs.level) prefs.level = 1;
  if (!prefs.mode) prefs.mode = "adults";
  if (!prefs.answer) prefs.answer = "type";
  if (!prefs.cat) prefs.cat = "main";
  if (!prefs.v) { if (prefs.lead === 30) prefs.lead = 45; prefs.v = 2; store.set(PREF_KEY, prefs); } // longer listening by default
  const players = new Map(); // id -> {id, name, score, conn, online}
  let game = null, code = "", hosting = false;
  let yt = null, ytReady = false, loop = 0, fader = 0, answerTimer = 0, loadAbort = null, seq = []; // seq: the reveal and podium build-ups

  // ---------- lobby ----------
  function open(mode) {
    if (mode) { prefs.mode = mode; store.set(PREF_KEY, prefs); }
    show("lobby");
    keepAwake();
    $("roundCount").value = String(prefs.rounds);
    $("lead").value = String(prefs.lead);
    $("level").value = String(prefs.level);
    $("mode").value = prefs.mode; $("answerMode").value = prefs.answer; $("cat").value = prefs.cat; modeUi();
    keyStatus(); renderReports();
    if (APPLE) loadApple(); else loadYouTube();
    if (!game) setupFirst();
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
            if (me) { me.conn = conn; me.online = true; me.name = name; me.avatar = ART.isValid(m.avatar) || ""; }
            else { me = { id: String(m.cid || Math.random()), name: uniqueName(name), avatar: ART.isValid(m.avatar) || "", score: 0, conn, online: true, prop: 0, photo: null }; players.set(me.id, me); }
            if ("prop" in m) me.prop = LOOK.slot(m.prop);
            if ("badge" in m) me.badge = LOOK.badgeSlot(m.badge);
            if ("win" in m) me.win = LOOK.okWin(m.win);
            if (LOOK.okPhoto(m.photo)) me.photo = m.photo;
            me.ready = m.ready ?? true; // finished their look (an older phone doesn't say: counts as ready)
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
    const t = themeName(), fresh = renderPlayers.seen || (renderPlayers.seen = new Set());
    $("lobbyPlayers").innerHTML = list.map(p => `<li data-pid="${esc(p.id)}" class="${p.online || p.id === "tv" ? "" : "off"} ${fresh.has(p.id) ? "" : "joined"} ${p.ready === false ? "picking" : ""}">${LOOK.card({ ...p, name: p.name + (p.id === "tv" ? " (here)" : "") }, t, "on-stage")}<button data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button></li>`).join("");
    list.forEach(p => fresh.add(p.id));
    $("noPlayers").hidden = list.length > 0;
    $("tvPlayForm").parentElement.classList.toggle("tv-in", players.has("tv"));
    renderMini();
  }
  $("lobbyPlayers").addEventListener("click", e => {
    if (!e.target.dataset.id && e.target.closest('[data-pid="tv"]')) { hostFirst = !hostHasLook(); const p = players.get("tv"); if (p) { p.ready = false; renderPlayers(); } return hostLook(hostFirst ? "chars" : "edit"); } // tap your own picture to change your look
    const id = e.target.dataset.id; if (!id) return;
    const p = players.get(id); p?.conn?.send({ t: "kicked" }); players.delete(id); renderPlayers();
  });
  $("tvName").value = store.get(TVNAME_KEY, "");
  // ---------- the host's own look (when this device is also a player): same camera, props and characters as guests ----------
  let hostPhoto = LOOK.okPhoto(store.get("btl-tvphoto", "")) ? store.get("btl-tvphoto", "") : null;
  let hostProp = LOOK.slot(store.get("btl-tvprop", 0)), hostStream = null, hostBadge = null, hostWin = LOOK.okWin(store.get("btl-tvwin", null)), hostBack = "edit", hostNext = "edit", hostFirst = false;
  // Like a guest's phone: a new player picks a character (step 1), then its victory song (step 2)
  store.set("btl-tvbadge", null); // badges (icons instead of a character) are gone: a character or a photo
  const hostHasLook = () => !!hostPhoto || (store.get("btl-tvchar", false) && !!ART.isValid(tvAvatar));
  const hostSongs = (back, next) => { hostBack = back; hostNext = next; hostLook("songs"); };
  function hostLook(mode) {
    const box = $("tvLook"), me = players.get("tv");
    if (!mode) { box.hidden = true; stopHostCam(); const c = box.closest(".card"); if (c) c.scrollTop = 0; return; } // the lineup back in view, title and all
    if (mode !== "cam") stopHostCam();
    if (mode === "edit" || mode === "ready") hostFirst = false;
    box.hidden = false; box.dataset.mode = mode; box.dataset.first = hostHasLook() ? "" : "1";
    const t = themeName(), look = { name: me?.name || $("tvName").value.trim() || "Host", avatar: tvAvatar, prop: hostProp, photo: hostPhoto, badge: hostBadge, win: hostWin };
    const step = hostFirst ? { chars: 1, songs: 2 }[mode] : 0;
    $("tvLookTitle").innerHTML = (step ? `<small class="look-step">Step ${step} of 2</small>` : "") + { edit: "Your look", cam: "Put your face in the oval", chars: "Pick your character", songs: "Pick your victory song" }[mode];
    $("tvLookWin").innerHTML = LOOK.winLabel(look);
    if (mode === "songs") $("tvLookWins").innerHTML = LOOK.winRow(look);
    $("tvLookPreview").innerHTML = LOOK.card(look, t, "phone-card", false);
    $("tvLookCamProp").innerHTML = LOOK.propSvg(t, hostProp);
    $("tvLookProps").innerHTML = LOOK.propRow(t, hostProp);
    $("tvLookPhoto").textContent = hostPhoto ? "Retake photo" : "Take my photo";
    box.dataset.kind = hostPhoto ? "photo" : hostBadge !== null ? "badge" : "char"; // characters are painted as they are: no props
    if (mode === "chars") ART.picker($("tvLookChars"), hostPhoto || hostBadge !== null ? "" : tvAvatar, id => {
      tvAvatar = id; store.set("btl-tvavatar", id); store.set("btl-tvchar", true); hostPhoto = null; store.set("btl-tvphoto", ""); hostBadge = null; store.set("btl-tvbadge", null); saveHost();
      setTimeout(() => hostSongs("chars", "edit"), 220);
    });
  }
  function saveHost() { const p = players.get("tv"); if (p) { p.avatar = tvAvatar; p.photo = hostPhoto; p.prop = hostProp; p.badge = hostBadge; p.win = hostWin; renderPlayers(); broadcast(); } }
  function stopHostCam() { hostStream?.getTracks().forEach(t => t.stop()); hostStream = null; }
  $("tvLookProps").addEventListener("click", e => {
    const b = e.target.closest("[data-prop]"); if (!b) return;
    hostProp = +b.dataset.prop; store.set("btl-tvprop", hostProp); saveHost(); hostLook($("tvLook").dataset.mode);
  });
  $("tvLookPhoto").addEventListener("click", async () => {
    try { hostStream = await LOOK.startCam($("tvLookVideo")); $("tvLookMsg").textContent = ""; hostLook("cam"); }
    catch { $("tvLookMsg").textContent = "The camera didn't open. Allow camera access for this site, or pick a character instead."; }
  });
  $("tvLookSnap").addEventListener("click", () => {
    const shot = LOOK.snap($("tvLookVideo")); if (!shot) return;
    hostPhoto = shot; store.set("btl-tvphoto", shot); hostBadge = null; store.set("btl-tvbadge", null); tone(1400, 0.05, "sine", 0.1); saveHost(); hostSongs("edit", "edit");
  });
  $("tvLookChar").addEventListener("click", () => hostLook("chars"));
  $("tvLookWin").addEventListener("click", () => { const m = $("tvLook").dataset.mode || "edit"; hostSongs(m, m); });
  $("tvLookWins").addEventListener("click", e => {
    const b = e.target.closest("[data-win]"); if (!b) return;
    hostWin = LOOK.okWin(b.dataset.win); store.set("btl-tvwin", hostWin); saveHost(); hostLook(hostNext);
  });
  $("tvLookCancel").addEventListener("click", () => hostLook($("tvLook").dataset.mode === "songs" ? hostBack : hostHasLook() ? "edit" : "chars"));
  $("tvLookDone").addEventListener("click", () => { const p = players.get("tv"); if (p) p.ready = true; hostLook(null); renderPlayers(); });
  let tvAvatar = ART.isValid(store.get("btl-tvavatar", "")) || ""; // nothing picked for you

  $("tvPlayForm").addEventListener("submit", e => {
    e.preventDefault();
    const n = $("tvName").value.trim(); if (!n) return;
    store.set(TVNAME_KEY, n);
    const p = players.get("tv");
    const fresh = !p;
    if (p) p.name = n; else players.set("tv", { id: "tv", name: uniqueName(n), avatar: tvAvatar, score: 0, conn: null, online: true, prop: hostProp, photo: hostPhoto, badge: hostBadge, win: hostWin, ready: false });
    renderPlayers(); broadcast();
    if (fresh) { hostFirst = !hostHasLook(); players.get("tv").ready = false; hostLook(hostFirst ? "chars" : "edit"); } // just like guests: make your look, then "I'm ready"
  });

  const savePrefs = () => { prefs.rounds = +$("roundCount").value; prefs.lead = +$("lead").value; prefs.level = +$("level").value;
    prefs.mode = $("mode").value; prefs.answer = $("answerMode").value; prefs.cat = $("cat").value; store.set(PREF_KEY, prefs); modeUi(); };
  // Kids games are always multiple choice and use their own songs, so level and answer style don't apply.
  const catShort = () => ({ main: prefs.mode === "kids" ? "Disney & pop" : "90s pop", club: "2000s club", eighties: "80s", rock: "Classic rock", screen: "TV & movies", country: "Country", hiphop: "Hip-hop & R&B", punk: "Pop-punk", onehit: "One-hit wonders", toons: "Cartoon classics", kidspop: "Clean pop", cartoons: "Cartoons", xmas: "Christmas" })[prefs.cat] || "";
  function modeUi() {
    const kids = prefs.mode === "kids";
    $("answerField").hidden = kids;
    $("catMain").textContent = kids ? "Disney, Pixar and pop hits" : "90s pop";
    document.querySelectorAll("#cat .grown").forEach(o => { o.hidden = kids; o.disabled = kids; });
    document.querySelectorAll("#cat .kidsonly").forEach(o => { o.hidden = !kids; o.disabled = !kids; });
    // a category this copy doesn't offer (the new ones are in the Apple copy only), or not for this group: back to the first
    const offered = [...$("cat").options].some(o => o.value === prefs.cat && !o.disabled);
    if (!offered || (kids && !["main", "kidspop", "cartoons", "xmas"].includes(prefs.cat))) { prefs.cat = "main"; $("cat").value = "main"; store.set(PREF_KEY, prefs); }
    $("levelField").hidden = false; // every category has easy / medium / hard
    document.body.classList.toggle("kids-mode", kids);
    const wasKids = ART.kids(); ART.setKids(kids);
    const was = document.body.dataset.theme;
    document.body.dataset.theme = themeName();
    if ((was && was !== themeName()) || wasKids !== kids) { renderPlayers(); broadcast(); } // everyone's frame (and a selfie's or badge's prop) switch to the new category; characters stay the same people (kid versions in a Kids game)
    const label = id => $(id).selectedOptions[0]?.text || "";
    $("setSummary").textContent = [kids && "Kids", catShort() || label("cat"), !$("levelField").hidden && label("level").split(":")[0], !kids && prefs.answer === "mc" && "Choices", prefs.rounds + " rounds"].filter(Boolean).join(" · ");
  }
  // On a sideways phone / TV the settings live in a pop-up, so the QR code and players can be big.
  $("setBtn").addEventListener("click", () => document.body.classList.add("set-open"));
  $("setDone").addEventListener("click", () => { document.body.classList.remove("set-open", "setup-first"); $("setDone").textContent = "Done"; });
  // Pick the category before anyone joins, so everyone's photo is dressed for it from the start.
  function setupFirst() {
    if (!matchMedia("(orientation:landscape) and (max-height:620px)").matches) return; // upright: settings are on the page already
    document.body.classList.add("set-open", "setup-first");
    $("setDone").textContent = "Open the lobby";
  }
  // Each category has its own colours (90s neon, Christmas, club, 80s, rock, movie night, kids, cartoons...).
  const themeName = () => prefs.mode === "kids" ? (prefs.cat === "xmas" ? "xmas" : ["kidspop", "cartoons"].includes(prefs.cat) ? prefs.cat : "kids") : prefs.cat;
  $("mode").addEventListener("change", savePrefs);
  $("answerMode").addEventListener("change", savePrefs);
  $("cat").addEventListener("change", savePrefs);
  $("level").addEventListener("change", savePrefs);
  $("roundCount").addEventListener("change", savePrefs);
  $("lead").addEventListener("change", savePrefs);
  function amStatus() { // Apple Music beta: sign-in status in Settings
    if (!APPLE) return;
    const ok = AM.signedIn();
    $("amAuthStatus").textContent = ok ? "Signed in to Apple Music ✓" : "Not signed in yet. You'll be asked when you start a game.";
    $("amSignIn").hidden = ok;
  }
  if (APPLE) {
    document.body.classList.add("apple");
    $("amAuthBox").hidden = false; $("keyBox").hidden = true;
    $("amSignIn").addEventListener("click", async () => { try { await AM.signIn(); } catch {} amStatus(); });
  }
  function keyStatus() {
    const has = !!store.get(KEY_KEY, "");
    $("keyStatus").textContent = has ? "YouTube key saved on this device ✓" : "No key saved yet.";
    $("keyBox").classList.toggle("saved", has); // tuck the key box away once it's done
    if (!has) document.body.classList.add("set-open"); // the key is needed first, so show it
  }
  $("changeKey").addEventListener("click", () => { $("keyBox").classList.remove("saved"); $("ytKey").focus(); });
  $("saveKey").addEventListener("click", () => { const k = $("ytKey").value.trim(); if (k) { store.set(KEY_KEY, k); $("ytKey").value = ""; } keyStatus(); });

  // ---------- preparing a game ----------
  const skip = (song, why) => console.info("skipped", song.id, why);
  async function prepare() {
    savePrefs();
    const key = store.get(KEY_KEY, "");
    // Demo: the person holding the device always plays, even if they forgot to tap Join.
    if (window.BTL_DEMO && !players.has("tv")) { if (!$("tvName").value.trim()) $("tvName").value = "You"; $("tvPlayForm").requestSubmit(); }
    if (!players.size) { $("setupMsg").textContent = "No players yet: tap Join or scan the code."; return; }
    if (APPLE) { // full songs need you signed in to Apple Music (otherwise Apple only plays 30-second previews)
      try { if (!(await AM.signIn())) throw 0; } catch { $("setupMsg").textContent = "Sign in to Apple Music to play full songs. If the sign-in window didn't open, open this page in Safari and try again."; amStatus(); return; }
      amStatus();
    } else if (!key && !window.BTL_DEMO) { $("setupMsg").textContent = "Add your YouTube key first."; document.body.classList.add("set-open"); return; }
    $("setupMsg").textContent = "";
    keepAwake();
    document.body.classList.remove("set-open");
    show("loading");
    const want = prefs.rounds, cache = store.get(CACHE_KEY, {}), rounds = [];
    loadAbort = new AbortController();
    let problem = "", noSearch = false;
    const used = new Set();
    const kids = prefs.mode === "kids";
    const xmas = prefs.cat === "xmas", other = !kids && CATS[prefs.cat];
    const pool = xmas ? window.XMAS_SONGS : other ? other() : kids ? (prefs.cat === "kidspop" ? window.KIDSPOP_SONGS : prefs.cat === "cartoons" ? window.CARTOON_SONGS : window.KIDS_SONGS) : window.SONGS;
    for (const song of pickOrder(pool, prefs.level)) {
      if (rounds.length >= want) break;
      if (used.has(song.title)) continue; // one question per song per game
      if (reportedIds().has(song.id)) continue; // reported as broken on this device
      $("loadText").textContent = `${rounds.length} of ${want} songs ready`;
      $("loadBar").style.width = (rounds.length / want * 100) + "%";
      try {
        let c = cache[song.id];
        if (window.BTL_DEMO) c = demoRound(song);
        else if (!c || c.a !== song.a || (!c.fail && !c.dur) || (c.fail && Date.now() - (c.when || 0) > 14 * 864e5)) {
          // (saves from before the video length check are checked again; songs that failed are retried after two weeks)
          if (noSearch && !cache["v:" + song.title + "|" + song.artist] && !window.VIDEOS?.[song.title + "|" + song.artist]) { skip(song, "search limit used up"); continue; }
          await sleep(350); // pace lookups so the lyrics site doesn't turn us away
          // Apple: every synced-lyrics version, so the one timed to Apple's recording can be picked below.
          const opts = APPLE ? (await BTL.lyricOptions(song, loadAbort.signal)).filter(o => pickHit(contextHits(o.lines, song, o.hits), prefs.lead, MIN_COUNTDOWN)) : null;
          let ly = APPLE ? opts[0] || null : await fetchLyrics(song, loadAbort.signal);
          if (!ly) { cache[song.id] = { a: song.a, fail: true, when: Date.now() }; skip(song, "no lyrics match"); continue; }
          // Check the countdown works before spending one of the day's YouTube searches on it.
          if (!pickHit(contextHits(ly.lines, song, ly.hits), prefs.lead, MIN_COUNTDOWN)) { skip(song, "line too early"); continue; }
          const vkey = "v:" + song.title + "|" + song.artist; // every question about a song shares one video
          const nokey = "nv:" + song.title + "|" + song.artist;
          const ready = window.VIDEOS?.[song.title + "|" + song.artist]; // checked ahead of time: no search needed
          if (ready) cache["ok:" + ready] = 1;
          if (!ready && cache[nokey] && Date.now() - cache[nokey] < 14 * 864e5) { skip(song, "no good video (remembered)"); continue; }
          const known = ready || cache[vkey] || allSongs().filter(s => s.title === song.title && s.artist === song.artist).map(s => cache[s.id]?.videoId).find(Boolean);
          let vid = null;
          // A video found before: confirm it is the right recording with a cheap lookup instead of a new search.
          const fits = d => APPLE && d ? opts.filter(o => Math.abs(o.duration - d) <= 4).sort((a, b) => Math.abs(a.duration - d) - Math.abs(b.duration - d))[0] : null;
          if (APPLE && known && fits(cache["dur:" + known])) vid = { id: known, dur: cache["dur:" + known] };
          else if (!APPLE && known && (cache["ok:" + known] || await checkVideo(known, ly.duration, key, loadAbort.signal))) vid = { id: known };
          else if (noSearch) { skip(song, "search limit used up"); continue; }
          else vid = APPLE ? await AM.search(song, opts.map(o => o.duration), loadAbort.signal) : await findVideo(song, ly.duration, key, loadAbort.signal);
          if (vid && APPLE) { ly = fits(vid.dur); if (!ly) vid = null; else cache["dur:" + vid.id] = vid.dur; } // lyrics timed to this exact recording
          if (!vid) { cache[nokey] = Date.now(); store.set(CACHE_KEY, cache); skip(song, "no matching video"); continue; }
          cache[vkey] = vid.id; cache["ok:" + vid.id] = 1; if (vid.art) cache["art:" + vid.id] = vid.art;
          c = cache[song.id] = { a: song.a, videoId: vid.id, art: cache["art:" + vid.id] || "", lines: ly.lines, i: ly.i, at: ly.at, hits: ly.hits, dur: ly.duration || 1 };
          store.set(CACHE_KEY, cache);
        }
        if (c.fail) { skip(song, "failed before"); continue; }
        if (!pickHit(contextHits(c.lines, song, c.hits || [c]), prefs.lead, MIN_COUNTDOWN)) { skip(song, "line too early"); continue; }
        if (rounds.some(x => x.videoId === c.videoId)) { skip(song, "same video"); continue; } // never the same music twice in a game
        rounds.push({ song, ...c }); used.add(song.title);
      } catch (err) {
        if (err.name === "AbortError") return;
        if (err.am === 401 || err.am === 403) { problem = "Apple Music didn't accept the game's pass. Tell Claude: it may need a new one."; break; }
        if (err.yt === "quotaExceeded") { noSearch = true; problem = "YouTube's daily search limit is used up, so only songs found in earlier games are available. New ones can be found tomorrow."; continue; }
        if (err.yt === "keyInvalid" || err.yt === "forbidden" || /API key/i.test(err.message)) { problem = "YouTube didn't accept the key. Check it was copied fully and YouTube Data API v3 is enabled."; break; }
        console.warn(song.title, err); skip(song, "error " + err.message);
        await sleep(200);
      }
    }
    store.set(CACHE_KEY, cache);
    if (rounds.length < Math.min(3, want)) { // too few for a real game: say why instead of starting a one-song game
      show("lobby");
      $("setupMsg").textContent = noSearch ? `YouTube's daily search limit is used up${rounds.length ? ` (only ${rounds.length} song${rounds.length > 1 ? "s" : ""} in this category saved)` : ""}. Try a category you've played before, or again tomorrow.`
        : problem || "Couldn't load enough songs. Check the internet connection and try again.";
      return;
    }
    players.forEach(p => { p.score = 0; p.streak = 0; });
    store.set("btl-recent", [...rounds.map(r => r.song.id), ...store.get("btl-recent", [])].slice(0, 60));
    if (prefs.level === 4) rounds.splice(0, rounds.length, ...shuffle(rounds));
    game = { rounds, kids, mc: kids || prefs.answer === "mc", idx: 0, bonusAt: bonusSlots(rounds.length), bonusDone: new Set(), trivia: pickTrivia(), note: problem || (rounds.length < want ? `Found ${rounds.length} songs this time.` : "") };
    show("round");
    setupRound();
    ensureThemes();
  }
  // Extra grown-up categories (always shuffled; no levels).
  const CATS = { club: () => window.CLUB_SONGS, eighties: () => window.EIGHTIES_SONGS, rock: () => window.ROCK_SONGS, screen: () => window.SCREEN_SONGS, country: () => window.COUNTRY_SONGS,
    hiphop: () => window.HIPHOP_SONGS, punk: () => window.PUNK_SONGS, onehit: () => window.ONEHIT_SONGS, toons: () => window.TOON_SONGS };
  const allSongs = () => [window.SONGS, window.KIDS_SONGS, window.XMAS_SONGS, ...Object.values(CATS).map(f => f())].flat().filter(Boolean);
  // Every category has levels. Easy: hooks first, then medium. Medium: medium, then a mix. Hard: deep cuts, then medium.
  // (Small categories top up from the next level so a game always has enough songs.)
  function pickOrder(list, level) {
    const recent = new Set(store.get("btl-recent", [])); // songs from the last few games go to the back of the line
    const by = n => { const l = shuffle(list.filter(s => (s.lv || 2) === n)); return [...l.filter(s => !recent.has(s.id)), ...l.filter(s => recent.has(s.id))]; };
    if (level === 1) return [...by(1), ...by(2), ...by(3)];
    if (level === 3) return [...by(3), ...by(2), ...by(1)];
    if (level === 4) { // Mixtape: an even mix of all three, shuffled after loading
      const lists = [by(1), by(2), by(3)], out = [];
      while (lists.some(l => l.length)) lists.forEach(l => l.length && out.push(l.pop()));
      return out;
    }
    return [...by(2), ...shuffle([...by(1), ...by(3)])];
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
        events: { onReady: () => { ytReady = true; }, onStateChange: e => { if (e.data === 1) musicStarted(); }, onError },
      });
    };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
    yt = "loading";
  }
  function loadApple() {
    if (yt || window.BTL_DEMO) return;
    yt = "loading";
    AM.load().then(() => { yt = AM.player(onError); ytReady = true; amStatus(); })
      .catch(() => { yt = null; $("setupMsg").textContent = "Apple Music didn't load. Check the internet, then close and reopen the app."; });
  }
  if (APPLE) { $("playerWrap").addEventListener("click", startMusic); $("tapStart").addEventListener("click", startMusic); }
  function setPlayer(p) { yt = p; ytReady = true; } // used by preview mode
  const Y = () => (ytReady && typeof yt === "object" ? yt : null);
  function onError() {
    if (!game) return;
    if (game.phase === "end") { // the victory song wouldn't play: forget it and keep the winner screen (no "next round" here)
      const cache = store.get(CACHE_KEY, {}); if (game.victory) { delete cache[game.victory]; delete cache["win:" + game.victory]; store.set(CACHE_KEY, cache); }
      document.body.classList.remove("need-tap"); clearTimeout(playCheck); nowPlaying(null); return;
    }
    const r = game.rounds[game.idx];
    if (r) { const cache = store.get(CACHE_KEY, {}); delete cache[r.song.id]; store.set(CACHE_KEY, cache); }
    stopAll();
    $("songInfo").textContent = APPLE ? "That song wouldn't play. Skipping…" : "That video wouldn't play. Skipping…";
    setTimeout(nextRound, 1500);
  }
  // ---------- did the music start? ----------
  // A song can take a few seconds to load (Apple Music especially): while the player says it's loading, keep waiting
  // (up to ~15s). Only when it has stopped without playing (the phone wanted a tap) ask for one.
  let playCheck = 0;
  function checkPlaying(tries = 0) {
    clearTimeout(playCheck);
    playCheck = setTimeout(() => {
      const y = Y(), ph = game?.phase; if (!y || (ph !== "live" && ph !== "end")) return;
      const st = y.getPlayerState();
      if (st === 1) return musicStarted();
      if (st === 3 && tries < 6) return checkPlaying(tries + 1);
      needTap();
    }, tries ? 2000 : 2500);
  }
  function needTap() {
    if (game?.phase === "end") { if (game.tapAsked) return; game.tapAsked = true; } // the winner screen asks once, then its buttons are free
    if (APPLE) { // any tap can start Apple Music: a clear button, not a giant player
      $("tapStartText").textContent = game?.phase === "end" ? "▶ Tap anywhere for the victory song" : "▶ Tap anywhere to start the music";
      document.body.classList.add("need-tap");
    } else { // YouTube only starts from a tap on the video itself
      $("tapHint").textContent = game?.phase === "end" ? "Tap the video for the victory song" : "Tap the video to start the music";
      $("tapHint").hidden = false; $("playerWrap").classList.add("big");
    }
  }
  function musicStarted() {
    $("tapHint").hidden = true; $("playerWrap").classList.remove("big"); document.body.classList.remove("need-tap");
    if ($("songInfo").textContent === "Starting the music…") $("songInfo").textContent = "";
  }
  function startMusic() { // a tap: start the music, at the round's start point
    const y = Y(); if (!y || !game) return;
    if (y.getPlayerState() === 1) return musicStarted();
    if (game.phase === "live") y.seekTo(cur().start, true);
    y.playVideo(true); document.body.classList.remove("need-tap");
    checkPlaying();
  }
  // The song's position for the countdown: never before the start point (while it loads, or if it began from the top)
  const songTime = r => Math.max(r.start, Y()?.getCurrentTime?.() || r.start);

  // ---------- a round ----------
  const nudge = r => store.get(NUDGE_KEY, {})[r.song.id] || 0;
  const deadline = r => r.at + nudge(r);
  const cur = () => game.rounds[game.idx];

  function panel(name) { for (const id of ["ready", "live", "reveal", "chat", "bonus"]) $(id).hidden = id !== name; }

  const isDouble = () => game.rounds.length > 1 && game.idx === game.rounds.length - 1;
  const WIN = 500, SPEED = 500, WRONG = -250;

  // TV & movie hits, kids' Disney songs and the cartoon theme songs (kids' and grown-ups'): the film or show the song is
  // from, with its soundtrack's cover, up front.
  const filmOf = s => s && (["screen", "cartoons", "toons"].includes(prefs.cat) || (prefs.mode === "kids" && prefs.cat !== "kidspop")) ? window.FILM_FROM?.[s.title.toLowerCase().replace(/[^a-z0-9]/g, "")] || null : null;
  function showFilm(el, s, size) {
    const f = filmOf(s);
    el.hidden = !f;
    el.innerHTML = !f ? "" : (f.art ? `<img src="${esc(f.art.replace("{w}", size).replace("{h}", size))}" alt="">` : "") +
      `<span><small>${f.kind === "tv" ? "From the TV show" : f.kind === "cartoon" ? "From the cartoon" : "From the movie"}</small><b>${esc(f.from)}</b></span>`;
    return !!f;
  }

  // The final round's card: Apple's 30-second preview of "The Final Countdown", played by the browser itself (never by
  // MusicKit, which has the round's song waiting), faded out as the round starts. Without it, a drum roll made in code.
  const FINAL = { id: "196480329", song: { title: "The Final Countdown", artist: "Europe" }, lengths: [310] };
  let finalBuf = null, finalSrc = null, finalGain = null, finalLoading = null;
  function loadFinal() {
    if (!APPLE || finalBuf || finalLoading || !window.AM?.previewUrl) return;
    finalLoading = (async () => {
      try {
        const url = await window.AM.previewUrl(FINAL.id, FINAL.song, FINAL.lengths); if (!url) return;
        const res = await fetch(url); if (!res.ok) return;
        const data = await res.arrayBuffer();
        finalBuf = await new Promise((ok, no) => { const d = audio().decodeAudioData(data, ok, no); d?.catch?.(no); }).catch(() => null);
      } catch {}
    })();
  }
  function playFinal() {
    stopFinal(0);
    const c = audio();
    if (!finalBuf) return drumRoll();
    try {
      finalSrc = c.createBufferSource(); finalGain = c.createGain();
      finalSrc.buffer = finalBuf; finalBuf = null; // played once a game: the phone gets the memory back when it stops
      finalGain.gain.setValueAtTime(0.0001, c.currentTime); finalGain.gain.exponentialRampToValueAtTime(0.75, c.currentTime + 1);
      finalSrc.connect(finalGain).connect(c.destination); finalSrc.start();
      const g = finalGain; finalSrc.onended = () => { if (finalGain === g) finalSrc = finalGain = null; };
    } catch { finalSrc = finalGain = null; }
  }
  function stopFinal(secs = 1.2) {
    if (!finalSrc) return;
    const c = audio(), s = finalSrc, g = finalGain; finalSrc = finalGain = null;
    try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(g.gain.value, c.currentTime); g.gain.linearRampToValueAtTime(0, c.currentTime + secs); s.stop(c.currentTime + secs + 0.05); } catch {}
  }
  function drumRoll() { // a snare roll that speeds up and swells, then a big chord
    try {
      const c = audio(), t0 = c.currentTime, sr = c.sampleRate;
      const hit = c.createBuffer(1, Math.floor(sr * 0.08), sr), d = hit.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
      let t = 0, k = 0;
      while (t < 2.2) {
        const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
        s.buffer = hit; f.type = "bandpass"; f.frequency.value = 1800; g.gain.value = 0.05 + 0.25 * (t / 2.2);
        s.connect(f).connect(g).connect(c.destination); s.start(t0 + t);
        t += Math.max(0.035, 0.14 - k++ * 0.006);
      }
      [262, 330, 392, 523].forEach(f => setTimeout(() => tone(f, 0.9, "triangle", 0.12), 2250));
    } catch {}
  }

  function setupRound() {
    stopAll();
    const r = cur();
    Object.assign(game, { phase: "ready", answers: new Map(), fastest: null, prevRank: rankMap() });
    document.body.classList.remove("revealing", "playing", "incoming", "chatting", "bonusing"); nowPlaying(null);
    $("roundNo").textContent = `Round ${game.idx + 1} of ${game.rounds.length}` + (isDouble() ? " · Double points!" : "");
    $("songInfo").textContent = game.note || ""; game.note = "";
    if (APPLE) { // the round card: the round's number big, the category above it; the last round in gold
      $("ready").classList.add("carded");
      $("readyKicker").textContent = isDouble() ? "Up next · double points" : "Up next · " + (catShort() || "Get ready");
      $("readySong").innerHTML = isDouble() ? '<b class="rc-n">Final round</b>' : `<b class="rc-n">Round ${game.idx + 1}</b><span class="rc-of">of ${game.rounds.length}</span>`;
      replay($("ready"), "stamp");
    } else $("readySong").textContent = isDouble() ? "Final round · double points!" : "Get ready…";
    $("ready").classList.toggle("has-film", showFilm($("readyFilm"), r.song, 440));
    panel("ready");
    Object.assign(r, pickHit(contextHits(r.lines, r.song, r.hits || [{ i: r.i, at: r.at }]), prefs.lead, MIN_COUNTDOWN) || {}); // varies where in the song the line comes
    r.start = prefs.lead ? Math.max(0, deadline(r) - prefs.lead) : 0;
    r.choices = game.mc ? shuffle([r.song.a, ...(r.song.c || [])]) : null;
    document.body.classList.toggle("mc-game", !!game.mc);
    document.body.classList.toggle("finale", isDouble()); // the last round gets the gold, prime-time look
    if (isDouble()) ensureThemes(); // a second try at any victory song not found when the game started
    if (game.idx === game.rounds.length - 2) loadFinal();
    if (isDouble() && game.rounds.length > 1 && !game.finalCued) { game.finalCued = true; playFinal(); }
    const cued = Y()?.cueVideoById({ videoId: r.videoId, startSeconds: r.start, art: r.art });
    // Apple Music: Start round waits until the song has loaded, so the tap itself starts it (an iPhone blocks music started any later)
    const btn = $("playBtn"), round = game.idx;
    if (cued?.then) {
      btn.disabled = true; btn.textContent = "Loading the song…";
      const ok = () => { if (game?.idx === round) { btn.disabled = false; btn.textContent = "Start round"; btn.focus(); } };
      cued.then(ok, ok); setTimeout(ok, 12000); // never stuck: after 12s it can be tapped anyway
    } else { btn.disabled = false; btn.textContent = "Start round"; }
    renderMini(); updateTvAnswer(); broadcast();
    btn.focus();
  }

  function startRound() {
    if (game?.phase !== "ready") return;
    const y = Y(), r = cur();
    if (!y) { $("songInfo").textContent = "Music player still loading…"; return; }
    game.phase = "live";
    stopFinal();
    panel("live");
    $("songInfo").textContent = "";
    $("question").textContent = r.song.q;
    $("live").classList.toggle("has-film", showFilm($("liveFilm"), r.song, 240));
    nowPlaying("Now playing", r.song);
    document.body.classList.add("playing"); lastTick = -1; lyricKey = ""; lastRing = -1; fixAt = 0;
    y.setVolume(100); y.unMute?.(); y.seekTo(r.start, true); y.playVideo();
    if (y.getPlayerState() !== 1) $("songInfo").textContent = "Starting the music…";
    checkPlaying();
    updateTvAnswer(); renderMini(); broadcast();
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

  let lastSent = -1, lastTick = -1, lyricKey = "", chatTimer = 0, lastRing = -1, lastSecs = -1, fixAt = 0;
  function tick() {
    if (game?.phase !== "live") return;
    const r = cur(), y = Y(), raw = y?.getCurrentTime?.() || 0;
    // Safety net: playing well before the start point (it began from the top) → jump to the start point.
    if (raw && raw < r.start - 3 && y.getPlayerState() === 1 && performance.now() - fixAt > 3000) { fixAt = performance.now(); y.seekTo(r.start, true); }
    const t = songTime(r), dl = deadline(r), left = dl - t;
    const pct = Math.max(0, Math.min(100, left / Math.max(dl - r.start, 1) * 100)), timer = document.querySelector("#live .timer");
    const ring = Math.round(pct * 5) / 5; // only touch the page when something visible changes
    if (ring !== lastRing) { lastRing = ring; $("timeBar").style.width = ring + "%"; timer.style.setProperty("--p", ring); }
    const shown = Math.max(0, Math.ceil(left));
    if (shown !== lastSecs) { lastSecs = shown; $("timeLeft").textContent = shown; timer.classList.toggle("hurry", left <= 5); }
    // Last 5 seconds: the screen edges pulse, the number beats, a soft tick each second.
    const incoming = left <= 5 && left > 0;
    if (document.body.classList.contains("incoming") !== incoming) {
      document.body.classList.toggle("incoming", incoming);
      $("songInfo").textContent = incoming ? "Here it comes…" : "";
      $("songInfo").classList.toggle("here", incoming);
    }
    const whole = Math.ceil(left);
    if (incoming && whole !== lastTick) { lastTick = whole; tone(whole === 1 ? 990 : 740, 0.06, "sine", 0.1); }
    let c = -1;
    for (let i = 0; i < r.lines.length && r.lines[i].t <= t; i++) c = i;
    // Karaoke: the words of the current line light up as they're sung (spread evenly across the line).
    const next = r.lines[c + 1]?.t ?? (c >= 0 ? r.lines[c].t + 4 : 0);
    const frac = c < 0 ? 0 : Math.max(0, Math.min(1, (t - r.lines[c].t) / Math.max(next - r.lines[c].t, 0.5)));
    const words = c < 0 ? [] : r.lines[c].text.split(/\s+/).filter(Boolean);
    const sung = c === r.i ? 0 : Math.ceil(words.length * Math.min(1, frac * 1.15));
    const key = c + ":" + sung;
    if (key !== lyricKey) {
      lyricKey = key;
      const line = i => i < 0 ? "" : lyricHtml(r.lines[i].text, i === r.i, r, true);
      $("lyricPrev").innerHTML = line(c - 1);
      $("lyricNow").innerHTML = c < 0 ? "" : c === r.i ? line(c) : words.map((w, k) => `<span class="w${k < sung ? " sung" : ""}">${esc(w)}</span>`).join(" ");
    }
    const secs = Math.max(0, Math.ceil(left));
    if (secs !== lastSent) { lastSent = secs; broadcast({ left: secs }); }
    if (left <= 0) return reveal();
    loop = requestAnimationFrame(tick);
  }

  // ---------- answers: everyone gets one, locked in until the reveal ----------
  function onPlayerMsg(p, m) {
    if (m.t === "answer") answer(p, m.text);
    else if (m.t === "bet") placeBet(p, m.amount);
    else if (m.t === "pick") pickBonus(p, m.text);
    else if (m.t === "avatar" && (!game || game.phase === "end")) { p.avatar = ART.isValid(m.avatar) || ""; p.photo = null; p.badge = null; renderPlayers(); broadcast(); } // new character between games
    else if (m.t === "look") { // a selfie and/or a prop (photo is shrunk on the phone; kept only for this game, on this device)
      if ("photo" in m) p.photo = LOOK.okPhoto(m.photo) ? m.photo : null;
      if ("prop" in m) p.prop = LOOK.slot(m.prop);
      if ("badge" in m) p.badge = LOOK.badgeSlot(m.badge);
      if ("win" in m) p.win = LOOK.okWin(m.win);
      if ("ready" in m) p.ready = !!m.ready;
      renderPlayers(); broadcast(); if (game) renderMini();
    }
  }
  const pointsFor = a => (a.ok ? WIN + a.bonus : a.miss) * (a.double ? 2 : 1); // kids lose nothing for a wrong answer
  function answer(p, text) {
    text = String(text || "").trim().slice(0, 60);
    if (game?.phase !== "live" || game.answers.has(p.id) || !text) return;
    const r = cur(), t = songTime(r), dl = deadline(r);
    const frac = Math.max(0, Math.min(1, (dl - t) / Math.max(dl - r.start, 1)));
    if (r.choices && !r.choices.includes(text)) return;
    const ok = r.choices ? text === r.song.a : judge(text, r.song);
    const a = { id: p.id, name: p.name, text, ok, bonus: Math.round(SPEED * frac), left: Math.max(0, dl - t), double: isDouble(), miss: game.kids ? 0 : WRONG };
    game.answers.set(p.id, a);
    tone(520, .08, "sine", .15); // a soft "locked in" blip
    updateTvAnswer(); renderMini(); broadcast();
  }

  $("tvChoices").addEventListener("click", e => {
    const b = e.target.closest("[data-choice]"), p = players.get("tv");
    if (b && !b.disabled && p) answer(p, b.dataset.choice);
  });
  $("tvAnswer").addEventListener("submit", e => {
    e.preventDefault();
    const p = players.get("tv"); if (!p) return;
    answer(p, $("tvAnswerText").value); $("tvAnswerText").value = ""; $("tvAnswerText").blur();
  });
  function updateTvAnswer() {
    const p = players.get("tv"), live = game?.phase === "live", done = live && game.answers.has("tv");
    const r = game && game.rounds[game.idx], mc = live && r?.choices;
    $("tvAnswer").hidden = !(p && live && !done) || !!mc;
    $("tvChoices").hidden = !mc;
    if (mc) {
      const key = game.idx + (p && !done ? "tap" : "show");
      if ($("tvChoices").dataset.key !== key) {
        $("tvChoices").dataset.key = key;
        // Everyone can read the choices on the TV; the TV's own player taps them (no highlight, so the pick stays secret).
        $("tvChoices").innerHTML = r.choices.map((c, i) => `<button type="button" class="ch ch${i}" ${p && !done ? "" : "disabled"} data-choice="${esc(c)}"><i>${"ABCD"[i]}</i>${esc(c)}</button>`).join("");
      }
    }
    $("tvOut").hidden = true; // folded into the one status line below to save room
    const n = game?.answers?.size || 0;
    $("lockCount").textContent = live ? (n ? (p && done ? "You're locked in ✓ · " : "") + `${n} of ${players.size} locked in` : (game.mc ? "Pick your answer. One try each." : "Answer on your phone. One try each.")) : "";
  }

  // ---------- reveal: answers, points, leaderboard; the song keeps playing ----------
  function reveal() {
    const r = cur();
    cancelAnimationFrame(loop);
    game.phase = "reveal";
    game.before = new Map([...players.values()].map(p => [p.id, p.score])); // for the build-up: everyone starts on last round's total
    for (const a of game.answers.values()) { a.pts = pointsFor(a); const p = players.get(a.id); if (p) p.score += a.pts; }
    for (const p of players.values()) { p.prevStreak = p.streak || 0; p.streak = game.answers.get(p.id)?.ok ? p.prevStreak + 1 : 0; }
    pickFastest();
    panel("reveal"); updateTvAnswer();
    document.body.classList.remove("playing", "incoming"); $("songInfo").classList.remove("here"); $("songInfo").textContent = "";
    document.body.classList.add("revealing"); nowPlaying(null);
    $("answerBig").classList.remove("tu", "pop"); $("answerBig").style.minHeight = ""; $("answerBig").textContent = r.song.a; fitAnswer();
    const full = r.lines[r.i].text;
    $("answerLine").innerHTML = (norm(full) === norm(r.song.a) ? "" : "“" + lyricHtml(full, true, r, false) + "” · ") + esc(`${r.song.title} · ${r.song.artist}`);
    document.querySelector(".fix").open = false;
    $("reportMsg").textContent = reportedIds().has(r.song.id) ? "You've reported this question." : "";
    $("musicBtn").textContent = $("chatMusic").textContent = "Pause music"; document.body.classList.remove("paused");
    renderResults(); showNudge(r); renderMini(); buildUp(); broadcast();
    $("nextBtn").focus();
    const hot = ranked().filter(p => p.streak >= 3 && game.answers.get(p.id)?.ok);
    const fire = $("streakLine"); fire.innerHTML = hot.map(p => `🔥 ${esc(p.name)} is on fire: ${p.streak} in a row!`).join("<br>"); fire.hidden = !hot.length;
    // After the reveal has sunk in, the screen settles into chat mode while the song keeps playing.
    clearTimeout(chatTimer); chatTimer = setTimeout(() => { if (game?.phase === "reveal" && !document.querySelector(".fix").open) chatMode(); }, 15000);
  }
  // ---------- the reveal build-up: time's up → the answer → right and wrong, row by row → everyone slides to their new place ----------
  // About 2.5 seconds. A tap on the screen skips to the end and Next round works at any time. Phones get their result at the end, with the TV.
  const later = (ms, f) => seq.push(setTimeout(f, ms));
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const building = () => game?.phase === "reveal" && $("reveal").dataset.step !== "3";
  function buildUp() {
    seq.forEach(clearTimeout); seq = [];
    const box = $("reveal"), ans = $("answerBig"), rows = [...$("results").children];
    if (calm()) { box.dataset.step = "3"; game.hold = false; return landing(); }
    game.hold = true; box.dataset.step = "0";
    // the rows start in last round's order with last round's totals, nothing marked
    // (stacked by their real heights: the fastest player's row is a little taller)
    rows.forEach(li => li.style.transition = "none");
    const tops = rows.map(li => li.offsetTop), hs = rows.map(li => li.offsetHeight), gap = rows.length > 1 ? tops[1] - tops[0] - hs[0] : 0;
    const order = [...rows].sort((a, b) => a.dataset.o - b.dataset.o);
    let y = tops[0];
    for (const li of order) { const i = rows.indexOf(li); li.style.translate = `0 ${y - tops[i]}px`; y += hs[i] + gap; li.querySelector(".tot").textContent = li.dataset.from; }
    void box.offsetWidth; rows.forEach(li => li.style.transition = "");
    // "Time's up!" holds the answer's place, so nothing jumps when the answer lands
    const said = ans.textContent; ans.style.minHeight = ans.offsetHeight + "px"; ans.classList.add("tu"); ans.textContent = "Time's up!";
    sting();
    later(750, () => { box.dataset.step = "1"; ans.classList.remove("tu"); ans.textContent = said; replay(ans, "pop"); chord(); });
    const beat = Math.max(90, Math.min(160, 1000 / Math.max(order.length, 1)));
    later(1450, () => box.dataset.step = "2");
    order.forEach((li, k) => later(1450 + k * beat, () => {
      li.classList.add("shown");
      if (li.classList.contains("ok")) tone(784 + k * 30, 0.06, "sine", 0.08); else if (li.classList.contains("no")) tone(233, 0.09, "sine", 0.06);
    }));
    later(1450 + order.length * beat + 250, landing);
  }
  // the last step (or a skip): everyone slides into their new place, the fastest player is cheered, and the phones hear how they did
  function landing() {
    seq.forEach(clearTimeout); seq = [];
    if (game?.phase !== "reveal") return;
    const box = $("reveal"), ans = $("answerBig");
    if (ans.classList.contains("tu")) { ans.classList.remove("tu"); ans.textContent = cur().song.a; replay(ans, "pop"); }
    ans.style.minHeight = "";
    box.dataset.step = "3";
    for (const li of $("results").children) { li.classList.add("shown"); li.style.translate = ""; countTo(li.querySelector(".tot"), +li.dataset.from, +li.dataset.to); }
    replay(document.querySelector(".winrow"), "celebrate");
    if (game.fastest) { fanfare(); confetti(70); } else tone(196, 0.45);
    if (game.hold) { game.hold = false; broadcast(); }
  }
  function countTo(el, from, to, ms = 650) {
    if (!el) return;
    if (from === to || calm()) { el.textContent = to; return; }
    const t0 = performance.now();
    (function step(now) { const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); })(t0);
  }
  $("reveal").addEventListener("click", e => { if (building() && !e.target.closest("button,summary,details,a,input")) landing(); });
  function fitAnswer() { // a long answer shrinks until it fits on two lines
    const el = $("answerBig"); el.style.fontSize = "";
    for (let i = 0; i < 10; i++) {
      const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.1;
      if (el.offsetHeight <= lh * 2.3 && el.scrollWidth <= el.clientWidth + 1) break;
      el.style.fontSize = Math.round(parseFloat(cs.fontSize) * 0.88) + "px";
    }
  }
  function chatMode() {
    const r = cur(), top = ranked()[0], left = game.rounds.length - game.idx - 1;
    $("chatTitle").textContent = r.song.title; $("chatArtist").textContent = r.song.artist;
    $("chatLeader").textContent = top ? `Leader: ${top.name} · ${top.score}` : "";
    $("chatLeft").textContent = left > 1 ? `${left} rounds to go` : left === 1 ? "Last round next · double points!" : "Final results next";
    $("chatCrowd").innerHTML = ranked().map((p, i) => `<span class="fan" style="--i:${i}">${LOOK.thumb(p, themeName(), "av md")}${flame(p)}</span>`).join("");
    $("chatNext").textContent = left ? "Next round" : "See who won";
    panel("chat"); document.body.classList.add("chatting");
    $("chatNext").focus();
  }
  const flame = p => p.streak >= 3 ? `<b class="flame" title="${p.streak} in a row">🔥${p.streak}</b>` : "";
  let toastTimer = 0;
  function toast(html) {
    const t = $("toast"); t.innerHTML = html; t.hidden = false; replay(t, "in");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4200);
  }
  $("scoresBtn").addEventListener("click", () => { clearTimeout(chatTimer); document.body.classList.remove("chatting"); panel("reveal"); $("nextBtn").focus(); });
  $("chatNext").addEventListener("click", () => nextRound());
  $("fixClose").addEventListener("click", () => { document.querySelector(".fix").open = false; $("nextBtn").focus(); });
  $("chatMusic").addEventListener("click", () => $("musicBtn").click());
  document.querySelector(".fix").addEventListener("toggle", () => { clearTimeout(chatTimer); if (building()) landing(); });
  function pickFastest() {
    const right = [...game.answers.values()].filter(a => a.ok).sort((a, b) => b.left - a.left);
    game.fastest = right[0]?.id || null;
    game.rounds[game.idx].fastest = game.fastest;
    const p = players.get(game.fastest);
    $("revealWho").textContent = p ? `${p.name} was fastest!` : "Nobody got it";
    $("revealAv").innerHTML = p ? LOOK.card(p, themeName(), "hero" + ((p.streak || 0) >= 2 ? " fire" : ""), false) : "";
  }
  function rankMap() { const m = new Map(); ranked().forEach((p, i) => m.set(p.id, i)); return m; }
  function renderResults() {
    const list = ranked(), at = p => game.prevRank?.get(p.id) ?? 1e9;
    const old = new Map([...list].sort((a, b) => at(a) - at(b) || list.indexOf(a) - list.indexOf(b)).map((p, k) => [p.id, k])); // last round's order
    $("results").innerHTML = list.map((p, i) => {
      const a = game.answers.get(p.id), was = game.idx ? game.prevRank?.get(p.id) : null, moved = was == null ? 0 : was - i;
      const pts = a ? a.pts : 0;
      return `<li style="--i:${i};--o:${old.get(p.id)}" data-o="${old.get(p.id)}" data-from="${game.before?.get(p.id) ?? p.score}" data-to="${p.score}" class="${a ? (a.ok ? "ok" : "no") : "none"}${game.fastest === p.id ? " star" : ""}">
        <span class="rk">${i + 1}${moved > 0 ? `<i class="up">▲${moved}</i>` : moved < 0 ? `<i class="down">▼${-moved}</i>` : ""}</span>
        <span class="mark" aria-label="${a ? (a.ok ? "Right" : "Wrong") : "No answer"}">${a ? (a.ok ? "✓" : "✗") : "–"}</span>
        ${LOOK.thumb(p, themeName(), "av sm")}
        <span class="nm"><span>${esc(p.name)} ${flame(p)}</span><small>${a ? (a.ok ? "got it" : "said “" + esc(a.text) + "”") : "no answer"}</small></span>
        <span class="pts ${pts > 0 ? "plus" : pts < 0 ? "minus" : ""}">${pts > 0 ? "+" : ""}${pts || "–"}</span>
        <span class="tot">${p.score}</span></li>`;
    }).join("");
    // the tally under the answer: how many got it
    const n = list.length, right = list.filter(p => game.answers.get(p.id)?.ok).length;
    $("tally").className = "tally" + (right ? "" : " none");
    $("tally").innerHTML = !n ? "" : n > 1 && right === n ? "<b>Everyone</b> got it!" : !right ? (n > 1 ? "<b>Nobody</b> got it" : "<b>Missed</b> it") : `<b>${right} of ${n}</b> got it right`;
    $("revealAttempts").innerHTML = [...game.answers.values()].map(a => `<li class="${a.ok ? "ok" : "no"}"><span>${a.ok ? "✓" : "✗"} ${esc(a.name)}: “${esc(a.text)}”</span><button class="btn tiny ghost" data-fix="${esc(a.id)}">${a.ok ? "Actually wrong" : "Actually right"}</button></li>`).join("") || `<li class="muted">No answers this round</li>`;
  }
  $("revealAttempts").addEventListener("click", e => {
    const id = e.target.dataset.fix; if (id == null) return;
    const a = game.answers.get(id), p = players.get(id); if (!a) return;
    const before = a.pts; a.ok = !a.ok; a.pts = pointsFor(a);
    if (p) { p.score += a.pts - before; p.streak = a.ok ? (p.prevStreak || 0) + 1 : 0; }
    pickFastest(); renderResults(); renderMini(); broadcast();
  });
  $("musicBtn").addEventListener("click", () => {
    const y = Y(); if (!y) return;
    const playing = y.getPlayerState() === 1;
    if (playing) y.pauseVideo(); else y.playVideo();
    $("musicBtn").textContent = $("chatMusic").textContent = playing ? "Play music" : "Pause music";
    document.body.classList.toggle("paused", playing);
  });
  $("replayBtn").addEventListener("click", () => {
    const r = cur(), y = Y(); if (!y) return;
    y.setVolume(100); y.seekTo(Math.max(0, r.lines[Math.max(0, r.i - 1)].t + nudge(r) - 0.3), true); y.playVideo();
    $("musicBtn").textContent = "Pause music";
  });

  // ---------- reporting a broken question ----------
  const reports = () => store.get(REPORT_KEY, []);
  const reportedIds = () => new Set(reports().map(x => x.id));
  $("reportBtns").addEventListener("click", e => {
    const b = e.target.closest("[data-report]"); if (!b) return;
    const r = cur(); let reason = b.dataset.report;
    if (reason === "other") { reason = (prompt("What was wrong with this question?") || "").trim(); if (!reason) return; }
    const list = reports().filter(x => x.id !== r.song.id);
    list.push({ id: r.song.id, song: `${r.song.title} · ${r.song.artist}`, q: r.song.q, a: r.song.a, reason, video: r.videoId, at: Math.round(deadline(r)), date: new Date().toISOString().slice(0, 10) });
    store.set(REPORT_KEY, list);
    $("reportMsg").innerHTML = `Reported. Thanks! This question won't come up again. <button class="linkbtn inline" id="undoReport" type="button">Undo</button>`;
    setTimeout(() => { if (document.querySelector(".fix").open && /^Reported/.test($("reportMsg").textContent)) document.querySelector(".fix").open = false; }, 2500);
    $("undoReport").onclick = () => { store.set(REPORT_KEY, reports().filter(x => x.id !== r.song.id)); $("reportMsg").textContent = "Report removed."; renderReports(); };
    renderReports();
  });
  function reportText() {
    return "Beat the Line: reported questions\n\n" + reports().map(x =>
      `• ${x.song} [${x.id}]\n  Q: ${x.q}\n  Answer: ${x.a}\n  Problem: ${x.reason}\n  Video: https://youtu.be/${x.video} (answer expected at ${x.at}s)`).join("\n\n");
  }
  function renderReports() {
    const list = reports();
    $("reportsBox").hidden = !list.length;
    $("reportCount").textContent = list.length;
    $("reportList").innerHTML = list.map(x => `<li><b>${esc(x.song)}</b>: ${esc(x.reason)}</li>`).join("");
  }
  $("shareReports").addEventListener("click", async () => {
    const text = reportText();
    try { if (navigator.share) return await navigator.share({ title: "Beat the Line reports", text }); } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); $("shareReports").textContent = "Copied!"; } catch { prompt("Copy these reports:", text); }
  });
  $("clearReports").addEventListener("click", () => { if (confirm("Clear all reports? Those questions will come up again.")) { store.set(REPORT_KEY, []); renderReports(); } });

  function showNudge(r) { const n = nudge(r); $("nudgeVal").textContent = n ? `adjusted ${n > 0 ? "+" : ""}${n.toFixed(1)}s` : ""; }
  document.querySelectorAll("[data-nudge]").forEach(b => b.addEventListener("click", () => {
    const r = cur(), all = store.get(NUDGE_KEY, {});
    all[r.song.id] = Math.round(((all[r.song.id] || 0) + +b.dataset.nudge) * 10) / 10; // − = time runs out sooner
    store.set(NUDGE_KEY, all); showNudge(r);
  }));

  // ---------- scores / flow ----------
  const ranked = () => [...players.values()].sort((a, b) => b.score - a.score);
  function renderMini() {
    $("miniScores").innerHTML = ranked().map(p => {
      const a = game?.answers?.get(p.id), ph = game?.phase, b = game?.bonus;
      const isIn = (ph === "live" && a) || (ph === "bet" && b.bets.has(p.id)) || (ph === "trivia" && b.picks.has(p.id));
      const br = ph === "bonus" && b.res.get(p.id);
      const state = ph === "reveal" && a ? (a.ok ? (game.fastest === p.id ? "win" : "move") : "out") : br ? (br.ok ? "move" : br.pick ? "out" : "") : "";
      return `<li data-pid="${esc(p.id)}" class="${p.online || p.id === "tv" ? "" : "off"} ${isIn ? "in" : ""}">${LOOK.thumb(p, themeName(), "mini " + state)}<span><i class="n">${esc(p.name)}</i> <b>${p.score}</b>${isIn ? ' <em>✓ in</em>' : ""}</span>${flame(p)}</li>`;
    }).join("");
  }
  function nextRound() {
    stopAll(); Y()?.pauseVideo?.();
    if (!game) return;
    if (game.phase === "reveal" && game.bonusAt.has(game.idx) && !game.bonusDone.has(game.idx)) return startBonus();
    if (++game.idx >= game.rounds.length) return endGame();
    setupRound();
  }
  function endGame() {
    stopAll(); Y()?.pauseVideo?.();
    document.body.classList.remove("revealing", "playing", "incoming", "chatting", "paused", "bonusing", "finale"); nowPlaying(null);
    const list = ranked(), top = list[0];
    // podium: 2nd, 1st, 3rd
    const stand = (p, place) => p ? `<div class="stand p${place}">${LOOK.card(p, themeName(), place === 1 ? "lk-first" : "lk-place")}<div class="block">${place}</div></div>` : "";
    $("podium").innerHTML = top ? `<div class="stands">${stand(list[1], 2)}${stand(top, 1)}${stand(list[2], 3)}</div><p class="champ">${esc(top.name)} wins!</p>` : "";
    $("finalScores").innerHTML = list.map((p, i) => `<li style="--i:${i}"><span class="who">${LOOK.thumb(p, themeName(), "av md")}${esc(p.name)}</span><span class="count" data-to="${p.score}">0</span></li>`).join("");
    // The podium builds: 3rd, then 2nd, a breath, then the winner. The victory song starts now, with the tap that ended the game
    // (an iPhone blocks music started any later). A tap on the screen skips ahead; the buttons work at any time.
    const end = $("end"); end.classList.add("build"); end.classList.remove("won");
    game.phase = "end"; game.hold = !!top && !calm(); updateTvAnswer(); broadcast();
    show("end");
    if (top) playVictory(top);
    seq.forEach(clearTimeout); seq = [];
    if (!game.hold) return crowned();
    const stands = [3, 2].map(n => end.querySelector(".stand.p" + n)).filter(Boolean);
    stands.forEach((s, k) => later(500 + k * 1000, () => { s.classList.add("up"); tone(k ? 330 : 262, 0.14, "triangle", 0.12); }));
    later(500 + stands.length * 1000 + 500, crowned);
  }
  function crowned() { // the winner rises, then the scores
    seq.forEach(clearTimeout); seq = [];
    if (game?.phase !== "end") return;
    const end = $("end"); end.querySelectorAll(".stand").forEach(s => s.classList.add("up")); end.classList.add("won");
    countUp(); fanfare(); confetti(120); later(2600, () => game?.phase === "end" && confetti(80));
    if (game.hold) { game.hold = false; broadcast(); }
  }
  $("end").addEventListener("click", e => { if (game?.phase === "end" && game.hold && !e.target.closest("button,a,input,.dock")) crowned(); });

  // ---------- lightning round: bet on a quick trivia question about a song from the category ----------
  const BET_SECS = 20, PICK_SECS = 15;
  let bonusTimer = 0;
  // two per ten songs: after rounds 4, 8, 12, 16 (never right before the final double-points round's reveal)
  function bonusSlots(n) { const s = new Set(); for (let k = 1; k <= Math.floor(n / 5); k++) if (4 * k < n) s.add(4 * k - 1); return s; }
  function pickTrivia() {
    const pool = window.TRIVIA?.[themeName()] || window.TRIVIA?.main || [], recent = store.get("btl-trivia-recent", []);
    const list = [...shuffle(pool.filter(t => !recent.includes(t.id))), ...shuffle(pool.filter(t => recent.includes(t.id)))];
    return list;
  }
  const round50 = n => Math.round(n / 50) * 50;
  const maxBet = p => Math.max(500, round50(Math.max(0, p.score) / 2));
  const betOptions = p => { const m = maxBet(p); return [...new Set([0, round50(m / 5), round50(m / 2), m])]; };
  function startBonus() {
    game.bonusDone.add(game.idx);
    const t = game.trivia.shift();
    if (!t) return nextRound();
    store.set("btl-trivia-recent", [t.id, ...store.get("btl-trivia-recent", []).filter(x => x !== t.id)].slice(0, 40));
    game.bonus = { t, bets: new Map(), picks: new Map(), res: new Map(), choices: shuffle([t.a, ...t.c]) };
    game.phase = "bet";
    document.body.classList.remove("revealing", "playing", "incoming", "chatting", "paused"); document.body.classList.add("bonusing");
    nowPlaying(null);
    panel("bonus"); $("roundNo").textContent = ""; $("songInfo").textContent = "";
    bonusMusic(t);
    [660, 990, 1320].forEach((f, i) => setTimeout(() => tone(f, 0.07, "square", 0.08), i * 70)); // zap
    thunder(); // ...and the thunderclap under the takeover
    renderBonus(); renderMini(); broadcast();
    bonusClock(BET_SECS, askBonus);
  }
  function bonusMusic(t) { // the song the question is about plays softly underneath, if it has been found before
    const y = Y(), cache = store.get(CACHE_KEY, {}), k = t.song + "|" + t.artist;
    const s = allSongs().find(x => x.title === t.song && x.artist === t.artist), c = s && cache[s.id];
    const vid = window.VIDEOS?.[k] || cache["v:" + k] || c?.videoId;
    if (!vid || !y?.loadVideoById) return;
    y.setVolume(45); y.loadVideoById({ videoId: vid, art: cache["art:" + vid] || c?.art, startSeconds: Math.max(0, ((c?.hits || [c])[0]?.at || 45) - 15) });
    nowPlaying("Now playing", { title: t.song, artist: t.artist });
  }
  function bonusClock(secs, done) {
    clearInterval(bonusTimer);
    const end = Date.now() + secs * 1000; let last = -1;
    game.bonusEnd = end; game.bonusOf = secs; game.bonusFor = game.phase; // the phones show the same clock
    const step = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (left !== last) { last = left; $("bonusTime").textContent = left; if (left && left <= 5) tone(1000, 0.04, "sine", 0.08); if (left) broadcast(); }
      $("bonusTime").style.setProperty("--p", Math.max(0, (end - Date.now()) / (secs * 1000) * 100).toFixed(1)); // its countdown ring
      if (!left) { clearInterval(bonusTimer); done(); }
    };
    bonusTimer = setInterval(step, 200); step();
  }
  function placeBet(p, amount) {
    const b = game?.bonus; if (game?.phase !== "bet" || b.bets.has(p.id)) return;
    amount = Math.round(+amount || 0); if (!betOptions(p).includes(amount)) amount = Math.max(0, Math.min(maxBet(p), amount));
    b.bets.set(p.id, amount); tone(520, .06, "sine", .12);
    renderBonus(); renderMini(); broadcast(); // the clock runs out like a round's, even once everyone has bet
  }
  function askBonus() {
    if (game?.phase !== "bet") return;
    game.phase = "trivia";
    tone(880, 0.08, "sine", 0.12);
    renderBonus(); renderMini(); broadcast();
    bonusClock(PICK_SECS, revealBonus);
  }
  function pickBonus(p, text) {
    const b = game?.bonus; if (game?.phase !== "trivia" || b.picks.has(p.id) || !b.choices.includes(text)) return;
    b.picks.set(p.id, text); tone(520, .06, "sine", .12);
    renderBonus(); renderMini(); broadcast(); // the clock runs out like a round's, even once everyone has answered
  }
  function revealBonus() {
    if (game?.phase !== "trivia") return;
    const b = game.bonus; game.phase = "bonus"; clearInterval(bonusTimer);
    for (const p of players.values()) {
      const bet = b.bets.get(p.id) || 0, pick = b.picks.get(p.id) || null, ok = pick === b.t.a;
      const pts = ok ? bet : -bet; // whatever you wager, you lose if you're wrong or don't answer (kids too)
      p.score += pts; b.res.set(p.id, { bet, pick, ok, pts });
    }
    const winners = [...b.res.values()].filter(r => r.ok).length;
    if (winners) { fanfare(); confetti(40); } else tone(196, 0.45);
    renderBonus(); renderMini(); broadcast();
    $("bonusNext").focus();
  }
  function renderBonus() {
    const b = game.bonus, t = b.t, ph = game.phase, me = players.get("tv");
    $("bonus").dataset.phase = ph;
    $("bonusSong").innerHTML = `A question about <b>${esc(t.song)}</b> · ${esc(t.artist)}`;
    $("bonusQ").textContent = ph === "bet" ? "Place your bets!" : t.q;
    $("bonusHow").textContent = ph === "bet" ? (game.kids ? "Pick how many points to bet. Get it right and win them. Wrong, or no answer, and you lose them." : "Bet on your phone. Get it right to win your bet. Wrong, or no answer, and you lose it.") : "";
    $("bonusChoices").hidden = ph === "bet";
    if (ph !== "bet") $("bonusChoices").innerHTML = b.choices.map((c, i) => `<button type="button" class="ch ch${i}${ph === "bonus" ? (c === t.a ? " right" : " wrong") : ""}" ${ph === "trivia" && me && !b.picks.has("tv") ? "" : "disabled"} data-choice="${esc(c)}"><i>${"ABCD"[i]}</i>${esc(c)}</button>`).join("");
    const hostBet = ph === "bet" && me && !b.bets.has("tv");
    $("tvBet").hidden = !hostBet;
    if (hostBet) $("tvBet").innerHTML = `<span>${esc(me.name)}, your bet:</span>` + betOptions(me).map(v => `<button type="button" class="btn small" data-bet="${v}">${v}</button>`).join("");
    const n = ph === "bet" ? b.bets.size : b.picks.size;
    $("bonusStatus").textContent = ph === "bet" ? `${n} of ${players.size} bets in` + (me && b.bets.has("tv") ? ` · your bet: ${b.bets.get("tv")} ✓` : "")
      : ph === "trivia" ? `${n} of ${players.size} locked in` + (me && b.picks.has("tv") ? " · you're locked in ✓" : "") : "";
    $("bonusTime").hidden = ph === "bonus";
    $("bonusResults").hidden = $("bonusNext").hidden = ph !== "bonus";
    if (ph !== "bonus") $("bonusWin").hidden = true;
    if (ph === "bonus") {
      // who got it right comes first, biggest win first; then no answer; then wrong answers (overall rank breaks ties)
      const res = p => b.res.get(p.id) || { bet: 0, pts: 0 }, order = p => res(p).ok ? 0 : res(p).pick ? 2 : 1;
      const list = ranked().map((p, i) => ({ p, i })).sort((x, y) => order(x.p) - order(y.p) || res(y.p).pts - res(x.p).pts || x.i - y.i).map(x => x.p);
      const right = list.filter(p => res(p).ok);
      $("bonusWin").hidden = false;
      $("bonusWin").innerHTML = !right.length ? "Nobody got it this time!"
        : `⚡ ${right.map(p => `<b>${esc(p.name)}</b>`).join(right.length > 2 ? ", " : " & ")} got it right!`;
      $("bonusResults").innerHTML = list.map(p => {
        const r = res(p);
        const why = !r.pick ? "no answer" : (r.ok ? "✓ right" : "✗ wrong") + (r.bet ? " · bet " + r.bet : " · bet 0");
        return `<li class="${r.ok ? "ok" : r.pick ? "no" : "none"}">${LOOK.thumb(p, themeName(), "av sm")}<span class="nm">${esc(p.name)}<small>${why}</small></span><b class="${r.pts > 0 ? "plus" : r.pts < 0 ? "minus" : ""}">${r.pts > 0 ? "+" + r.pts : r.pts < 0 ? "−" + Math.abs(r.pts) : "0"}</b></li>`;
      }).join("");
      const left = game.rounds.length - game.idx - 1;
      $("bonusNext").textContent = left === 1 ? "Final round" : "Next round";
    }
  }
  $("tvBet").addEventListener("click", e => { const v = e.target.closest("[data-bet]"); const p = players.get("tv"); if (v && p) placeBet(p, +v.dataset.bet); });
  $("bonusChoices").addEventListener("click", e => { const c = e.target.closest("[data-choice]"); const p = players.get("tv"); if (c && !c.disabled && p) pickBonus(p, c.dataset.choice); });
  $("bonusNext").addEventListener("click", () => nextRound());

  // ---------- celebrations ----------
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function sting() { tone(784, 0.09, "triangle", 0.14); setTimeout(() => tone(523, 0.24, "triangle", 0.14), 110); } // time's up
  function chord() { [523, 659, 784].forEach(f => tone(f, 0.22, "triangle", 0.07)); } // the answer lands
  function fanfare() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, i === 3 ? 0.35 : 0.12, "triangle", 0.18), i * 110)); }
  function confetti(n) {
    const box = document.createElement("div"); box.className = "confetti";
    const css = getComputedStyle(document.body), v = k => css.getPropertyValue(k).trim(), snow = themeName() === "xmas";
    // mostly gold and ivory, with a touch of the category's own colour (Christmas: snow, gold and a berry red)
    const colors = snow ? ["#ffffff", "#fff6e0", "#ffffff", v("--gold") || "#ffd894", "#c64053"] : [v("--gold") || "#ffd894", v("--gold-hi") || "#ffe7aa", "#fff6e0", v("--gold") || "#ffd894", v("--accent") || "#ffffff"];
    if (snow) box.classList.add("snow");
    box.innerHTML = Array.from({ length: n }, () => `<i style="--x:${Math.random() * 100}vw;--c:${colors[Math.random() * colors.length | 0]};--r:${Math.random() * 360 | 0}deg;--d:${2 + Math.random() * 2}s;--w:${Math.random() * .8}s;--s:${.6 + Math.random() * .8}"></i>`).join("");
    document.body.appendChild(box); setTimeout(() => box.remove(), 5000);
  }
  function countUp() {
    const els = [...document.querySelectorAll("#finalScores .count")], t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - t0) / 1600), e = 1 - Math.pow(1 - k, 3);
      els.forEach(el => el.textContent = Math.round(+el.dataset.to * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  // The song's name under the music tile (hidden before a round so it doesn't give anything away).
  function nowPlaying(label, song) {
    $("nowPlaying").hidden = !label; document.body.classList.toggle("np", !!label);
    if (!label) return;
    $("npLabel").textContent = label; $("npTitle").textContent = song.title; $("npArtist").textContent = song.artist;
    replay($("nowPlaying"), "in");
  }

  // ---------- victory songs: each player's walk-off track (they pick one of five for their look; LOOK.winSong) ----------
  async function ensureThemes() { // look up the victory songs of everyone in this game (once each; saved after)
    const key = store.get(KEY_KEY, ""); if ((!key && !APPLE) || window.BTL_DEMO) return;
    const cache = store.get(CACHE_KEY, {});
    for (const s of new Set([...players.values()].map(p => LOOK.winSong(p, game?.kids)))) {
      if (!s || winEntry(s)) continue;
      try {
        if (APPLE) { await appleWin(s); continue; }
        const ly = await fetchLyrics(s); if (!ly) continue;
        const known = window.VIDEOS?.[s.title + "|" + s.artist] || cache["v:" + s.title + "|" + s.artist] || cache[s.id]?.videoId;
        const vid = known && await checkVideo(known, ly.duration, key) ? { id: known } : await findVideo(s, ly.duration, key); if (!vid) continue;
        if (vid.art) cache["art:" + vid.id] = vid.art;
        cache[s.id] = { a: s.a, videoId: vid.id, art: cache["art:" + vid.id] || "", lines: ly.lines, i: ly.i, at: ly.at, hits: ly.hits, dur: ly.duration || 1 };
        cache["v:" + s.title + "|" + s.artist] = vid.id; cache["ok:" + vid.id] = 1;
        store.set(CACHE_KEY, cache);
      } catch {}
    }
  }
  // A victory song ready to play: found with lyrics timing (shared with rounds), or a victory-only find ("win:")
  const winEntry = s => { const c = store.get(CACHE_KEY, {}); return c[s.id]?.videoId && c[s.id]?.dur ? c[s.id] : c["win:" + s.id]?.videoId ? c["win:" + s.id] : null; };
  // Apple Music: like a round, every timed version of the lyrics is offered, so Apple's recording (radio edit, album cut...)
  // can match one of them. If none matches, or there are no lyrics, any recording of the song will do for a victory song:
  // it only needs to start a little before the chorus. (Only the first version used to be tried, so many picks were never found.)
  async function appleWin(s) {
    let opts = []; try { opts = await BTL.lyricOptions(s); } catch {}
    const fits = d => d ? opts.filter(o => Math.abs(o.duration - d) <= 4).sort((a, b) => Math.abs(a.duration - d) - Math.abs(b.duration - d))[0] : null;
    let cache = store.get(CACHE_KEY, {});
    const known = cache["v:" + s.title + "|" + s.artist];
    let vid = known && fits(cache["dur:" + known]) ? { id: known, dur: cache["dur:" + known] } : opts.length ? await AM.search(s, opts.map(o => o.duration)) : null;
    const ly = vid ? fits(vid.dur) : null;
    if (!vid) vid = await AM.search(s); // no length to match: the best match by name and artist
    if (!vid) return false;
    cache = store.get(CACHE_KEY, {}); // (may have changed while looking)
    if (vid.art) cache["art:" + vid.id] = vid.art;
    if (ly) {
      cache[s.id] = { a: s.a, videoId: vid.id, art: cache["art:" + vid.id] || "", lines: ly.lines, i: ly.i, at: ly.at, hits: ly.hits, dur: ly.duration || 1 };
      cache["v:" + s.title + "|" + s.artist] = vid.id; cache["dur:" + vid.id] = vid.dur; cache["ok:" + vid.id] = 1;
    } else cache["win:" + s.id] = { videoId: vid.id, art: cache["art:" + vid.id] || "", at: (opts[0]?.hits || [opts[0]])[0]?.at || 57 };
    store.set(CACHE_KEY, cache);
    return true;
  }
  function playVictory(p) {
    const y = Y(); if (!y?.loadVideoById) return;
    if (APPLE) return appleVictory(p);
    let s = LOOK.winSong(p, game?.kids), c = s && store.get(CACHE_KEY, {})[s.id];
    if (!c?.videoId && game?.rounds.length) {
      // No walk-off track found yet (e.g. the day's YouTube searches ran out): replay the chorus of a song from this game,
      // the last one the winner got fastest, or else the final round's song.
      const r = [...game.rounds].reverse().find(x => x.fastest === p.id) || game.rounds[game.rounds.length - 1];
      s = r.song; c = r;
    }
    if (!c?.videoId) return;
    startVictory(p, s, c);
  }
  function startVictory(p, s, c) {
    const y = Y(); if (!y?.loadVideoById) return;
    game.victory = s.id;
    const hook = (c.hits || [c])[0]?.at || 30;
    y.setVolume(100); y.loadVideoById({ videoId: c.videoId, art: c.art, startSeconds: Math.max(0, hook - 12) }); // starts just before the big hook
    nowPlaying(`${p.name}'s victory song`, s);
    checkPlaying(); // the phone may want a tap for it (Apple Music: anywhere; YouTube: on the video), asked once
  }
  // Apple Music: always the winner's own songs. Their pick; if it isn't found yet, it's looked up now (a second or two, while
  // the podium builds), then their other victory songs. Never a song from the game: that sounded like the last round carrying on.
  async function appleVictory(p) {
    const g = game, still = () => game === g && game.phase === "end";
    const pick = LOOK.winSong(p, g.kids), rest = LOOK.winList(p).filter(s => s !== pick && !(g.kids && LOOK.grownUp(s.id)));
    let s = pick && winEntry(pick) ? pick : null;
    if (!s && pick && await appleWin(pick).catch(() => false)) s = pick;
    if (!s) s = rest.find(winEntry) || null;
    for (const alt of rest) { if (s || !still()) break; if (await appleWin(alt).catch(() => false)) s = alt; }
    if (s && still()) startVictory(p, s, winEntry(s));
  }
  function stopAll() { seq.forEach(clearTimeout); seq = []; if (game) game.hold = false; clearTimeout(playCheck); document.body.classList.remove("need-tap"); $("tapHint").hidden = true; $("playerWrap").classList.remove("big"); clearTimeout(chatTimer); cancelAnimationFrame(loop); clearInterval(fader); clearInterval(answerTimer); clearInterval(bonusTimer); Y()?.setVolume?.(100); stopFinal(0.4); }

  $("playBtn").addEventListener("click", startRound);
  $("nextBtn").addEventListener("click", nextRound);
  $("skipBtn").addEventListener("click", () => game && nextRound());
  $("quitBtn").addEventListener("click", () => game && endGame());
  $("againBtn").addEventListener("click", () => { stopAll(); Y()?.pauseVideo?.(); nowPlaying(null); prepare(); });
  $("lobbyBtn").addEventListener("click", () => { stopAll(); Y()?.pauseVideo?.(); nowPlaying(null); game = null; show("lobby"); broadcast(); });
  document.addEventListener("keydown", e => {
    if (e.target.matches("input,select,textarea") || !game) return;
    if (e.code === "Space" && game.phase === "ready") { e.preventDefault(); startRound(); }
  });

  // ---------- telling the phones what's happening ----------
  function broadcast(extra = {}) {
    const r = game && game.rounds[game.idx];
    // During a build-up the phones wait with the room (suspense): they get the full result, as older versions expect, and hold it back on screen.
    const hold = !!game?.hold && (game.phase === "reveal" || game.phase === "end");
    const list = ranked(), board = list.map(p => ({ name: p.name, score: p.score, avatar: p.avatar, badge: LOOK.badgeSlot(p.badge), photo: !!p.photo }));
    for (const p of players.values()) {
      if (!p.conn) continue;
      const s = {
        t: "state", phase: game ? game.phase : "lobby", you: { name: p.name, score: p.score, avatar: p.avatar, streak: p.streak || 0, prop: LOOK.slot(p.prop), photo: !!p.photo, badge: LOOK.badgeSlot(p.badge) }, theme: themeName(),
        round: game ? game.idx + 1 : 0, total: game ? game.rounds.length : 0, board, double: game ? isDouble() : false,
        rank: list.indexOf(p) + 1, ...extra,
      };
      if (hold) s.suspense = true;
      if (r && game.phase !== "ready" && game.phase !== "end") s.question = r.song.q;
      if (game?.phase === "live") { s.locked = game.answers.has(p.id); if (r.choices) s.choices = r.choices; s.np = { title: r.song.title, artist: r.song.artist.replace(/^\*/, "") }; } // what's playing, as on the TV
      s.kids = game ? game.kids : prefs.mode === "kids"; // phones show kid portraits in a Kids game, the lobby included
      if (game?.bonus && ["bet", "trivia", "bonus"].includes(game.phase)) {
        const b = game.bonus;
        s.round = 0; s.question = game.phase === "bet" ? "How much do you bet?" : b.t.q;
        s.bonus = { song: `${b.t.song} · ${b.t.artist}`, options: betOptions(p), bet: b.bets.has(p.id) ? b.bets.get(p.id) : null, picked: b.picks.get(p.id) || null };
        if (game.phase !== "bet") s.bonus.choices = b.choices;
        const left = game.bonusEnd ? Math.ceil((game.bonusEnd - Date.now()) / 1000) : 0;
        if (game.bonusFor === game.phase && left > 0) { s.left = left; s.of = game.bonusOf; } // the TV's clock, on the phones
        if (game.phase === "bonus") { s.bonus.answer = b.t.a; s.bonus.res = b.res.get(p.id); }
      }
      if (game?.phase === "reveal") {
        s.answer = r.song.a; s.song = `${r.song.title} · ${r.song.artist}`;
        s.fastest = players.get(game.fastest)?.name || "";
        const a = game.answers.get(p.id); s.result = a ? { ok: a.ok, pts: a.pts, text: a.text } : null;
      }
      p.conn.send(s);
    }
  }

  return { open, setPlayer, get song() { return game?.rounds[game.idx]?.song; }, get round() { return game?.rounds[game.idx]; }, get phase() { return game?.phase || null; } }; // round, phase: read by the tests
})();
