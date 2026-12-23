// The opening (Apple Music copy): the tap screen, the song queued at the right point, the pictures on the beat,
// the hand-off to the screen underneath, the slow, silent, muted and skip paths, and the each-visit rule.
process.env.FAKEMK = process.env.FAKEMK || 'fakemk-intro.js';
const [W, H] = (process.env.WH || '852x393').split('x').map(Number), UP = process.env.UPWH || '430x932';
const START = 72 - 16 * 60 / 137, base = `http://localhost:${+process.env.PORT || 8766}/beta/`;
let bad = 0; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) bad++; };
const b = chromium.launch();
async function open(name, { mk = {}, wh = [W, H], url = '?local=1&intro=1', store = {}, reduced } = {}) {
  const ctx = await (await b).newContext({ viewport: { width: wh[0], height: wh[1] }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([mk, st]) => { window.__MK = mk; if (!sessionStorage.__seeded) { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.__seeded = 1; } }, [mk, store]);
  const pg = await ctx.newPage(); await mocks(pg);
  await pg.route('https://api.music.apple.com/**', r => { // the intro's song: the single, 3:35
    const term = new URL(r.request().url()).searchParams.get('term') || '';
    if (!term.startsWith('Better Off Alone')) return r.fallback();
    r.fulfill({ json: { results: { songs: { data: [{ id: 'bol1', attributes: { name: 'Better Off Alone', artistName: 'Alice Deejay', albumName: 'Who Needs Guitars Anyway?', durationInMillis: 214600, artwork: { url: '' } } }] } } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await pg.goto(base + url); await pg.waitForTimeout(300);
  pg.shot = n => pg.screenshot({ path: `${out}vis/intro-${name}-${n}.png` });
  return { ctx, pg };
}
const probe = pg => pg.evaluate(START => {
  const I = document.getElementById('intro'), mk = window.MusicKit?.getInstance?.();
  const vis = [...(I?.querySelectorAll('.i-word,.i-cut,.i-logo') || [])].filter(e => +getComputedStyle(e).opacity > .5).map(e => e.classList.contains('i-cut') ? e.querySelector('b').textContent : e.classList.contains('i-logo') ? 'LOGO' : e.textContent.trim());
  const ref = I?.getAnimations({ subtree: true }).find(a => a.animationName === 'iClear'), m = document.querySelector('.i-mute');
  return { intro: !!I, go: !!I?.classList.contains('go'), vis: vis.join('+'), note: I?.querySelector('.i-note')?.textContent ?? null,
    playing: !!mk?.isPlaying, drift: ref && mk?.isPlaying && I.classList.contains('go') ? Math.round((mk.currentPlaybackTime - START) * 1000 - ref.currentTime) : null,
    mute: m && !m.hidden ? (m.getAttribute('aria-pressed') === 'true' ? 'off' : 'on') : 'hidden', screen: document.body.dataset.screen || 'home', vol: mk?.volume,
    homeLogo: +getComputedStyle(document.querySelector('#home .brand h1')).opacity, again: !!document.querySelector('.i-again'),
    state: I?.dataset.state || null, pill: I?.querySelector('.i-pill')?.textContent ?? null, alt: !!I && !I.querySelector('.i-alt').hidden, plays: window.__plays || 0 };
}, START);
const waitNote = (pg, t) => pg.waitForFunction(t => document.querySelector('.i-note')?.textContent.includes(t), t, { timeout: 6000 }).then(() => true, () => false);
async function timeline(pg, at, shots = {}) { // samples after the tap, in ms
  const t0 = Date.now(); const res = {};
  await pg.click('.i-wait');
  for (const t of at) { const w = t - (Date.now() - t0); if (w > 0) await pg.waitForTimeout(w); res[t] = await probe(pg); if (shots[t]) await pg.shot(shots[t]); }
  return res;
}

(async () => {
  // A. Music, sideways TV, home screen
  { const { ctx, pg } = await open('music');
    ok(await waitNote(pg, 'Sound on'), 'A tap screen: the song is found and queued ("Sound on")');
    const q = await pg.evaluate(() => window.__queued);
    ok(q?.song === 'bol1' && Math.abs(q.startTime - START) < .01, `A queued Better Off Alone at ${q?.startTime?.toFixed(2)}s (16 beats before 1:12)`);
    await pg.shot('0-tap');
    const r = await timeline(pg, [250, 1100, 2000, 4150, 6400, 7300, 8000, 8800, 10600], { 250: '1-words', 2000: '2-cut', 6400: '3-cut', 7300: '4-drop', 8800: '5-glide', 10600: '6-home' });
    for (const [t, p] of Object.entries(r)) console.log(`     ${String(t).padStart(5)}ms  ${p.vis || (p.intro ? '(clearing)' : '(gone)')}  drift=${p.drift}  playing=${p.playing} mute=${p.mute} vol=${p.vol}`);
    ok(r[250].vis === 'You know' && r[1100].vis === 'Prove' && r[2000].vis === 'Pop Star' && r[4150].vis === 'Girl Power' && r[6400].vis === 'Country Queen' && r[7300].vis === 'LOGO', 'A the words, the 12 characters and the logo land on their beats');
    ok(Object.entries(r).every(([t, p]) => +t < 1000 || p.drift == null || Math.abs(p.drift) < 120), 'A the pictures stay with the song (drift under 120 ms once the first frame is up)');
    const end = r[10600];
    ok(!end.intro && end.screen === 'home' && end.homeLogo === 1 && end.playing && end.mute === 'on', 'A hand-off: the intro is gone, the home screen and its logo show, the song plays on, the sound button stays');
    ok(Math.abs(end.vol - .65) < .07, `A the song plays on, a little quieter, under the home screen (volume ${end.vol})`);
    ok((await pg.evaluate(() => window.__cfg?.suppressErrorDialog)) === true, "A Apple's own error pop-up is switched off");
    await pg.click('#goAdults'); await pg.waitForTimeout(800); let p = await probe(pg);
    ok(p.screen === 'lobby' && p.playing, 'A the song plays on in the lobby');
    await pg.evaluate(() => BTL.show('loading')); await pg.waitForTimeout(1600); p = await probe(pg);
    ok(!p.playing && p.mute === 'hidden', 'A a game starting fades the song out and hides the sound button');
    await pg.evaluate(() => BTL.show('lobby'));
    await ctx.close(); }

  // B. MusicKit ignores the start point: the intro moves the song there before the pictures start
  { const { ctx, pg } = await open('jump', { mk: { honour: false } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [1200, 2500, 5000]);
    const seek = await pg.evaluate(() => window.__lastSeek);
    ok(Math.abs(seek - START) < .01 && r[1200].go && Object.values(r).every(p => p.drift != null && Math.abs(p.drift) < 120), `B started from the top: moved to ${seek?.toFixed(2)}s, pictures in time (drift ${Object.values(r).map(p => p.drift).join(', ')})`);
    await ctx.close(); }

  // C. The song is slow to start (5 s): "Starting the music…" on the tap screen, then the intro with the song
  { const { ctx, pg } = await open('slow', { mk: { playDelay: 5000 } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [1500, 5800], { 1500: 'starting' });
    ok(!r[1500].go && r[1500].pill === 'Starting the music…' && r[5800].go && r[5800].playing && Math.abs(r[5800].drift ?? 999) < 120, `C waits for the song ("${r[1500].pill}"), then the intro plays with it (drift ${r[5800].drift})`);
    await ctx.close(); }

  // C2. The phone turns the first play down: "Tap again for sound", and the second tap plays it with the intro
  { const { ctx, pg } = await open('refused', { mk: { refuse: 1 } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [400], { 400: 'retry' });
    ok(!r[400].go && r[400].state === 'retry' && r[400].pill === 'Tap again for sound' && r[400].alt, `C2 refused: "${r[400].pill}" / "${r[400].note}", with "Start without sound"`);
    const r2 = await timeline(pg, [800]);
    ok(r2[800].go && r2[800].playing, 'C2 the second tap starts the song and the intro');
    await ctx.close(); }

  // C3. The song never starts (12 s): after 10 s "Tap again", after another 10 s the intro on its own; the late song is stopped
  { const { ctx, pg } = await open('stuck', { mk: { playDelay: 12000 } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [10500, 12600]);
    ok(r[10500].state === 'retry' && !r[12600].playing, `C3 no song after 10 s: "${r[10500].pill}"; the late song is stopped (playing at 12.6 s: ${r[12600].playing})`);
    const r2 = await timeline(pg, [10500, 12600]);
    ok(r2[10500].go && !r2[12600].playing, `C3 second try: the intro runs on its own; the late song is stopped (playing at 12.6 s: ${r2[12600].playing})`);
    await ctx.close(); }

  // D. Not signed in to Apple Music: "Sign in for sound" signs in, then the song gets ready and plays with the intro
  { const { ctx, pg } = await open('signedout', { mk: { authorized: false } });
    ok(await waitNote(pg, 'signed in'), 'D not signed in: the tap screen says the music needs a sign-in');
    let p = await probe(pg); await pg.shot('0-signin');
    ok(p.state === 'signin' && p.pill === 'Sign in for sound' && p.alt, `D "${p.pill}", with "Start without sound"`);
    await pg.click('.i-wait'); ok(await waitNote(pg, 'Sound on'), 'D signed in from the tap: the song gets ready ("Sound on")');
    const r = await timeline(pg, [800]); ok(r[800].go && r[800].playing, 'D ...and plays with the intro');
    await ctx.close(); }
  { const { ctx, pg } = await open('signedout2', { mk: { authorized: false } }); await waitNote(pg, 'signed in');
    await pg.click('.i-alt'); await pg.waitForTimeout(300); const p = await probe(pg);
    ok(p.go && !p.playing && p.plays === 0, 'D "Start without sound": the intro runs at once, silently');
    await ctx.close(); }

  // M. "Tap to start" shows at once; tapped before the song is ready, it unlocks playback and starts the moment the song is ready
  { const { ctx, pg } = await open('early', { mk: { queueDelay: 2500 } });
    await pg.waitForTimeout(200); let p = await probe(pg);
    ok(p.pill === 'Tap to start' && !p.note, `M "Tap to start" at once, no loading message ("${p.pill}" / "${p.note}")`);
    const r = await timeline(pg, [150, 3300], { 150: '0-starting' }); const d = await pg.evaluate(() => window.__deferred || 0);
    ok(!r[150].go && r[150].pill === 'Starting the music…' && d > 0, `M early tap: "${r[150].pill}", playback unlocked in the tap (deferPlayback x${d})`);
    ok(r[3300].go && r[3300].playing && Math.abs(r[3300].drift ?? 999) < 120, `M ...and the intro starts with the song as soon as it's ready, no second tap (drift ${r[3300].drift})`);
    await ctx.close(); }

  // R. Apple drops the song partway through the intro: no pop-up, the pictures carry on, the song is picked up and plays on under the home screen
  { const { ctx, pg } = await open('drop', { mk: { failAt: START + 5 } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [4000, 6500, 10600]); const f = await pg.evaluate(() => ({ at: window.__failedAt, log: window.BTL_INTRO_LOG.join(' / ') }));
    ok(r[4000].playing && f.at && r[6500].go && r[6500].playing && /playing again ✓/.test(f.log), `R dropped at ${f.at?.toFixed(1)}s: playing again, the intro carries on`);
    ok(!r[10600].intro && r[10600].screen === 'home' && r[10600].playing && r[10600].mute === 'on', 'R the song plays on under the home screen');
    await ctx.close(); }
  { const { ctx, pg } = await open('drop2', { mk: { failAt: START + 11 } }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [10600, 12500]);
    ok(!r[12500].intro && r[12500].playing, `R dropped after the hand-off (on the home screen): picked up, still playing`);
    await ctx.close(); }
  // R3. Dropped on the home screen, and the phone won't restart it without a tap: reloaded where it stopped, then the next tap carries on
  { const { ctx, pg } = await open('droptap', { mk: { failAt: START + 11, gestureOnly: true }, url: '?local=1&intro=1&debug=1' }); await waitNote(pg, 'Sound on');
    const r = await timeline(pg, [10600, 12500]);
    const waited = await pg.waitForFunction(() => window.BTL_INTRO_LOG.some(l => l.includes('waiting for a tap')), null, { timeout: 9000 }).then(() => true, () => false);
    const q = await pg.evaluate(() => window.__queued); await pg.shot('debug-log');
    ok(!r[12500].playing && waited && q.startTime > START + 10, `R3 refused without a tap: reloaded at ${q.startTime.toFixed(1)}s, then waits for a tap`);
    await pg.mouse.click(200, 200); await pg.waitForTimeout(400); const p = await probe(pg); const lg = await pg.evaluate(() => window.BTL_INTRO_LOG.slice(-3).join(' / '));
    ok(p.playing && ['home', 'lobby'].includes(p.screen), `R3 the next tap (on ${p.screen}) carries on (${lg.replace(/\s+/g, ' ').slice(0, 120)})`);
    ok(await pg.isVisible('.i-debug'), 'R3 ?debug=1 shows the log on screen');
    await ctx.close(); }

  // E. Sound off (remembered): says so; turning it on from the tap screen gets the song ready
  { const { ctx, pg } = await open('muted', { store: { 'btl-intro-mute': true } });
    ok(await waitNote(pg, 'Sound is off'), 'E sound off: the tap screen says so');
    let p = await probe(pg); ok(p.mute === 'off', 'E the sound button shows sound off');
    await pg.click('.i-mute'); ok(await waitNote(pg, 'Sound on'), 'E turned on: the song gets ready');
    const r = await timeline(pg, [800]); ok(r[800].playing && r[800].go, 'E ...and plays with the intro');
    await pg.click('.i-mute'); await pg.waitForTimeout(200); p = await probe(pg); ok(!p.playing && p.mute === 'off' && p.intro, 'E turning it off mid-intro stops the song, the pictures carry on');
    await ctx.close(); }

  // F. Each time the app is opened (no test switches): not again on a reload once it has played, but on the next open
  { const { ctx, pg } = await open('daily', { url: '' });
    let p = await probe(pg); ok(p.intro && p.again, 'F a first open shows the intro; the home screen has "Play the intro"');
    await pg.click('.i-skip'); await pg.reload(); await pg.waitForTimeout(500); p = await probe(pg);
    ok(p.intro, 'F skipped from the tap screen without playing: it still shows on the next open');
    await timeline(pg, [300]); await pg.click('.i-skip'); await pg.reload(); await pg.waitForTimeout(500); p = await probe(pg);
    ok(!p.intro && p.screen === 'home', 'F once it has played, a reload does not show it again');
    await pg.click('.i-again'); await pg.waitForTimeout(300); p = await probe(pg); ok(p.intro && !p.go, 'F "Play the intro" shows it again');
    const pg2 = await ctx.newPage(); await mocks(pg2); await pg2.goto(base); await pg2.waitForTimeout(500); p = await probe(pg2);
    ok(p.intro, 'F opening the app again (a new visit, same phone, same day) shows it again');
    await ctx.close(); }

  // G. A TV picking up its lobby: the intro plays over the lobby, then the lobby is there
  { const { ctx, pg } = await open('lobby', { store: { 'btl-role': 'tv' } }); await waitNote(pg, 'Sound on');
    let p = await probe(pg); ok(p.intro && p.screen === 'lobby', 'G a returning TV: the intro shows over its lobby');
    const r = await timeline(pg, [8800, 10600], { 8800: 'glide', 10600: 'end' });
    ok(!r[10600].intro && r[10600].screen === 'lobby' && r[10600].playing, 'G then the lobby, with the song playing on');
    await ctx.close(); }

  // H. Upright phone
  { const { ctx, pg } = await open('up', { wh: UP.split('x').map(Number) }); await waitNote(pg, 'Sound on'); await pg.shot('0-tap');
    const r = await timeline(pg, [250, 2000, 7300, 8800, 10600], { 250: '1-words', 2000: '2-cut', 7300: '4-drop', 8800: '5-glide', 10600: '6-home' });
    ok(r[2000].vis === 'Pop Star' && r[7300].vis === 'LOGO' && !r[10600].intro && r[10600].homeLogo === 1, 'H upright: cuts, logo and hand-off');
    await ctx.close(); }

  // I/J. Skip
  { const { ctx, pg } = await open('skip'); await waitNote(pg, 'Sound on');
    await pg.click('.i-skip'); await pg.waitForTimeout(200); let p = await probe(pg);
    ok(!p.intro && !p.playing && p.mute === 'hidden' && p.homeLogo === 1, 'I skip on the tap screen: straight to the home screen, no music');
    await pg.click('.i-again'); await waitNote(pg, 'Sound on'); await timeline(pg, [1500]); await pg.click('.i-skip'); await pg.waitForTimeout(300); p = await probe(pg);
    ok(!p.intro && p.playing && p.mute === 'on' && p.homeLogo === 1, 'J skip mid-intro: the home screen, the song plays on with the sound button');
    await ctx.close(); }

  // K/L. Never with reduced motion, never for a player joining by QR, never in the normal tests
  { const { ctx, pg } = await open('calm', { reduced: true }); let p = await probe(pg); ok(!p.intro && !p.again, 'K reduced motion: no intro, no "Play the intro"'); await ctx.close(); }
  { const { ctx, pg } = await open('join', { url: '?local=1&intro=1&join=ABCD' }); let p = await probe(pg); ok(!p.intro && p.screen !== 'home', 'L a QR join: no intro'); await ctx.close(); }
  { const { ctx, pg } = await open('tests', { url: '?local=1' }); let p = await probe(pg); ok(!p.intro, 'L test pages (?local=1): no intro'); await ctx.close(); }
  { const { ctx, pg } = await open('yt', { url: '' }); await pg.goto(base.replace('/beta/', '/') + '?local=1&intro=1'); await pg.waitForTimeout(400);
    ok(!(await pg.$('#intro')) && !(await pg.$('.i-again')), 'YouTube copy: no intro at all'); await ctx.close(); }

  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  await (await b).close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(async e => { console.log('FAILED', e.message); process.exit(1); });
