// Sideways multiple-choice round: are the lyrics showing, and does everything still fit (also with long lyric lines)?
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const [w, h] = (process.env.WH || '852x393').split('x').map(Number);
  const tv = await ctx.newPage(); await tv.setViewportSize({ width: w, height: h }); await mocks(tv);
  const port = process.env.PORT || 8766;
  await tv.goto(`http://localhost:${port}/?local=1`); await NOTCH(tv);
  await tv.click(process.env.KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  await tv.fill('#ytKey', 'k'); await tv.click('#saveKey');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const names = +(process.env.N || 3);
  for (let i = 0; i < names; i++) {
    const code = await tv.textContent('#code');
    const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
    await ph.addInitScript(() => ['btl-name', 'btl-cid', 'btl-lastcode'].forEach(k => localStorage.removeItem(k)));
    await ph.goto(`http://localhost:${port}/?join=${code}&local=1`);
    await ph.fill('#joinName', ['Josh', 'Samantha', 'Tiffany', 'Corey', 'Dana', 'Marcus', 'Jennifer'][i]); await ph.click('#joinForm .btn.big');
    await ph.waitForSelector('#pLook:not([hidden])'); if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar'); await ph.click(`#pPick .cp-card >> nth=${(i * 5) % 12}`); await ph.click('#pWins [data-win] >> nth=0'); await ph.click('#lookDone');
  }
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  if (!process.env.KIDS && !process.env.TYPED) await tv.selectOption('#answerMode', 'mc');
  if (process.env.CAT) await tv.selectOption('#cat', process.env.CAT);
  if (sideways) await tv.click('#setDone');
  await tv.click('#startGame'); await tv.waitForSelector('#round.active');
  await tv.click('#playBtn'); await tv.waitForSelector('#live:not([hidden])');
  await tv.waitForTimeout(1200); await tv.evaluate(() => window.__setRate(0.01)); await tv.waitForTimeout(300);
  const tag = process.env.TAG || `${w}x${h}`;
  const state = () => tv.evaluate(() => { const v = e => { const el = document.getElementById(e); const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && r.height > 0 ? Math.round(r.height) + 'px' : 'hidden'; }; return 'now ' + v('lyricNow') + ', prev ' + v('lyricPrev'); });
  const bad1 = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/lyr-' + tag + '-a.png' });
  console.log(`${tag} normal lines: ${await state()} | ${bad1.length ? bad1.join(' | ') : 'OK'}`);
  // long lines, like a real wordy verse, with the hidden answer in the current line
  await tv.evaluate(() => { window.__setRate(0); const T = window.TV; document.getElementById('lyricPrev').textContent = "And I said hey, what's going on, and I try, oh my god do I try"; document.getElementById('lyricNow').innerHTML = 'I try all the time in this institution, <span class="mask">for a revolution</span> every single day'; });
  const bad2 = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/lyr-' + tag + '-b.png' });
  console.log(`${tag} long lines:   ${await state()} | ${bad2.length ? bad2.join(' | ') : 'OK'}`);
  await b.close(); srv.close();
})();
