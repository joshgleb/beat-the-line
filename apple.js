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
          await MusicKit.configure({ developerToken: token(), app: { name: "Beat the Line", build: "1" } });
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
  const BAD = /\b(live|cover|remix(?:ed|es)?|karaoke|instrumental|sped|slowed|8d|nightcore|acoustic|tribute|made famous|in the style|re-?recorded|demo|a cappella)\b/i;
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
      const gap = Math.min(...wants.map(d => Math.abs(dur - d)));
      let score = -gap * 2;
      // a live, remixed or covered take (but not a song whose own title has the word: "Live and Let Die")
      const off = s => { const m = String(s).match(BAD); return m && !new RegExp("\\b" + m[1] + "\\b", "i").test(title); };
      if (off(name) || off(a.albumName || "")) score -= 60;
      if (/\b(edit|version|mix)\b/i.test(name)) score -= 3; // prefer the plain album cut when lengths tie
      if (/\[|\bfeat\.|\(with /i.test(name)) score -= 3; // ...and the version without guest verses or extra tags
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
  function player(onError) {
    let pendingSeek = null, volume = 1, seeking = false;
    const art = src => { const el = document.getElementById("yt"); if (el) el.innerHTML = src ? `<img class="am-art" src="${src}" alt="">` : ""; };
    music.addEventListener("playbackStateDidChange", () => { if (music.isPlaying) { document.getElementById("tapHint").hidden = true; document.getElementById("playerWrap").classList.remove("big"); } });
    music.addEventListener("mediaPlaybackError", () => onError?.());
    const P = {
      async cueVideoById({ videoId, startSeconds = 0, art: a }) {
        pendingSeek = startSeconds; art(a);
        try { await music.setQueue({ song: videoId, startPlaying: false }); } catch { onError?.(); }
      },
      async loadVideoById(o) { await P.cueVideoById(o); P.playVideo(); },
      seekTo(t) { if (music.isPlaying) music.seekToTime(t).catch(() => {}); else pendingSeek = t; },
      playVideo() {
        const seekTo = pendingSeek; pendingSeek = null;
        if (seekTo != null) { seeking = true; music.volume = 0; } // jump to the start point before anyone hears the intro
        const p = music.play(); // straight away, while the tap still counts as a tap
        Promise.resolve(p).then(async () => {
          if (seekTo != null && Math.abs((music.currentPlaybackTime || 0) - seekTo) > 1) await music.seekToTime(seekTo);
        }).catch(() => {}).finally(() => { seeking = false; music.volume = volume; });
      },
      pauseVideo() { try { music.pause(); } catch {} },
      getCurrentTime() { return music.currentPlaybackTime || 0; },
      getPlayerState() { return music.isPlaying ? 1 : 2; },
      setVolume(v) { volume = Math.max(0, Math.min(1, v / 100)); if (!seeking) music.volume = volume; },
      unMute() {},
    };
    return P;
  }

  return { load, signIn, signedIn, search, player };
})();
