// How much picture memory the opening holds, moment by moment, at iPhone resolution (3 pixels per point), sideways like the TV.
// An iPhone plays every sound through one helper process; when memory runs short, iOS shuts it down and every sound stops
// (the opening's music and Apple's songs alike). The hand-off, with the opening and the home screen both on screen, is the peak.
// Estimated like Safari works: a bitmap for each element with an animation in effect, plus each picture decoded.
process.env.FAKEMK = process.env.FAKEMK || 'fakemk-intro.js';
const [W, H] = (process.env.WH || '852x393').split('x').map(Number), DSF = +process.env.DSF || 3, LIMIT = +process.env.LIMIT || 0;
const base = `http://localhost:${+process.env.PORT || 8766}/beta/`, BEAT = 0.438;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
  const pg = await ctx.newPage(); await mocks(pg);
  await pg.goto(base + (process.env.Q || '?local=1&intro=1')); await pg.waitForTimeout(300);
  await pg.waitForFunction(() => document.querySelector('.i-note')?.textContent.includes('Sound on'), null, { timeout: 15000 });
  const snap = async label => {
    await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await pg.waitForTimeout(60);
    // Safari gives each element with an animation in effect (running, or holding its last frame) its own bitmap,
    // and keeps every picture the page shows decoded. Count both, at this phone's pixel density.
    if (process.env.LIST && /words|hand-off \(/.test(label)) await pg.evaluate(() => { window.__LIST = 1; }); else await pg.evaluate(() => { window.__LIST = 0; });
    const m = await pg.evaluate(DSF => {
      const vw = innerWidth, vh = innerHeight; let px = 0, n = 0; const seen = new Set(), list = [];
      for (const a of document.getAnimations()) {
        const e = a.effect?.target; if (!e || seen.has(e) || !e.isConnected) continue; seen.add(e);
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const w = Math.min(r.width, vw * 1.5), h = Math.min(r.height, vh * 1.5); px += w * h; n++;
        if (window.__LIST) list.push(`${(e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.') || e.tagName} ${a.animationName} ${Math.round(w * h * DSF * DSF * 4 / 1048576)}MB${getComputedStyle(e).visibility === 'hidden' ? ' (hidden)' : ''}`);
      }
      const imgs = new Set(); let ipx = 0;
      const add = (u, w, h) => { if (u && !imgs.has(u)) { imgs.add(u); ipx += w * h; } };
      for (const e of document.querySelectorAll('#intro *, .screen.active, .screen.active *, body')) {
        if (e.tagName === 'IMG' && e.naturalWidth) add(e.currentSrc, e.naturalWidth, e.naturalHeight);
        const bg = getComputedStyle(e).backgroundImage; for (const u of bg.match(/url\("?([^")]+)"?\)/g) || []) { const url = u.replace(/url\("?|"?\)/g, ''); add(url, url.includes('/bg/') ? (url.includes('-up') ? 1080 * 1920 : 1920 * 1080) : 0, 1); }
      }
      return { layers: n, layerMB: px * DSF * DSF * 4 / 1048576, images: imgs.size, imageMB: ipx * 4 / 1048576, list };
    }, DSF);
    const px = (m.layerMB + m.imageMB) * 1048576 / 4;
    const inIntro = await pg.evaluate(() => document.getElementById('intro')?.querySelectorAll('.i-cut').length || 0);
    const mb = px * 4 / 1048576;
    console.log(`${label.padEnd(26)} ${String(m.layers).padStart(3)} bitmaps ${m.layerMB.toFixed(0).padStart(4)} MB + ${String(m.images).padStart(2)} pictures ${m.imageMB.toFixed(0).padStart(4)} MB = ${mb.toFixed(0).padStart(4)} MB  (cuts in the page: ${inIntro})`);
    if (m.list.length) console.log('   ' + m.list.join('\n   '));
    return mb;
  };
  const peaks = [];
  peaks.push(await snap('tap screen'));
  await pg.click('.i-wait'); const t0 = Date.now();
  const at = async (ms, label) => { const w = ms - (Date.now() - t0); if (w > 0) await pg.waitForTimeout(w); peaks.push(await snap(label)); };
  await at(BEAT * 2 * 1000, 'words');
  await at(BEAT * 6 * 1000, 'cut 3');
  await at(BEAT * 12 * 1000, 'cut 9');
  await at(BEAT * 16.5 * 1000, 'the logo');
  await at(BEAT * 19 * 1000 + 700, 'hand-off (home rising)');
  await at(BEAT * 19 * 1000 + 1300, 'hand-off, last moment');
  await at(BEAT * 19 * 1000 + 2500, 'home screen');
  const top = Math.max(...peaks); console.log(`peak ${top.toFixed(0)} MB`);
  if (LIMIT) console.log(top <= LIMIT ? `OK   peak within ${LIMIT} MB` : `FAIL peak over ${LIMIT} MB`);
  await b.close(); process.exit(LIMIT && top > LIMIT ? 1 : 0);
})().catch(e => { console.log('FAIL (stopped) ' + e.message.split('\n')[0]); process.exit(1); });
