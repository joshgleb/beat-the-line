// Apple Music for the beta: find each song in Apple's catalog and play it with MusicKit.
// The player below answers the same calls the game makes to the YouTube player, so the game logic is shared.
window.AM = (() => {
  const API = "https://api.music.apple.com/v1/catalog/";
  const token = () => window.BTL_APPLE?.token || "";
  let music = null, loading = null;

  function load() {
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const go = async () => {
        try {
          // suppressErrorDialog: Apple's own pop-up ("MEDIA_SESSION: NotSupportedError…") blocks the TV mid-party; the game handles a failed song itself
          await MusicKit.configure({ developerToken: token(), app: { name: "Beat the Line", build: "1" }, suppressErrorDialog: true });
          music = MusicKit.getInstance(); resolve(music);
        } catch (e) { reject(e); }
      };
      if (window.MusicKit) go(); else document.addEventListener("musickitloaded", go, { once: true });
      setTimeout(() => reject(new Error("Apple Music didn't load")), 20000);
    });
    return loading;
  }
  const signedIn = () => !!music?.isAuthorized;
  async function signIn() { await load(); if (!music.isAuthorized) await music.authorize(); return music.isAuthorized; }
  const storefront = () => music?.storefrontId || "us";

  // ---------- catalog search: the studio recording whose length matches the synced lyrics ----------
  const norm = s => " " + String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim() + " ";
  const BAD = /\b(live|cover|remix(?:ed|es)?|karaoke|instrumental|sped|slowed|8d|nightcore|acoustic|tribute|made famous|in the style|re-?recorded|demo|a cappella|acc?app?ella|reprise)\b/i;
  // a film's soundtrack in another language (Disney's Spanish, Japanese... editions), or a story album with narration over the songs
  const OTHER = /\b(japanese|korean|mandarin|cantonese|chinese|thai|hindi|tamil|spanish|espa[nñ]ol|castellano|latino|latinoamericano|banda sonora|bande originale|fran[cç]ais|french|deutsch|german|italiano|italian|portugu[eê]s|brasil|polski|nederlands|dutch|songs and story|read-?along|storyteller|story ?book)\b/i;
  async function search(song, wantDur, signal) {
    const title = song.title.replace(/\(.*?\)/g, "").trim(), artist = song.artist.replace(/^\*/, "");
    const url = `${API}${storefront()}/search?types=songs&limit=20&term=${encodeURIComponent(title + " " + artist)}`;
    // Apple turns away quick bursts (sometimes as "not allowed"): wait and try again before giving up.
    let r = null;
    for (let t = 0; t < 4; t++) {
      r = await fetch(url, { headers: { Authorization: "Bearer " + token() }, signal: BTL.timed(signal, 12000) });
      if (r.ok || ![401, 403, 429, 500, 502, 503].includes(r.status)) break;
      await BTL.sleep(2500 * (t + 1));
    }
    if (!r.ok) { const e = new Error("Apple Music " + r.status); e.am = r.status; throw e; }
    const items = (await r.json()).results?.songs?.data || [];
    const wants = [wantDur].flat().filter(Boolean); // the lengths of the synced-lyrics versions we have
    const words = norm(title).trim().split(" ").filter(w => w.length > 2 && !["the", "and", "you", "your"].includes(w)).slice(0, 4);
    const who = norm(artist).trim().split(" ").filter(w => w.length > 1 && w !== "the")[0] || "";
    return items.map(it => {
      const a = it.attributes || {}, dur = (a.durationInMillis || 0) / 1000, name = a.name || "";
      const gap = wants.length ? Math.min(...wants.map(d => Math.abs(dur - d))) : 0; // no lengths given: any recording
      let score = -gap * 2;
      // a live, remixed or covered take (but not a song whose own title has the word: "Live and Let Die")
      const off = s => BAD.test(String(s).toLowerCase().split(title.toLowerCase()).join(" "));
      if (off(name) || off(a.albumName || "")) score -= 60;
      const other = s => OTHER.test(String(s).toLowerCase().split(title.toLowerCase()).join(" "));
      if (other(name) || other(a.albumName || "")) score -= 60;
      if (/\b(edit|version|mix)\b/i.test(name)) score -= 3; // prefer the plain album cut when lengths tie
      if (/\[|\bfeat\.|\(with /i.test(name)) score -= 3; // ...and the version without guest verses or extra tags
      if (/\b(hits|best of|collection|essentials?|anthology|compilation|now that|\d0'?s)\b/i.test(a.albumName || "") && !norm(a.albumName || "").includes(norm(artist))) score -= 2; // the band's own album over a various-artists mix
      const an = norm(a.artistName || "").trim(), want = norm(artist).trim();
      if (an === want || an.startsWith(want + " and ") || an.startsWith(want + ",")) score += 4; // "Band Aid", not "Band Aid II"
      if (who && norm(a.artistName || "").includes(" " + who)) score += 20; else score -= 40;
      return { id: it.id, dur, gap, name, artist: a.artistName, score, art: (a.artwork?.url || "").replace("{w}", "300").replace("{h}", "300") };
    })
      // Accuracy over speed: a different recording (other length) has different timing.
      .filter(v => (!wants.length || v.gap <= 4) && words.filter(w => norm(v.name).includes(" " + w + " ")).length >= Math.ceil(words.length / 2) && v.score > -30)
      .sort((a, b) => b.score - a.score)[0] || null;
  }

  // ---------- a player that looks like the YouTube one to the game ----------
  // Apple takes a few seconds to load a song, and an iPhone only lets it start from a tap. So:
  //  - the round's start point is kept until the song is really playing there (a first try that didn't go
  //    through, or a tap while it was still loading, used to start the song from the top);
  //  - while it's loading, a second play() is not sent (that restarted it);
  //  - getPlayerState() says "buffering" (3) while it loads, so the game waits instead of asking for a tap.
  const dlog = t => { try { window.BTL_LOG?.("song: " + t); } catch {} }; // on screen with ?debug=1
  function player(onError) {
    let target = null, volume = 1, want = false, fixing = false, queuing = null;
    const PS = () => window.MusicKit?.PlaybackStates || { loading: 1, playing: 2, seeking: 6, waiting: 8, stalled: 9 };
    const loading = () => [PS().loading, PS().seeking, PS().waiting, PS().stalled].includes(music.playbackState);
    const art = src => { const el = document.getElementById("yt"); if (el) el.innerHTML = src ? `<img class="am-art" src="${src}" alt="">` : ""; };
    const toTarget = () => { // playing: make sure it's at the start point, quietly; then the sound comes up
      const t = target; target = null;
      if (fixing) return;
      if (t == null || Math.abs((music.currentPlaybackTime || 0) - t) <= 1.5) { music.volume = volume; return; }
      fixing = true; music.volume = 0;
      Promise.resolve(music.seekToTime(t)).catch(() => {}).finally(() => { fixing = false; music.volume = volume; });
    };
    music.addEventListener("playbackStateDidChange", () => {
      const S = window.MusicKit?.PlaybackStates || {}; dlog(`${Object.keys(S).find(k => S[k] === music.playbackState) || music.playbackState} at ${(music.currentPlaybackTime || 0).toFixed(1)}s`);
      if (!music.isPlaying) return;
      document.getElementById("tapHint").hidden = true; document.getElementById("playerWrap").classList.remove("big"); document.body.classList.remove("need-tap");
      toTarget();
    });
    music.addEventListener("mediaPlaybackError", e => { dlog(`error ${e?.errorCode || e?.reason || e?.name || ""} ${e?.description || e?.message || ""}`.slice(0, 110)); onError?.(); });
    const P = {
      async cueVideoById({ videoId, startSeconds = 0, art: a }) {
        target = startSeconds; want = false; art(a); dlog(`queue ${videoId} at ${Math.round(startSeconds)}s${music.isAuthorized ? "" : " (not signed in)"}`);
        // startTime: newer MusicKit starts the song there; otherwise it's moved there once it plays
        const q = queuing = Promise.resolve(music.setQueue({ song: videoId, startPlaying: false, startTime: startSeconds })).catch(() => { onError?.(); });
        await q; if (queuing === q) queuing = null;
      },
      async loadVideoById(o) { const c = P.cueVideoById(o); want = true; await c; P.playVideo(true); }, // wanted while it loads: no tap asked for yet. (true: play() is sent even while Apple says it's loading the new song; it hasn't been asked yet)
      seekTo(t) { if (music.isPlaying) { target = null; Promise.resolve(music.seekToTime(t)).catch(() => {}); } else target = t; },
      playVideo(tapped) {
        want = true;
        if (music.isPlaying) return toTarget();
        if (loading() && !tapped) return; // already on its way: asking again restarts it from the top (a tap on a stuck song still tries)
        if (target != null && Math.abs((music.currentPlaybackTime || 0) - target) > 1.5) music.volume = 0; // don't let the intro be heard before the jump
        dlog("play" + (tapped ? " (tap)" : ""));
        const go = () => Promise.resolve(music.play()).catch(err => dlog("play refused: " + (err?.name || err))); // turned down? the game asks for a tap
        if (queuing) queuing.then(go); else go(); // straight away, while the tap still counts as a tap
      },
      pauseVideo() { want = false; try { music.pause(); } catch {} },
      getCurrentTime() { return music.currentPlaybackTime || 0; },
      getPlayerState() { return music.isPlaying ? 1 : want && (loading() || queuing) ? 3 : 2; },
      setVolume(v) { volume = Math.max(0, Math.min(1, v / 100)); if (!fixing) music.volume = volume; },
      unMute() {},
    };
    return P;
  }

  // ---------- Apple's 30-second preview of a song: plain audio, no sign-in, no MusicKit (the opening plays it) ----------
  async function previewUrl(id, song, lengths) {
    const get = async sid => {
      const r = await fetch(`${API}${storefront()}/songs/${sid}`, { headers: { Authorization: "Bearer " + token() }, signal: BTL.timed(undefined, 12000) });
      if (!r.ok) throw new Error("Apple Music " + r.status);
      return (await r.json()).data?.[0]?.attributes?.previews?.[0]?.url || "";
    };
    try { const u = await get(id); if (u) return u; } catch {}
    const v = song && await search(song, lengths); // not in this country's catalog under that number: the same recording by name and length
    return v ? get(v.id) : "";
  }

  return { load, signIn, signedIn, search, player, previewUrl };
})();
