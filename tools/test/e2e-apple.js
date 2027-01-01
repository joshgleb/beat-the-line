// The deployed Apple copy with nothing stood in: Apple's catalog and real preview for the opening, the real internet
// connection between TV and phone, and a guest joining step by step. (Apple Music songs themselves can't play in this
// browser, so the game's songs are checked by `party` on the stand-in.) BASE= the copy to test (default: the preview).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'https://joshgleb.github.io/beat-the-line/next/beta/';
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const tvCtx = await b.newContext({ viewport: { width: 852, height: 393 } }), phCtx = await b.newContext({ viewport: { width: 390, height: 844 } }); // two devices
  const tv = await tvCtx.newPage(); tv.on('pageerror', e => errs.push('tv: ' + e.message));
  await tv.goto(BASE + '?x=' + Date.now());
  const ver = await tv.evaluate(() => (document.querySelector('#home .version')?.textContent || '?'));
  const ready = await tv.waitForFunction(() => document.querySelector('.i-note')?.textContent.includes('Sound on'), null, { timeout: 20000 }).then(() => true, () => false);
  ok(ready, `${ver}: the opening's real preview from Apple is ready`);
  await tv.click('.i-wait'); await tv.waitForSelector('#intro', { state: 'detached', timeout: 25000 }); await tv.waitForTimeout(3300);
  const s = await tv.evaluate(() => window.BTL_INTRO_STATE());
  ok(s.playing && Math.abs(s.gain - .5) < .06 && s.ctx === 'running', `the opening played; its music plays on at half volume (gain ${s.gain})`);
  await tv.click(process.env.KIDS === '0' ? '#goAdults' : '#goKids');
  const code = await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent) && document.getElementById('code').textContent, null, { timeout: 30000 }).then(h => h.jsonValue(), () => '');
  ok(!!code, `lobby with a game code (${code}) over the real connection service`);
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const ph = await phCtx.newPage(); ph.on('pageerror', e => errs.push('phone: ' + e.message));
  await ph.goto(BASE + '?join=' + code);
  await ph.waitForSelector('#joinName', { timeout: 20000 }); await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big');
  const joined = await ph.waitForSelector('#pLook:not([hidden])', { timeout: 30000 }).then(() => true, () => false);
  if (joined && !(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar');
  const t1 = joined ? (await ph.textContent('#lookTitle')).replace(/\s+/g, ' ') : '';
  ok(joined && /step 1 of 2/i.test(t1), `the phone joined over the internet: "${t1.trim()}"`);
  if (joined) {
    await ph.click('#pPick .cp-card >> nth=2'); await ph.waitForTimeout(800);
    await ph.click('#pWins [data-win] >> nth=0'); await ph.waitForTimeout(800); await ph.click('#lookDone');
    const st = await ph.waitForFunction(() => /You're in/.test(document.getElementById('pStatus').textContent), null, { timeout: 10000 }).then(() => true, () => false);
    const onTv = await tv.waitForFunction(() => [...document.querySelectorAll('#lobbyPlayers li')].some(li => li.textContent.includes('Sam') && !li.classList.contains('picking')), null, { timeout: 10000 }).then(() => true, () => false);
    ok(st && onTv, `character, victory song, I'm ready: the phone says "You're in" and the TV shows Sam ready`);
  }
  const after = await tv.evaluate(() => window.BTL_INTRO_STATE());
  ok(after.playing, "the opening's music still plays in the lobby");
  ok(!errs.length, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (stopped) ' + e.message.split('\n')[0]); process.exit(1); });
