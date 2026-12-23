// The join steps, as a new player and as the host, one screenshot per step (vis/flow-*.png):
// name → character (nothing picked) → its five victory songs → your card with I'm ready; and a returning player.
(async () => {
  const b = await chromium.launch();
  const port = process.env.PORT || 8766, base = `http://localhost:${port}`, ROOT = process.env.SUB || '/beta/';
  const W = (process.env.PH || '430x932').split('x').map(Number), TVW = (process.env.TVWH || '430x932').split('x').map(Number);
  const errs = [], log = []; process.on('exit', () => { if (log.length && !globalThis.__printed) console.log(log.join('\n')); });
  const step = async (pg, who, n, what) => {
    await pg.waitForTimeout(450);
    const s = await pg.evaluate(() => {
      const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]');
      const box = [...document.querySelectorAll('#pLook,#tvLook')].find(vis);
      const title = box ? (box.querySelector('#lookTitle,#tvLookTitle')?.innerText || '').replace(/\n/g, ' / ') : '';
      const btns = box ? [...box.querySelectorAll('button')].filter(vis).map(x => x.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 12) : [];
      const picked = [...document.querySelectorAll('.cp-card[aria-pressed="true"]')].filter(vis).map(c => c.dataset.av);
      const r = box?.getBoundingClientRect();
      const st = document.getElementById('pStatus'); const lineup = [...document.querySelectorAll('#lobbyPlayers li')].map(li => li.querySelector('.nm')?.textContent.trim() + ':' + getComputedStyle(li.querySelector('.lk.on-stage'), '::after').content.replace(/"/g, '')).join(', ');
      return { status: vis(st) ? st.textContent : '', lineup, screen: document.body.dataset.screen, mode: box?.dataset.mode || '-', title, picked: picked.join() || 'none', buttons: btns.join(' | '), box: r ? [Math.round(r.top), Math.round(r.bottom), innerHeight].join('/') : '-' };
    });
    log.push(`${who} ${n}. ${what}: [${s.screen}/${s.mode}] "${s.title}" picked=${s.picked}${s.status ? ' status="' + s.status + '"' : ''}${s.lineup ? ' lineup=[' + s.lineup + ']' : ''}\n      buttons: ${s.buttons}`);
    await pg.screenshot({ path: `${out}vis/flow-${who}-${n}.png`, fullPage: false });
    return s;
  };
  const wipe = ['btl-name', 'btl-cid', 'btl-lastcode', 'btl-avatar', 'btl-char', 'btl-photo', 'btl-badge', 'btl-win', 'btl-tvavatar', 'btl-tvchar', 'btl-tvphoto', 'btl-tvbadge', 'btl-tvwin', 'btl-role'];
  // one browser (the test link between TV and phones only works inside one); every page starts with nothing saved
  const ctx = await b.newContext(); await ctx.addInitScript(w => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); if (!window.__keep) w.forEach(k => localStorage.removeItem(k)); } }, wipe);
  const fresh = async wh => { const pg = await ctx.newPage(); await pg.setViewportSize({ width: wh[0], height: wh[1] }); await mocks(pg); pg.on('pageerror', e => errs.push(e.message)); return pg; };

  // ---- the host, on the TV (upright phone, as in the screenshots) ----
  const tv = await fresh(TVW);
  await tv.goto(`${base}${ROOT}?local=1`);
  await tv.click('#goAdults'); await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  await step(tv, 'host', 1, 'lobby');
  await tv.fill('#tvName', 'Josh'); await tv.click('#tvPlayForm button[type=submit], #tvPlayForm .btn');
  await step(tv, 'host', 2, 'after Join');
  await step(tv, 'host', 2.5, 'TV lineup while picking');
  const hc = tv.locator('#tvLookChars .cp-card'); if (await hc.count()) { await hc.nth(1).click(); await step(tv, 'host', 3, 'after picking a character'); }
  const hw = tv.locator('#tvLookWins [data-win]'); if (await hw.count()) { await hw.nth(0).click(); await step(tv, 'host', 4, 'after picking a song'); }

  // ---- a new player, on their phone ----
  const ph = await fresh(W);
  await ph.goto(`${base}${ROOT}?join=${code}&local=1`);
  await step(ph, 'player', 1, 'opened the QR link');
  await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big');
  await ph.waitForSelector('#pLook:not([hidden])'); await step(ph, 'player', 2, 'after Join');
  await ph.click('#pPick .cp-card >> nth=0'); await ph.waitForTimeout(400); await step(ph, 'player', 3, 'after picking a character');
  const pw = ph.locator('#pWins [data-win]'); if (await pw.count()) { await pw.nth(0).click(); await step(ph, 'player', 4, 'after picking a song'); }
  const done = ph.locator('#lookDone'); if (await done.isVisible()) { await done.click(); await step(ph, 'player', 5, "after I'm ready"); }

  await tv.bringToFront(); await step(tv, 'host', 5, 'TV lineup once Sam is ready');
  // ---- the same player, back for the next game (saved look) ----
  const ph2 = await ctx.newPage(); await ph2.setViewportSize({ width: W[0], height: W[1] }); await ph2.addInitScript(() => { sessionStorage.setItem('seeded', 1); }); await mocks(ph2); await ph2.goto(`${base}${ROOT}?join=${code}&local=1`);
  await ph2.waitForTimeout(500); await step(ph2, 'back', 1, 'returning player opens the QR link');
  if (await ph2.isVisible('#joinForm .btn.big')) { await ph2.click('#joinForm .btn.big'); await ph2.waitForSelector('#pLook:not([hidden])', { timeout: 8000 }).then(() => step(ph2, 'back', 2, 'after Join'), () => log.push('back 2. (a second tab of the same phone could not join in this test)')); }

  globalThis.__printed = 1; console.log(log.join('\n')); console.log('errors:', errs.join(' | ') || 'none');
  await b.close(); srv.close(); process.exit(0);
})().catch(e => { console.log('FAILED', e.message.split('\n')[0]); process.exit(1); });
