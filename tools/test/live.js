const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [path, label] of [['/beat-the-line/', 'youtube'], ['/beat-the-line/beta/', 'apple']]) {
    const p = await (await b.newContext({ viewport: { width: 852, height: 393 } })).newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('https://joshgleb.github.io' + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => ({ atmo: !!document.getElementById('atmo'), font: getComputedStyle(document.querySelector('.brand h1, h1')).fontFamily, ver: (document.body.innerText.match(/Version \d+/) || [''])[0], sw: !!navigator.serviceWorker?.controller || 'pending' }));
    console.log(label, JSON.stringify(r), 'errors:', errs.length ? errs.join(' | ') : 'none');
    await p.screenshot({ path: 'vis/LIVE-' + label + '.png' });
  }
  await b.close();
})();
