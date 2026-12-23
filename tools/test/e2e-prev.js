// The real preview, real internet connection between TV and phone, like the user's setup.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'https://joshgleb.github.io/beat-the-line/next/';
const RETURNING = !!process.env.RETURNING, TAG = process.env.TAG || 'fresh';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  const errs = [];
  if (RETURNING) { // what an earlier game on the live site leaves behind (same website, so the preview shares it)
    await ctx.addInitScript(() => { if (!localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); localStorage.setItem('btl-avatar', JSON.stringify('neonkid')); localStorage.setItem('btl-tvavatar', JSON.stringify('punk')); localStorage.setItem('btl-name', JSON.stringify('Josh')); } });
  }
  const tv = await ctx.newPage(); await tv.setViewportSize({ width: 932, height: 430 });
  tv.on('pageerror', e => errs.push('tv: ' + e.message));
  await tv.goto(BASE + (process.env.Q || '?x=' + Date.now())); await tv.waitForTimeout(2500);
  console.log('TV version:', await tv.evaluate(() => (document.body.innerText.match(/Version \d+/) || ['?'])[0]), '| art loaded:', await tv.evaluate(() => !!window.ART));
  await tv.click('#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent), null, { timeout: 30000 });
  const code = await tv.textContent('#code');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  await tv.waitForTimeout(1500);
  if (process.env.MODE || process.env.CAT) {
    const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
    if (process.env.MODE) await tv.selectOption('#mode', process.env.MODE);
    if (process.env.CAT) await tv.selectOption('#cat', process.env.CAT);
    if (sideways) await tv.click('#setDone');
    await tv.waitForTimeout(2000);
  }
  await tv.screenshot({ path: `vis/e2e-${TAG}-tv-lobby.png` });
  const ph = await ctx.newPage(); await ph.setViewportSize({ width: 430, height: 932 });
  ph.on('pageerror', e => errs.push('phone: ' + e.message));
  await ph.goto(BASE + '?join=' + code);
  await ph.waitForSelector('#joinName', { timeout: 20000 });
  await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big');
  await ph.waitForSelector('#pLook:not([hidden])', { timeout: 30000 }); await ph.waitForTimeout(2500);
  const info = await ph.evaluate(() => ({ ver: (document.body.innerText.match(/Version \d+/) || [''])[0], card: [...document.querySelectorAll('#pLook img')].map(i => i.getAttribute('src') + (i.naturalWidth ? '' : ' (NOT LOADED)')).join(', ') || 'no picture', svg: document.querySelectorAll('#pLook svg').length }));
  console.log('phone look panel:', JSON.stringify(info));
  await ph.screenshot({ path: `vis/e2e-${TAG}-phone-look.png` });
  await ph.click('#lookChar'); await ph.waitForTimeout(2500);
  console.log('phone picker:', await ph.evaluate(() => [...document.querySelectorAll('#pPick [data-av]')].map(x => x.dataset.av + (x.querySelector('img')?.naturalWidth ? '' : '(NOT LOADED)')).join(' ')));
  await ph.screenshot({ path: `vis/e2e-${TAG}-phone-pick.png` });
  await tv.waitForTimeout(1000);
  console.log('TV lineup pictures:', await tv.evaluate(() => [...document.querySelectorAll('#lobbyPlayers li')].map(li => li.innerText.split('\n')[0] + ': ' + ([...li.querySelectorAll('img')].map(i => i.getAttribute('src') + (i.naturalWidth ? '' : ' NOT LOADED'))[0] || (li.querySelector('svg') ? 'drawn svg ' + li.querySelector('svg').getAttribute('class') : 'none'))).join(' | ')));
  await tv.screenshot({ path: `vis/e2e-${TAG}-tv-lobby2.png` });
  // host's own look on the TV
  if (await tv.isVisible('#tvPlayHere, #meBtn, [data-act=play-here]').catch(() => false)) {}
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close();
})().catch(e => { console.log('FAILED', e.message.split('\n')[0]); process.exit(1); });
