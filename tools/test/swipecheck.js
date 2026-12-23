(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ deviceScaleFactor: 1, hasTouch: true });
  const port = process.env.PORT, base = `http://localhost:${port}`;
  const tv = await ctx.newPage(); await tv.setViewportSize({ width: 852, height: 393 }); await mocks(tv); await tv.goto(`${base}/?local=1`);
  await tv.click('#goAdults'); await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent)); const code = await tv.textContent('#code');
  await tv.fill('#ytKey', 'k'); await tv.click('#saveKey'); if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
  await ph.goto(`${base}/?join=${code}&local=1`); await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big'); await ph.waitForSelector('#pLook[data-mode="chars"]'); await ph.waitForTimeout(400);
  const pg = () => ph.evaluate(() => { const t = document.querySelector('#pPick .cp-track'); return Math.round(t.scrollLeft / t.clientWidth) + 1 + ' (dot ' + ([...document.querySelectorAll('.cp-dot')].findIndex(d => d.hasAttribute('aria-current')) + 1) + ')'; });
  await ph.click('[data-go="1"]'); await ph.click('[data-go="1"]'); await ph.waitForTimeout(900); console.log('two quick › taps: page', await pg());
  await ph.click('[data-go="-1"]'); await ph.waitForTimeout(900); console.log('one ‹ tap: page', await pg());
  await ph.click('.cp-dot >> nth=0'); await ph.waitForTimeout(900); console.log('first dot: page', await pg());
  // a real finger swipe on the cards
  const box = await ph.locator('#pPick .cp-track').boundingBox();
  const cdp = await ctx.newCDPSession(ph);
  const sw = async (x1, x2) => { const y = box.y + box.height / 2; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y }] }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 8, y }] }); await ph.waitForTimeout(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await ph.waitForTimeout(900); };
  await sw(box.x + box.width * .85, box.x + box.width * .15); console.log('swipe left: page', await pg());
  await sw(box.x + box.width * .85, box.x + box.width * .15); console.log('swipe left again: page', await pg());
  await sw(box.x + box.width * .15, box.x + box.width * .85); console.log('swipe right: page', await pg());
  await b.close(); srv.close();
})().catch(e => { console.log('FAILED', e.message.split('\n')[0]); process.exit(1); });
