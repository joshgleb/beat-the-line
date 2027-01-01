// A stand-in MusicKit for the intro test: real time, signed in, fires time updates while playing.
// Options in window.__MK: authorized, honour (setQueue's startTime is used), playDelay (ms before it really plays), queueDelay,
// refuse (how many play() calls are turned down, as an iPhone does when it doesn't count the tap),
// failAt (song time in seconds where Apple drops the song once, with a mediaPlaybackError),
// gestureOnly (play() is turned down outside a tap, as an iPhone can do).
(function () {
  const o = Object.assign({ authorized: true, honour: true, playDelay: 0, queueDelay: 0 }, window.__MK || {});
  let base = 0, playing = false, since = 0, vol = 1, failed = false; const ls = {};
  let lastTap = -1e9; document.addEventListener('click', () => { lastTap = performance.now(); }, true); // an iPhone only counts a play() inside a tap
  const now = () => playing ? base + (performance.now() - since) / 1000 : base;
  const fire = n => (ls[n] || []).slice().forEach(f => { try { f(); } catch (e) { console.error(e); } });
  const inst = {
    get isAuthorized() { return o.authorized; }, storefrontId: 'us',
    get volume() { return vol; }, set volume(v) { vol = v; (window.__vols = window.__vols || []).push(Math.round(v * 100) / 100); },
    get isPlaying() { return playing; }, get currentPlaybackTime() { return now(); }, get playbackState() { return playing ? 2 : 3; },
    deferPlayback() { window.__deferred = (window.__deferred || 0) + 1; },
    authorize() { o.authorized = true; return Promise.resolve('tok'); },
    setQueue(q) { window.__queued = { song: q.song, startTime: q.startTime }; base = o.honour ? (q.startTime || 0) : 0; playing = false; return new Promise(r => setTimeout(r, o.queueDelay)); },
    play() { window.__plays = (window.__plays || 0) + 1; if (o.refuse > 0) { o.refuse--; return Promise.reject(new Error('NotAllowedError')); } if (o.gestureOnly && performance.now() - lastTap > 1000) { window.__refusedNoTap = (window.__refusedNoTap || 0) + 1; return Promise.reject(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' })); } const go = () => { base = now(); since = performance.now(); playing = true; fire('playbackStateDidChange'); }; if (o.playDelay) setTimeout(go, o.playDelay); else go(); return Promise.resolve(); },
    pause() { base = now(); playing = false; window.__paused = (window.__paused || 0) + 1; fire('playbackStateDidChange'); },
    seekToTime(s) { base = s; since = performance.now(); window.__lastSeek = s; return new Promise(r => setTimeout(r, 120)); },
    addEventListener(n, f) { (ls[n] = ls[n] || []).push(f); }, removeEventListener(n, f) { ls[n] = (ls[n] || []).filter(x => x !== f); },
  };
  setInterval(() => {
    if (o.failAt && playing && !failed && now() >= o.failAt) { failed = true; base = now(); playing = false; window.__failedAt = base; fire('mediaPlaybackError'); fire('playbackStateDidChange'); return; }
    if (playing) fire('playbackTimeDidChange');
  }, 250);
  window.MusicKit = { configure(c) { window.__cfg = c; return Promise.resolve(inst); }, getInstance() { return inst; }, PlaybackStates: { loading: 1, playing: 2, paused: 3, seeking: 6, waiting: 8, stalled: 9 } };
  setTimeout(() => document.dispatchEvent(new Event('musickitloaded')), 20);
})();
