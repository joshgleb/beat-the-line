// Shared helpers: storage, text matching, answer judging, lyrics and YouTube lookups.
const APP_VERSION = "17"; // keep in step with sw.js (btl-v17)
window.BTL = (() => {
  const $ = id => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const show = id => { document.body.dataset.screen = id; document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id)); };

  // Lyrics text normaliser: lower case, no punctuation, "nothing" == "nothin'", digits as words.
  const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const norm = s => " " + String(s).toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(\d|10)\b/g, d => DIGITS[+d])
    .replace(/ing\b/g, "in")
    .replace(/\s+/g, " ").trim() + " ";

  // ---------- judging a spoken or typed answer ----------
  const STOP = new Set(["the", "a", "an", "my", "your", "in", "on", "of", "to", "uh", "um", "its"]);
  const words = s => norm(s).trim().split(" ").filter(w => w && !STOP.has(w));
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  const close = (g, t) => g === t || (t.length >= 4 && lev(g, t) <= (t.length >= 7 ? 2 : 1));
  // Right if every important word of the answer is in the guess (small typos and
  // sound-alikes allowed; extra words are fine, so singing the whole line counts).
  function judge(guess, song) {
    const g = words(guess);
    if (!g.length) return false;
    const gJoined = g.join("");
    return [song.a, ...(song.alt || [])].some(ans => {
      const t = words(ans);
      if (!t.length) return norm(guess) === norm(ans);
      if (t.every(tw => g.some(gw => close(gw, tw)))) return true;
      const tj = t.join(""); return gJoined === tj || (tj.length >= 6 && lev(gJoined, tj) <= 1); // "backstreets back" vs "back streets back"
    });
  }

  // ---------- lyrics (lrclib.net, free, no key) ----------
  function parseLrc(text) {
    const out = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const w = raw.replace(/\[[^\]]*\]/g, "").trim();
      if (!stamps.length || !w) continue;
      for (const m of stamps) out.push({ t: +m[1] * 60 + +m[2], text: w });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  // Every moment the answer is sung → [{i, at}, ...] in song order
  function locateAll(lines, song) {
    const targets = [song.a, ...(song.alt || [])].map(s => norm(s).trim()), hits = [];
    for (let i = 0; i < lines.length; i++) {
      const line = norm(lines[i].text), joined = norm(lines[i].text + " " + (lines[i + 1]?.text || ""));
      for (const tgt of targets) {
        let pos = line.indexOf(" " + tgt + " "), inLine = true;
        if (pos < 0) { pos = joined.indexOf(" " + tgt + " "); inLine = false; if (pos < 0) continue; }
        const next = lines[i + 1]?.t ?? lines[i].t + 4;
        const dur = Math.min(Math.max(next - lines[i].t, 0.5), 8), len = line.length;
        let h;
        if (inLine || pos < len) h = { i, at: lines[i].t + dur * (pos / len) };
        else {
          const nDur = Math.min(Math.max((lines[i + 2]?.t ?? next + 4) - next, 0.5), 8);
          h = { i: i + 1, at: next + nDur * ((pos - len) / norm(lines[i + 1].text).length) };
        }
        if (!hits.length || h.at - hits[hits.length - 1].at > 1) hits.push(h); // same moment found twice via the joined line
        break;
      }
    }
    return hits;
  }
  const locateAnswer = (lines, song) => locateAll(lines, song)[0] || null;
  // Pick when to stop the countdown. With music starting `lead` seconds early, any earlier time
  // the answer is sung must come before the music starts, or it would give the answer away.
  // Among the moments that work, prefer ones well into the song, and vary which one is used.
  function pickHit(hits, lead, minCountdown) {
    const ok = hits.filter((h, k) => h.at >= minCountdown && (k === 0 || (lead && hits[k - 1].at < h.at - lead - 1)));
    const deep = ok.filter(h => h.at >= Math.max(45, lead + 5));
    const pool = deep.length ? deep : ok;
    return pool.length ? pool[Math.random() * pool.length | 0] : null;
  }

  async function fetchLyrics(song, signal) {
    const artist = song.artist.replace(/^\*/, "");
    const url = "https://lrclib.net/api/search?" + new URLSearchParams({ track_name: song.title.replace(/\(.*?\)/g, "").trim(), artist_name: artist });
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error("lyrics " + res.status);
    const aN = norm(artist).trim();
    const list = (await res.json()).filter(r => r.syncedLyrics && !r.instrumental)
      .sort((a, b) => norm(b.artistName).includes(aN) - norm(a.artistName).includes(aN));
    for (const r of list) {
      const lines = parseLrc(r.syncedLyrics);
      if (r.duration && lines.length && lines[lines.length - 1].t < r.duration * 0.5) continue; // squashed or broken timing
      const hits = locateAll(lines, song);
      if (hits.length) return { lines, duration: r.duration, hits, ...hits[0] };
    }
    return null;
  }

  // ---------- YouTube search (needs the user's key) ----------
  const isoSecs = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || ""); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
  async function ytGet(path, params, signal) {
    const r = await fetch("https://www.googleapis.com/youtube/v3/" + path + "?" + new URLSearchParams(params), { signal });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error(j.error.message), { yt: j.error.errors?.[0]?.reason || "error" });
    return j;
  }
  async function findVideo(song, wantDur, key, signal) {
    const q = `${song.artist.replace(/^\*/, "")} ${song.title} audio`;
    const sj = await ytGet("search", { part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "8", q, key }, signal);
    const ids = (sj.items || []).map(i => i.id.videoId).filter(Boolean);
    if (!ids.length) return null;
    const vj = await ytGet("videos", { part: "contentDetails,status,snippet", id: ids.join(","), key }, signal);
    const bad = /\b(live|cover|remix|karaoke|instrumental|sped|slowed|8d|nightcore|reaction|acoustic|tutorial|extended)\b/i;
    return (vj.items || []).filter(it => it.status?.embeddable).map(it => {
      const dur = isoSecs(it.contentDetails.duration), title = it.snippet.title, ch = it.snippet.channelTitle || "";
      let score = -Math.abs(dur - wantDur) * 2;
      if (/ - Topic$/.test(ch)) score += 25;          // plain studio audio
      if (bad.test(title)) score -= 60;
      if (/lyric/i.test(title)) score -= 15;          // would show the answer
      if (/official (music )?video/i.test(title)) score -= 4; // often adds intros
      return { id: it.id, title, dur, score };
    }).sort((a, b) => b.score - a.score)[0] || null;
  }

  // ---------- small extras ----------
  let actx = null;
  function tone(freq, len, type = "square", vol = 0.18) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      actx.resume?.();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + len);
      o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + len);
    } catch {}
  }
  let wake = null;
  async function keepAwake() { try { if (!wake || wake.released) wake = await navigator.wakeLock?.request("screen"); } catch {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && wake) { wake = null; keepAwake(); } });

  return { $, store, esc, shuffle, sleep, show, norm, judge, parseLrc, locateAnswer, locateAll, pickHit, fetchLyrics, findVideo, isoSecs, tone, keepAwake };
})();

