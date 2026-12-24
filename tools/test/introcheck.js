// The opening (Apple Music copy): Apple's 30-second preview played by the browser (never MusicKit), the pictures on the beat,
// the hand-off, the music playing on quieter under the setup screens and stopping when a game starts, and the slow, failed,
// muted, skipped and each-visit paths. The preview here is a stand-in (see tapbase.js): this Chromium can't decode AAC.
process.env.FAKEMK = process.env.FAKEMK || 'fakemk-intro.js';
const [W, H] = (process.env.WH || '852x393').split('x').map(Number), UP = process.env.UPWH || '430x932';
const base = `http://localhost:${+process.env.PORT || 8766}/beta/`;
const BEAT = 0.438, P1 = 1.7329, PH = n => P1 + n * 16 * BEAT;
let bad = 0; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) bad++; };
const b = chromium.launch();
async function open(name, { mk = {}, wh = [W, H], url = '?local=1&intro=1', store = {}, reduced, audio } = {}) {
  const ctx = await (await b).newContext({ viewport: { width: wh[0], height: wh[1] }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([mk, st]) => { window.__MK = mk; if (!sessionStorage.__seeded) { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.__seeded = 1; } }, [mk, store]);
  const pg = await ctx.newPage(); await mocks(pg);
  if (audio) await pg.route('https://audio-ssl.itunes.apple.com/**', audio);
  await pg.goto(base + url); await pg.waitForTimeout(300);
  pg.shot = n => pg.screenshot({ path: `${out}vis/intro-${name}-${n}.png` });
  return { ctx, pg };
}
const probe = pg => pg.evaluate(() => {
  const I = document.getElementById('intro'), S = window.BTL_INTRO_STATE?.() || {};
  const vis = [...(I?.querySelectorAll('.i-word,.i-cut,.i-logo') || [])].filter(e => +getComputedStyle(e).opacity > .5).map(e => e.classList.contains('i-cut') ? e.querySelector('b').textContent : e.classList.contains('i-logo') ? 'LOGO' : e.textContent);
  const ref = I?.getAnimations({ subtree: true }).find(a => a.animationName === 'iClear'), m = document.querySelector('.i-mute');
  return { intro: !!I, go: !!I?.classList.contains('go'), vis: vis.join('+'), note: I?.querySelector('.i-note')?.textContent ?? null,
    playing: !!S.playing, gain: S.gain, ctx: S.ctx, drift: ref && S.playing && I.classList.contains('go') && S.pos > 0 ? Math.round(S.pos * 1000 - ref.currentTime) : null,
    mute: m && !m.hidden ? (m.getAttribute('aria-pressed') === 'true' ? 'off' : 'on') : 'hidden', screen: document.body.dataset.screen || 'home',
    homeLogo: +getComputedStyle(document.querySelector('#home .brand h1')).opacity, again: !!document.querySelector('.i-again'),
    state: I?.dataset.state || null, pill: I?.querySelector('.i-pill')?.textContent ?? null, alt: !!I && !I.querySelector('.i-alt').hidden,
    mk: { queued: !!window.__queued, plays: window.__plays || 0 } };
});
const waitNote = (pg, t, ms = 6000) => pg.waitForFunction(t => document.querySelector('.i-note')?.textContent.includes(t), t, { timeout: ms }).then(() => true, () => false);
async function timeline(pg, at, shots = {}) { // samples after the music starts, in ms (on a busy computer the sound can start late: the pictures wait for it)
  await pg.click('.i-wait');
  const pos = await pg.waitForFunction(() => { const p = window.BTL_INTRO_STATE?.().pos; return p != null && p >= 0 && p; }, null, { timeout: 6000 }).then(h => h.jsonValue(), () => 0);
  const t0 = Date.now() - pos * 1000; const res = {};
  for (const t of at) { const w = t - (Date.now() - t0); if (w > 0) await pg.waitForTimeout(w); res[t] = await probe(pg); if (shots[t]) await pg.shot(shots[t]); }
  return res;
}
const untouched = p => !p.mk.queued && !p.mk.plays;

(async () => {
  // A. Music, sideways TV, home screen
  { const { ctx, pg } = await open('music');
    ok(await waitNote(pg, 'Sound on'), 'A tap screen: the preview is fetched and ready ("Sound on")');
    await pg.shot('0-tap');
    const r = await timeline(pg, [250, 1100, 2000, 4150, 6400, 7300, 8000, 8800, 10600], { 250: '1-words', 2000: '2-cut', 6400: '3-cut', 7300: '4-drop', 8800: '5-glide', 10600: '6-home' });
    for (const [t, p] of Object.entries(r)) console.log(`     ${String(t).padStart(5)}ms  ${p.vis || (p.intro ? '(clearing)' : '(gone)')}  drift=${p.drift}  playing=${p.playing} gain=${p.gain} mute=${p.mute}`);
    const snd = await pg.evaluate(() => window.BTL_INTRO_SOUND);
    ok(Math.abs(snd.at - PH(1)) < .01 && Math.abs(snd.loopStart - PH(0)) < .01 && Math.abs(snd.loopEnd - PH(3)) < .01, `A the music starts on the 2nd phrase (${snd.at.toFixed(2)} s) and loops ${snd.loopStart.toFixed(2)}–${snd.loopEnd.toFixed(2)} s, on the beat`);
    ok(r[250].vis === 'You know' && r[1100].vis === 'Prove' && r[2000].vis === 'Pop Star' && r[4150].vis === 'Girl Power' && r[6400].vis === 'Country Queen' && r[7300].vis === 'LOGO', 'A the words, the 12 characters and the logo land on their beats');
    ok(Object.entries(r).every(([t, p]) => +t < 1000 || p.drift == null || Math.abs(p.drift) < 60), 'A the pictures stay with the music (drift under 60 ms)');
    const end = r[10600];
    ok(!end.intro && end.screen === 'home' && end.homeLogo === 1 && end.playing && end.mute === 'on', 'A hand-off: the intro is gone, the home screen and its logo show, the music plays on, the sound button stays');
    await pg.waitForTimeout(3200); let p = await probe(pg);
    ok(p.playing && Math.abs(p.gain - .5) < .05, `A under the home screen it plays on at half volume (gain ${p.gain})`);
    ok(untouched(p), `A Apple's player (MusicKit) is never touched by the opening (queued ${p.mk.queued}, plays ${p.mk.plays})`);
    await pg.click('#goAdults'); await pg.waitForTimeout(800); p = await probe(pg);
    ok(p.screen === 'lobby' && p.playing, 'A it plays on in the lobby');
    await pg.evaluate(() => BTL.show('loading')); await pg.waitForTimeout(1300); p = await probe(pg);
    ok(!p.playing && p.mute === 'hidden' && p.gain < .02, 'A a game starting fades it out and hides the sound button');
    await pg.evaluate(() => BTL.show('lobby'));
    await ctx.close(); }
  // B. Tapped while the preview is still loading: "Starting the music…", then straight in
  { const { ctx, pg } = await open('early', { audio: async r => { await new Promise(s => setTimeout(s, 2500)); r.fallback(); } });
    let p = await probe(pg); ok(p.pill === 'Tap to start' && !p.note, `B "Tap to start" at once, with no loading message (note "${p.note}")`);
    await pg.click('.i-wait'); await pg.waitForTimeout(300); p = await probe(pg);
    ok(p.state === 'starting' && p.pill === 'Starting the music…', `B an early tap: "${p.pill}"`);
    await pg.waitForFunction(() => document.getElementById('intro')?.classList.contains('go'), null, { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(1500); p = await probe(pg);
    ok(p.go && p.playing && p.drift != null && Math.abs(p.drift) < 60, `B the intro starts with the music once it's ready (drift ${p.drift} ms)`);
    await ctx.close(); }
  // C. The preview doesn't load: a silent intro, said plainly
  { const { ctx, pg } = await open('nomusic', { audio: r => r.fulfill({ status: 404, body: '' }) });
    ok(await waitNote(pg, "didn't load"), 'C no preview: "The music didn\'t load, so this one is silent"');
    await pg.click('.i-wait'); await pg.waitForTimeout(600); let p = await probe(pg);
    ok(p.go && !p.playing, 'C the tap runs the intro silently');
    await pg.waitForTimeout(10500); p = await probe(pg); ok(!p.intro && p.mute === 'hidden', 'C hand-off with no sound button');
    await ctx.close(); }
  // D. Sound off (the button on the tap screen, remembered)
  { const { ctx, pg } = await open('muted', { store: { 'btl-intro-mute': true } });
    ok(await waitNote(pg, 'Sound is off'), 'D sound off: "Sound is off"');
    await pg.click('.i-wait'); await pg.waitForTimeout(600); const p = await probe(pg);
    ok(p.go && !p.playing, 'D the intro runs silently');
    await ctx.close(); }
  // E. Each visit: a reload doesn't replay it, a new visit (new tab) does
  { const { ctx, pg } = await open('visit', { url: '?intro=1' });
    await waitNote(pg, 'Sound on'); await pg.click('.i-skip'); await pg.waitForTimeout(300);
    await pg.goto(base); await pg.waitForTimeout(800); let p = await probe(pg); ok(!p.intro, 'E a reload in the same visit: no intro');
    const pg2 = await ctx.newPage(); await mocks(pg2); await pg2.goto(base); await pg2.waitForTimeout(800);
    p = await probe(pg2); ok(p.intro, 'E opening the app again (a new tab): the intro');
    await ctx.close(); }
  // F. Skip during the intro: the music plays on, quieter
  { const { ctx, pg } = await open('skip'); await waitNote(pg, 'Sound on');
    await pg.click('.i-wait'); await pg.waitForTimeout(2500); await pg.click('.i-skip'); await pg.waitForTimeout(3400); const p = await probe(pg);
    ok(!p.intro && p.playing && Math.abs(p.gain - .5) < .05 && p.mute === 'on', `F skipped: the home screen, the music plays on at half volume (gain ${p.gain})`);
    await pg.click('.i-mute'); await pg.waitForTimeout(700); const q = await probe(pg);
    ok(!q.playing && q.mute === 'hidden', 'F the sound button stops it');
    await ctx.close(); }
  // G. Reduced motion, a player joining by QR, the YouTube copy: no intro
  { const { ctx, pg } = await open('calm', { reduced: true }); ok(!(await probe(pg)).intro, 'G reduced motion: no intro'); await ctx.close(); }
  { const { ctx, pg } = await open('join', { url: '?intro=1&join=ABCD' }); ok(!(await probe(pg)).intro, 'G a player joining by QR: no intro'); await ctx.close(); }
  { const ctx = await (await b).newContext(); const pg = await ctx.newPage(); await mocks(pg); await pg.goto(base.replace('/beta/', '/') + '?intro=1'); await pg.waitForTimeout(600);
    ok(!(await pg.$('#intro')), 'G the YouTube copy: no intro'); await ctx.close(); }
  // H. Upright phone
  { const { ctx, pg } = await open('upright', { wh: UP.split('x').map(Number) }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [2000, 7300, 10600], { 2000: '2-cut', 7300: '4-drop', 10600: '6-home' });
    ok(r[2000].vis === 'Pop Star' && r[7300].vis === 'LOGO' && !r[10600].intro && r[10600].playing, 'H upright: on the beat, then the home screen with the music playing on');
    await ctx.close(); }
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  (await b).close(); srv.close(); process.exit(bad ? 1 : 0);
})();
