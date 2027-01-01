// Shared helpers: storage, text matching, answer judging, lyrics and YouTube lookups.
const APP_VERSION = "56"; // keep in step with sw.js (btl-v55)
window.BTL = (() => {
  const $ = id => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Outside requests give up after 12 seconds so a stuck connection can't freeze the loading screen.
  const timed = (signal, ms = 12000) => AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(ms)].filter(Boolean)) : signal;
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
  // Numbers count whether typed as digits or words: "25" = "twenty-five", "1999" = "nineteen ninety-nine".
  const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const say = n => n < 20 ? ONES[n] : n < 100 ? TENS[n / 10 | 0] + (n % 10 ? " " + ONES[n % 10] : "") :
    n % 1000 === 0 && n < 10000 ? ONES[n / 1000] + " thousand" : n >= 1100 && n < 2100 && n % 100 ? say(n / 100 | 0) + " " + say(n % 100) : String(n);
  const words = s => norm(s).trim().split(" ").flatMap(w => /^\d{1,4}$/.test(w) ? say(+w).split(" ") : [w]).filter(w => w && !STOP.has(w));
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swapped letters
    }
    return d[m][n];
  }
  // Spelling shouldn't cost anyone a point: about one slip per 3-4 letters, plus spellings that sound the same.
  const tol = n => n <= 3 ? 0 : n <= 5 ? 1 : n <= 8 ? 2 : 3;
  const sound = w => w.replace(/ph/g, "f").replace(/(.)\1+/g, "$1").replace(/[ckq]+/g, "k").replace(/[sz]+/g, "s").replace(/[gj]/g, "j")
    .replace(/(?!^)[aeiouyhw]+/g, "");
  const close = (g, t) => g === t || lev(g, t) <= tol(t.length) || lev(g.replace(/ng$/, "n"), t) <= tol(t.length) ||
    (t.length >= 4 && sound(g) === sound(t)) || (t.length >= 7 && lev(sound(g), sound(t)) <= 1);
  // Right if every important word of the answer is in the guess (small typos and
  // sound-alikes allowed; extra words are fine, so singing the whole line counts).
  function judge(guess, song) {
    const g = words(guess), rights = [song.a, ...(song.alt || [])];
    // Answers that are only little words ("in", "on", "to") must be typed as they are.
    if (!g.length) return !!norm(guess).trim() && rights.some(ans => !words(ans).length && norm(guess) === norm(ans));
    const gJoined = g.join("");
    const ok = rights.some(ans => {
      const t = words(ans);
      if (!t.length) return norm(guess) === norm(ans);
      if (t.every(tw => g.some(gw => close(gw, tw)))) return true;
      const tj = t.join(""); return gJoined === tj || lev(gJoined, tj) <= tol(tj.length); // "backstreets back" vs "back streets back"
    });
    if (!ok) return false;
    // Loose spelling must never turn a wrong answer into a right one: a guess nearer one of the
    // song's wrong choices than to the real answer doesn't count.
    const gap = x => lev(gJoined, words(x).join(""));
    const best = Math.min(...rights.map(gap));
    return !(song.c || []).some(c => words(c).join("") === gJoined || gap(c) < best);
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
    return contextHits(lines, song, hits);
  }
  const locateAnswer = (lines, song) => locateAll(lines, song)[0] || null;
  // Keep only the moments that match what the question describes. The answer word can be sung in other
  // lines too ("snow" all through a Christmas song); those would stop the countdown at the wrong line.
  // Each moment is scored by how many of the question's own words are sung around it.
  const CTX_STOP = new Set("what who whom where when why how which does do did is are was were be been and but so or if then than that this these those there here i im me my you youre your he hes him his she shes her they them their we our us it its a an the of to in on at for with from by as up out about into over all just not no yes oh ooh yeah says say sings sing sang wants want will would can could cant wont dont gonna got get gets like one".split(" "));
  function contextHits(lines, song, hits) {
    if (!hits || hits.length < 2 || !lines) return hits;
    const ans = new Set(norm([song.a, ...(song.alt || [])].join(" ")).trim().split(" "));
    const q = [...new Set(norm((song.lq || song.q).replace(/^\(.*?\)/, "")).trim().split(" ").filter(w => w.length > 2 && !CTX_STOP.has(w) && !ans.has(w)))];
    if (!q.length) return hits;
    // The answer's own line counts double, the line before once (questions often quote the set-up line).
    const score = h => { const own = norm(lines[h.i]?.text || ""), prev = norm(lines[h.i - 1]?.text || ""); return q.reduce((n, w) => n + (own.includes(" " + w + " ") ? 2 : prev.includes(" " + w + " ") ? 1 : 0), 0); };
    const scored = hits.map(h => ({ h, s: score(h) })), best = Math.max(...scored.map(x => x.s));
    if (!best) return hits; // question is all paraphrase: nothing to go on
    return scored.filter(x => x.s >= Math.ceil(best * 0.75)).map(x => x.h);
  }
  // Pick when to stop the countdown. With music starting `lead` seconds early, any earlier time
  // the answer is sung must come before the music starts, or it would give the answer away.
  // Among the moments that work, prefer ones well into the song, and vary which one is used.
  function pickHit(hits, lead, minCountdown) {
    const ok = hits.filter((h, k) => h.at >= minCountdown && (k === 0 || (lead && hits[k - 1].at < h.at - lead - 1)));
    const deep = ok.filter(h => h.at >= Math.max(45, lead + 5));
    const pool = deep.length ? deep : ok;
    return pool.length ? pool[Math.random() * pool.length | 0] : null;
  }

  async function fetchLyrics(song, signal) { return (await lyricOptions(song, signal, true))[0] || null; }
  // Every usable synced-lyrics version of a song (different recordings have different timing).
  async function lyricOptions(song, signal, firstOnly) {
    const artist = song.artist.replace(/^\*/, "");
    const url = "https://lrclib.net/api/search?" + new URLSearchParams({ track_name: song.title.replace(/\(.*?\)/g, "").trim(), artist_name: artist });
    // The lyrics site turns away quick bursts of requests: wait and try again (up to 4 times) instead of skipping the song.
    let res = null;
    for (let t = 0; t < 4; t++) {
      try { res = await fetch(url, { signal: timed(signal) }); if (res.ok) break; if (res.status < 429 && res.status !== 408) break; }
      catch (e) { if (signal?.aborted) throw e; res = null; }
      await sleep(1500 * (t + 1));
    }
    if (!res?.ok) throw new Error("lyrics " + (res?.status || "network"));
    const aN = norm(artist).trim();
    const OTHER = /\b(japanese|korean|spanish|espa[nñ]ol|castellano|latino|fran[cç]ais|french|deutsch|german|italiano|portugu[eê]s|reprise)\b/i;
    const list = (await res.json()).filter(r => r.syncedLyrics && !r.instrumental && !(OTHER.test(r.trackName + " " + r.albumName) && !OTHER.test(song.title)))
      .sort((a, b) => norm(b.artistName).includes(aN) - norm(a.artistName).includes(aN));
    const out = [];
    for (const r of list) {
      const lines = parseLrc(r.syncedLyrics);
      if (r.duration && lines.length && lines[lines.length - 1].t < r.duration * 0.5) continue; // squashed or broken timing
      const hits = locateAll(lines, song);
      if (hits.length) { out.push({ lines, duration: r.duration, hits, ...hits[0] }); if (firstOnly) break; }
    }
    return out;
  }

  // ---------- YouTube search (needs the user's key) ----------
  const isoSecs = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || ""); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
  async function ytGet(path, params, signal) {
    const r = await fetch("https://www.googleapis.com/youtube/v3/" + path + "?" + new URLSearchParams(params), { signal: timed(signal) });
    const j = await r.json();
    if (j.error) {
      let yt = j.error.errors?.[0]?.reason || "error";
      // A used-up daily search limit comes back as 429 / rateLimitExceeded, not only quotaExceeded.
      if (j.error.code === 429 || /quota|rateLimit|dailyLimit/i.test(yt) || j.error.status === "RESOURCE_EXHAUSTED") yt = "quotaExceeded";
      throw Object.assign(new Error(j.error.message), { yt });
    }
    return j;
  }
  async function checkVideo(id, wantDur, key, signal) {
    const vj = await ytGet("videos", { part: "contentDetails,status", id, key }, signal);
    const it = vj.items?.[0];
    return !!it && it.status?.embeddable !== false && (!wantDur || Math.abs(isoSecs(it.contentDetails.duration) - wantDur) <= 5);
  }
  async function findVideo(song, wantDur, key, signal) {
    const q = `${song.artist.replace(/^\*/, "")} ${song.title} audio`;
    const sj = await ytGet("search", { part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "8", q, key }, signal);
    const ids = (sj.items || []).map(i => i.id.videoId).filter(Boolean);
    if (!ids.length) return null;
    const vj = await ytGet("videos", { part: "contentDetails,status,snippet", id: ids.join(","), key }, signal);
    const nameWords = norm(song.title.replace(/\(.*?\)/g, "")).trim().split(" ").filter(w => w.length > 2 && !["the", "and", "you", "your"].includes(w)).slice(0, 3);
    const bad = /\b(live|cover|remix|karaoke|instrumental|sped|slowed|8d|nightcore|reaction|acoustic|tutorial|extended)\b/i;
    return (vj.items || []).filter(it => it.status?.embeddable).map(it => {
      const dur = isoSecs(it.contentDetails.duration), title = it.snippet.title, ch = it.snippet.channelTitle || "";
      let score = -Math.abs(dur - wantDur) * 2;
      if (/ - Topic$/.test(ch)) score += 25;          // plain studio audio
      if (bad.test(title)) score -= 60;
      if (/lyric/i.test(title)) score -= 15;          // would show the answer
      if (/official (music )?video/i.test(title)) score -= 4; // often adds intros
      return { id: it.id, title, dur, score };
    })
      // Accuracy over speed: a different recording (other length) has different timing, and a video without
      // the song's name in its title may be a compilation or another song. Skip those; the game picks another song.
      .filter(v => (!wantDur || Math.abs(v.dur - wantDur) <= 5) && nameWords.filter(w => norm(v.title).includes(" " + w + " ")).length >= Math.ceil(nameWords.length / 2))
      .sort((a, b) => b.score - a.score)[0] || null;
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
  // the page's one audio context (iPhone: it works once a tap has started it, as tone() does)
  function audio() { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume?.(); return actx; }
  // The lightning round's thunderclap, made in code: a bright crack, then a low rumble that rolls away (about 3 s).
  function thunder(vol = 0.5) {
    try {
      const c = audio(), t0 = c.currentTime, sr = c.sampleRate;
      const crack = c.createBuffer(1, Math.floor(sr * 0.35), sr), cd = crack.getChannelData(0);
      for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / cd.length, 3);
      const len = 3.2, roll = c.createBuffer(1, Math.floor(sr * len), sr), rd = roll.getChannelData(0);
      let last = 0;
      for (let i = 0; i < rd.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; rd[i] = last * 3.5; } // brown noise
      const a = c.createBufferSource(), hp = c.createBiquadFilter(), ag = c.createGain();
      a.buffer = crack; hp.type = "highpass"; hp.frequency.value = 1200; ag.gain.value = vol * 0.9;
      a.connect(hp).connect(ag).connect(c.destination); a.start(t0);
      const b = c.createBufferSource(), lp = c.createBiquadFilter(), bg = c.createGain();
      b.buffer = roll; lp.type = "lowpass";
      lp.frequency.setValueAtTime(900, t0); lp.frequency.exponentialRampToValueAtTime(140, t0 + len);
      bg.gain.setValueAtTime(0.0001, t0); bg.gain.exponentialRampToValueAtTime(vol, t0 + 0.12);
      bg.gain.exponentialRampToValueAtTime(vol * 0.45, t0 + 0.7); bg.gain.exponentialRampToValueAtTime(vol * 0.8, t0 + 1.1);
      bg.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      b.connect(lp).connect(bg).connect(c.destination); b.start(t0 + 0.04);
    } catch {}
  }
  let wake = null;
  async function keepAwake() { try { if (!wake || wake.released) wake = await navigator.wakeLock?.request("screen"); } catch {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && wake) { wake = null; keepAwake(); } });

  return { timed, lyricOptions, $, store, esc, shuffle, sleep, show, norm, judge, parseLrc, locateAnswer, locateAll, contextHits, pickHit, fetchLyrics, findVideo, checkVideo, isoSecs, tone, audio, thunder, keepAwake };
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
    navigator.serviceWorker.register((window.BTL_ROOT || "") + "sw.js", { updateViaCache: "none" }).then(reg => {
      // check for a new version whenever the app comes back to the front
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // A new version took over: reload, but only from the home screen (never while someone is joining, in the lobby or playing),
    // and not on a first visit, when this page is already the newest version (it would wipe the name a new guest is typing).
    let reloaded = false; const hadOne = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded || !hadOne || (document.body.dataset.screen || "home") !== "home" || document.body.classList.contains("intro-on") || window.BTL_INTRO_BUSY?.()) return; // not during the opening, or while its song plays on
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