// Home screen routing
{
  const { $, show } = BTL;
  const params = new URLSearchParams(location.search);
  $("goAdults").addEventListener("click", () => window.TV.open("adults"));
  $("goKids").addEventListener("click", () => window.TV.open("kids"));
  $("goJoin").addEventListener("click", () => window.Phone.open());
  addEventListener("DOMContentLoaded", () => {
    // Scanned a QR → join that game. Otherwise pick up where this device left off.
    const role = BTL.store.get("btl-role", "");
    if (params.get("join")) window.Phone.open(params.get("join"));
    else if (role === "player" && BTL.store.get("btl-lastcode", "") && BTL.store.get("btl-name", "")) window.Phone.open(null, true);
    else if (role === "tv") window.TV.open();
  });
  document.querySelectorAll("[data-home]").forEach(b => b.addEventListener("click", () => { BTL.store.set("btl-role", ""); location.href = location.pathname + (Net.local ? "?local=1" : ""); }));
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      // check for a new version whenever the app comes back to the front
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // a new version took over: reload right away unless a game is in progress
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded || ["round", "end", "pgame", "loading"].includes(document.body.dataset.screen)) return;
      reloaded = true; location.reload();
    });
  }
  document.querySelectorAll(".version").forEach(el => el.textContent = "Version " + APP_VERSION);
}

// Show unexpected errors on the lobby screen, so a phone screenshot tells us what broke.
addEventListener("error", e => {
  const s = document.getElementById("netStatus");
  if (s && document.getElementById("lobby")?.classList.contains("active") && !/^[A-Z]{4}$/.test(document.getElementById("code")?.textContent || ""))
    s.textContent = "Error: " + (e.message || "unknown") + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "");
});
