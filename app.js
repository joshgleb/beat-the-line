{
// ---------- helpers ----------
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Lyrics text normaliser: lower case, no punctuation, "nothing" == "nothin'".
const norm = s => " " + String(s).toLowerCase()
  .replace(/[’'`]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .replace(/ing\b/g, "in")
  .replace(/\s+/g, " ").trim() + " ";

const CACHE_KEY = "btl-cache-v1", NUDGE_KEY = "btl-nudge-v1", PLAYERS_KEY = "btl-players", KEY_KEY = "btl-ytkey", PREF_KEY = "btl-prefs";
const MIN_COUNTDOWN = 10; // seconds; rounds whose answer comes sooner are skipped

// ---------- lyrics (lrclib.net, free, no key) ----------
function parseLrc(text) {
  const out = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const words = raw.replace(/\[[^\]]*\]/g, "").trim();
    if (!stamps.length || !words) continue;
    for (const m of stamps) out.push({ t: +m[1] * 60 + +m[2], text: words });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Find the first moment the answer is sung. Returns {i, at} or null.
function locateAnswer(lines, song) {
  const targets = [song.a, ...(song.alt || [])].map(norm).map(s => s.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = norm(lines[i].text), joined = norm(lines[i].text + " " + (lines[i + 1]?.text || ""));
    for (const tgt of targets) {
      let pos = line.indexOf(" " + tgt + " "), hay = line;
      if (pos < 0) { pos = joined.indexOf(" " + tgt + " "); hay = joined; if (pos < 0) continue; }
      const next = lines[i + 1]?.t ?? lines[i].t + 4;
      const dur = Math.min(Math.max(next - lines[i].t, 0.5), 8);
      const lineLen = norm(lines[i].text).length;
      let at;
      if (hay === line) at = lines[i].t + dur * (pos / lineLen);
      else if (pos < lineLen) at = lines[i].t + dur * (pos / lineLen);
      else { // answer starts on the following line
        const nDur = Math.min(Math.max((lines[i + 2]?.t ?? next + 4) - next, 0.5), 8);
        at = next + nDur * ((pos - lineLen) / norm(lines[i + 1].text).length);
        i = i + 1;
      }
      return { i, at };
    }
  }
  return null;
}

async function fetchLyrics(song, signal) {
  const url = "https://lrclib.net/api/search?" + new URLSearchParams({ track_name: song.title.replace(/\(.*?\)/g, "").trim(), artist_name: song.artist.replace(/^\*/, "") });
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("lyrics " + res.status);
  const list = (await res.json()).filter(r => r.syncedLyrics && !r.instrumental);
  const artistN = norm(song.artist.replace(/^\*/, ""));
  list.sort((a, b) => (norm(b.artistName).includes(artistN.trim()) - norm(a.artistName).includes(artistN.trim())));
  for (const r of list) {
    const lines = parseLrc(r.syncedLyrics);
    const hit = locateAnswer(lines, song);
    if (hit) return { lines, duration: r.duration, ...hit };
  }
  return null;
}

// ---------- YouTube search (needs the user's key) ----------
const isoSecs = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || ""); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };

async function findVideo(song, wantDur, key, signal) {
  const q = `${song.artist.replace(/^\*/, "")} ${song.title} audio`;
  const s = await fetch("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "8", q, key }), { signal });
  const sj = await s.json();
  if (sj.error) throw Object.assign(new Error(sj.error.message), { yt: sj.error.errors?.[0]?.reason || "error" });
  const ids = (sj.items || []).map(i => i.id.videoId).filter(Boolean);
  if (!ids.length) return null;
  const v = await fetch("https://www.googleapis.com/youtube/v3/videos?" + new URLSearchParams({ part: "contentDetails,status,snippet", id: ids.join(","), key }), { signal });
  const vj = await v.json();
  if (vj.error) throw Object.assign(new Error(vj.error.message), { yt: vj.error.errors?.[0]?.reason || "error" });
  const bad = /\b(live|cover|remix|karaoke|instrumental|sped|slowed|8d|nightcore|reaction|acoustic|tutorial|extended)\b/i;
  const scored = (vj.items || []).filter(it => it.status?.embeddable).map(it => {
    const dur = isoSecs(it.contentDetails.duration), title = it.snippet.title, ch = it.snippet.channelTitle || "";
    let score = -Math.abs(dur - wantDur) * 2;
    if (/ - Topic$/.test(ch)) score += 25;
    if (bad.test(title)) score -= 60;
    if (/lyric/i.test(title)) score -= 15; // lyric videos would show the answer
    if (/official (music )?video/i.test(title)) score -= 4; // videos often add intros
    return { id: it.id, title, dur, score };
  }).sort((a, b) => b.score - a.score);
  return scored[0] || null;
}

// ---------- state ----------
const prefs = store.get(PREF_KEY, { rounds: 10, lead: 30 });
let players = store.get(PLAYERS_KEY, []);
let game = null;     // {rounds:[], idx, scores:{}}
let ytPlayer = null, ytReady = false;
let loop = 0, wakeLock = null, loadAbort = null;

function show(id) { document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id)); }

// ---------- setup screen ----------
function renderPlayers() {
  $("playerList").innerHTML = players.map((p, i) => `<li>${esc(p)}<button data-i="${i}" aria-label="Remove ${esc(p)}">×</button></li>`).join("");
  store.set(PLAYERS_KEY, players);
}
$("addPlayer").addEventListener("submit", e => {
  e.preventDefault();
  const n = $("playerName").value.trim();
  if (n && !players.includes(n)) players.push(n);
  $("playerName").value = ""; renderPlayers(); $("playerName").focus();
});
$("playerList").addEventListener("click", e => { const i = e.target.dataset.i; if (i != null) { players.splice(+i, 1); renderPlayers(); } });

$("roundCount").value = String(prefs.rounds);
$("lead").value = String(prefs.lead);
const savePrefs = () => { prefs.rounds = +$("roundCount").value; prefs.lead = +$("lead").value; store.set(PREF_KEY, prefs); };
$("roundCount").addEventListener("change", savePrefs);
$("lead").addEventListener("change", savePrefs);

function keyStatus() {
  const k = store.get(KEY_KEY, "");
  $("keyStatus").textContent = k ? "Key saved on this device." : "No key saved yet.";
}
$("saveKey").addEventListener("click", () => { const k = $("ytKey").value.trim(); if (k) { store.set(KEY_KEY, k); $("ytKey").value = ""; } keyStatus(); });
keyStatus();

// ---------- preparing a game ----------
async function prepare() {
  savePrefs();
  const key = store.get(KEY_KEY, "");
  if (window.BTL_DEMO) return startDemo();
  if (!key) { $("setupMsg").textContent = "Add your YouTube key first."; return; }
  if (!players.length) { $("setupMsg").textContent = "Add at least one player or team."; return; }
  $("setupMsg").textContent = "";
  requestWake();
  show("loading");
  const want = prefs.rounds, cache = store.get(CACHE_KEY, {}), rounds = [];
  loadAbort = new AbortController();
  const pool = shuffle(window.SONGS);
  let tried = 0, problem = "";
  for (const song of pool) {
    if (rounds.length >= want) break;
    tried++;
    $("loadText").textContent = `Finding “${song.title}” · ${rounds.length} of ${want} ready`;
    $("loadBar").style.width = (rounds.length / want * 100) + "%";
    try {
      let c = cache[song.id];
      if (!c || c.a !== song.a) {
        const ly = await fetchLyrics(song, loadAbort.signal);
        if (!ly) { cache[song.id] = { a: song.a, fail: true }; continue; }
        const vid = await findVideo(song, ly.duration, key, loadAbort.signal);
        if (!vid) continue;
        c = cache[song.id] = { a: song.a, videoId: vid.id, vidTitle: vid.title, lines: ly.lines, i: ly.i, at: ly.at, durDiff: Math.round(vid.dur - ly.duration) };
        store.set(CACHE_KEY, cache);
      }
      if (c.fail) continue;
      if (c.at < MIN_COUNTDOWN) continue;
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
  if (!rounds.length) { show("setup"); $("setupMsg").textContent = problem || "Couldn't load any songs. Check the internet connection and try again."; return; }
  game = { rounds, idx: 0, scores: Object.fromEntries(players.map(p => [p, 0])), note: problem || (rounds.length < want ? `Found ${rounds.length} songs this time.` : "") };
  show("round");
  setupRound();
}
// Preview mode (no internet): real questions, stand-in music, made-up timing.
function startDemo() {
  if (!players.length) { $("setupMsg").textContent = "Add at least one player or team."; return; }
  requestWake();
  const rounds = shuffle(window.SONGS).slice(0, prefs.rounds).map(song => {
    const at = 18 + Math.round(Math.random() * 10);
    return { song, videoId: "demo", lines: [{ t: 0, text: "♪ ♪ ♪" }, { t: at, text: song.a }, { t: at + 3, text: "♪ ♪ ♪" }], i: 1, at };
  });
  game = { rounds, idx: 0, scores: Object.fromEntries(players.map(p => [p, 0])), note: "" };
  show("round"); setupRound();
}
$("startGame").addEventListener("click", prepare);
$("cancelLoad").addEventListener("click", () => { loadAbort?.abort(); show("setup"); });

// ---------- YouTube player ----------
window.onYouTubeIframeAPIReady = () => {
  ytPlayer = new YT.Player("yt", {
    width: "100%", height: "100%",
    playerVars: { playsinline: 1, controls: 0, disablekb: 1, modestbranding: 1, rel: 0, iv_load_policy: 3, fs: 0, origin: location.origin },
    events: { onReady: () => { ytReady = true; }, onStateChange: onYtState, onError: onYtError },
  });
};
if (!window.BTL_DEMO) (() => { const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s); })();

function onYtState(e) {
  if (e.data === YT.PlayerState.PLAYING) { $("tapHint").hidden = true; $("playerWrap").classList.remove("big"); }
}
function onYtError() {
  // Video can't play here (removed or blocked): forget it and move on.
  const r = game?.rounds[game.idx];
  if (r) { const cache = store.get(CACHE_KEY, {}); delete cache[r.song.id]; store.set(CACHE_KEY, cache); }
  stopLoop();
  $("songInfo").textContent = "That video wouldn't play. Skipping…";
  setTimeout(nextRound, 1500);
}

// ---------- a round ----------
const nudges = () => store.get(NUDGE_KEY, {});
function deadlineOf(r) { return r.at + (nudges()[r.song.id] || 0); }

function renderMini() {
  if (!game) return;
  const s = Object.entries(game.scores).sort((a, b) => b[1] - a[1]);
  $("miniScores").innerHTML = s.map(([p, n]) => `<li>${esc(p)} <b>${n}</b></li>`).join("");
}

function setupRound() {
  stopLoop();
  const r = game.rounds[game.idx];
  game.phase = "ready";
  $("roundNo").textContent = `Round ${game.idx + 1} of ${game.rounds.length}`;
  $("songInfo").textContent = game.note || "";
  game.note = "";
  $("readySong").textContent = `${r.song.title} · ${r.song.artist}`;
  $("ready").hidden = false; $("live").hidden = true; $("reveal").hidden = true;
  $("pauseBtn").hidden = true;
  renderMini();
  const lead = prefs.lead;
  r.start = lead ? Math.max(0, deadlineOf(r) - lead) : 0;
  if (ytReady) ytPlayer.cueVideoById({ videoId: r.videoId, startSeconds: r.start });
  $("playBtn").focus();
}

function startRound() {
  if (!game || game.phase !== "ready") return;
  const r = game.rounds[game.idx];
  if (!ytReady) { $("songInfo").textContent = "Music player still loading…"; return; }
  game.phase = "live";
  $("ready").hidden = true; $("live").hidden = false;
  $("songInfo").textContent = `${r.song.title} · ${r.song.artist}`;
  $("question").textContent = r.song.q;
  $("pauseBtn").hidden = false; $("pauseBtn").textContent = "Pause";
  ytPlayer.setVolume(100); ytPlayer.unMute();
  ytPlayer.seekTo(r.start, true);
  ytPlayer.playVideo();
  // iPhone sometimes insists on a tap on the video itself the first time.
  setTimeout(() => { if (game?.phase === "live" && ytPlayer.getPlayerState() !== YT.PlayerState.PLAYING && !game.paused) { $("tapHint").hidden = false; $("playerWrap").classList.add("big"); } }, 2500);
  tick();
}

function lyricHtml(text, isAnswerLine, r, masked) {
  if (!isAnswerLine) return esc(text);
  // highlight or mask the answer words in the line
  const words = text.split(/(\s+)/), tgt = norm(r.song.a).trim().split(" ");
  const nw = words.map(w => norm(w).trim());
  for (let s = 0; s < nw.length; s++) {
    let k = s, j = 0;
    const idx = [];
    while (k < nw.length && j < tgt.length) { if (nw[k] === "") { k++; continue; } if (nw[k] !== tgt[j]) break; idx.push(k); k++; j++; }
    if (j === tgt.length) {
      const first = idx[0], last = idx[idx.length - 1];
      const before = words.slice(0, first).join(""), mid = words.slice(first, last + 1).join(""), after = words.slice(last + 1).join("");
      return esc(before) + (masked ? `<span class="mask">${esc(mid)}</span>` : `<mark>${esc(mid)}</mark>`) + esc(after);
    }
  }
  return masked ? `<span class="mask">${esc(text)}</span>` : esc(text);
}

function tick() {
  if (!game || game.phase !== "live") return;
  const r = game.rounds[game.idx];
  const t = ytPlayer.getCurrentTime?.() || r.start;
  const dl = deadlineOf(r), total = Math.max(dl - r.start, 1), left = dl - t;
  $("timeBar").style.width = Math.max(0, Math.min(100, left / total * 100)) + "%";
  $("timeLeft").textContent = Math.max(0, Math.ceil(left));
  document.querySelector(".timer").classList.toggle("hurry", left <= 5);
  // karaoke strip: current line, answer line masked
  let cur = -1;
  for (let i = 0; i < r.lines.length && r.lines[i].t <= t; i++) cur = i;
  const showLine = i => i < 0 ? "" : lyricHtml(r.lines[i].text, i === r.i, r, true);
  $("lyricPrev").innerHTML = showLine(cur - 1);
  $("lyricNow").innerHTML = showLine(cur);
  if (left <= 0) return revealAnswer();
  loop = requestAnimationFrame(tick);
}

function revealAnswer() {
  const r = game.rounds[game.idx];
  game.phase = "reveal";
  buzz();
  $("live").hidden = true; $("reveal").hidden = false;
  $("pauseBtn").hidden = true;
  $("answerBig").textContent = r.song.a;
  $("answerLine").innerHTML = lyricHtml(r.lines[r.i].text, true, r, false);
  $("awardChips").innerHTML = players.map(p => `<button aria-pressed="false" data-p="${esc(p)}">${esc(p)}</button>`).join("");
  showNudge(r);
  playOutLine(r);
  $("nextBtn").focus();
}

// Let the answer line play, then fade the music out.
function playOutLine(r) {
  stopLoop();
  const end = (r.lines[r.i + 1]?.t ?? deadlineOf(r) + 4) + (nudges()[r.song.id] || 0) + 0.6;
  const step = () => {
    if (!game || game.phase !== "reveal") return;
    const t = ytPlayer.getCurrentTime?.() || 0;
    if (t >= end) return fadeOut();
    loop = requestAnimationFrame(step);
  };
  loop = requestAnimationFrame(step);
}
let fader = 0;
function fadeOut() {
  let v = 100;
  clearInterval(fader);
  fader = setInterval(() => { v -= 10; if (v <= 0) { clearInterval(fader); ytPlayer?.pauseVideo(); ytPlayer?.setVolume(100); } else ytPlayer?.setVolume(v); }, 80);
}

$("replayBtn").addEventListener("click", () => {
  const r = game.rounds[game.idx];
  const from = Math.max(0, r.lines[Math.max(0, r.i - 1)].t + (nudges()[r.song.id] || 0) - 0.3);
  ytPlayer.setVolume(100); ytPlayer.seekTo(from, true); ytPlayer.playVideo();
  playOutLine(r);
});

function showNudge(r) {
  const n = nudges()[r.song.id] || 0;
  $("nudgeVal").textContent = n ? `adjusted ${n > 0 ? "+" : ""}${n.toFixed(1)}s` : "";
}
document.querySelectorAll("[data-nudge]").forEach(b => b.addEventListener("click", () => {
  const r = game.rounds[game.idx], all = nudges();
  // negative = buzzer earlier (the singer got there first), positive = buzzer later
  all[r.song.id] = Math.round(((all[r.song.id] || 0) + +b.dataset.nudge) * 10) / 10;
  store.set(NUDGE_KEY, all); showNudge(r);
}));

$("awardChips").addEventListener("click", e => {
  const b = e.target.closest("button[data-p]"); if (!b) return;
  const on = b.getAttribute("aria-pressed") !== "true";
  b.setAttribute("aria-pressed", on); game.scores[b.dataset.p] += on ? 1 : -1; renderMini();
});

function nextRound() {
  stopLoop(); ytPlayer?.pauseVideo?.();
  if (!game) return;
  game.idx++;
  if (game.idx >= game.rounds.length) return endGame();
  setupRound();
}
function endGame() {
  stopLoop(); ytPlayer?.pauseVideo?.();
  const s = Object.entries(game.scores).sort((a, b) => b[1] - a[1]);
  $("finalScores").innerHTML = s.map(([p, n]) => `<li><span>${esc(p)}</span><span>${n}</span></li>`).join("");
  game.phase = "end";
  show("end");
}
function stopLoop() { cancelAnimationFrame(loop); clearInterval(fader); ytPlayer?.setVolume?.(100); }

$("playBtn").addEventListener("click", startRound);
$("nextBtn").addEventListener("click", nextRound);
$("skipBtn").addEventListener("click", nextRound);
$("quitBtn").addEventListener("click", () => game && endGame());
$("pauseBtn").addEventListener("click", () => {
  if (!game || game.phase !== "live") return;
  game.paused = !game.paused;
  if (game.paused) { ytPlayer.pauseVideo(); stopLoop(); $("pauseBtn").textContent = "Resume"; }
  else { ytPlayer.playVideo(); $("pauseBtn").textContent = "Pause"; tick(); }
});
$("againBtn").addEventListener("click", prepare);
$("homeBtn").addEventListener("click", () => { game = null; show("setup"); });

document.addEventListener("keydown", e => {
  if (e.target.matches("input,select,textarea")) return;
  if (e.code === "Space" || e.code === "Enter") {
    if (game?.phase === "ready") { e.preventDefault(); startRound(); }
    else if (game?.phase === "reveal" && e.target === document.body) { e.preventDefault(); nextRound(); }
  }
});

// ---------- buzzer (a short sound when time's up) ----------
let actx = null;
function buzz() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "square"; o.frequency.value = 196;
    g.gain.setValueAtTime(0.18, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.45);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.45);
  } catch {}
}

// ---------- keep the screen awake ----------
async function requestWake() {
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && game) requestWake(); });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

renderPlayers();

// test hooks
window.__btl = { norm, parseLrc, locateAnswer, isoSecs };
}
