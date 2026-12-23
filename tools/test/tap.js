// Plays two Apple Music rounds on an iPhone-like fake player and watches the start of each.
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const tv = await ctx.newPage(); await tv.setViewportSize(process.env.PORTRAIT ? { width: 430, height: 932 } : { width: 932, height: 430 });
  await tv.addInitScript(m => { window.__mk = m; }, JSON.parse(process.env.MK || '{"slowQueue":2500,"block":0,"playDelay":900}'));
  await mocks(tv);
  const port = process.env.PORT || 8766;
  await tv.goto(`http://localhost:${port}/beta/?local=1${process.env.INTRO ? '&intro=1' : ''}`);
  if (process.env.INTRO) { // the opening first, with its music (Apple's preview, played by the browser), as a host sees it
    await tv.waitForFunction(() => document.querySelector('.i-note')?.textContent.includes('Sound on'), null, { timeout: 10000 });
    await tv.click('.i-wait'); await tv.waitForSelector('#intro', { state: 'detached', timeout: 20000 });
    const s = await tv.evaluate(() => ({ ...window.BTL_INTRO_STATE(), queued: !!window.__queued, plays: window.__plays || 0 }));
    console.log(`opening done: its music plays on ${s.playing} (gain ${s.gain}) | MusicKit untouched: ${!s.queued && !s.plays}`);
    if (!s.playing || s.queued || s.plays) console.log('FAIL opening');
  }
  await tv.click(process.env.KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
  await ph.goto(`http://localhost:${port}/?join=${code}&local=1`);
  await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big');
  await ph.waitForSelector('#pLook:not([hidden])'); if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar'); await ph.click('#pPick .cp-card >> nth=1'); await ph.click('#pWins [data-win] >> nth=0'); await ph.click('#lookDone');
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  if (!process.env.KIDS) { await tv.selectOption('#cat', 'rock'); await tv.selectOption('#answerMode', 'mc'); }
  await tv.selectOption('#lead', process.env.LEAD || '30');
  if (sideways) await tv.click('#setDone');
  await tv.click('#startGame'); await tv.waitForSelector('#round.active', { timeout: 60000 });
  if (process.env.INTRO) { const s = await tv.evaluate(() => window.BTL_INTRO_STATE()); console.log(`game started: the opening's music has stopped: ${!s.playing}`); if (s.playing) console.log('FAIL opening music still playing'); }
  await tv.evaluate(() => window.__setRate(1));
  const lead = +(process.env.LEAD || 30);
  let fails = 0;
  for (let round = 1; round <= 2; round++) {
    const t0 = Date.now();
    const btn0 = await tv.evaluate(() => ({ dis: document.getElementById('playBtn').disabled, txt: document.getElementById('playBtn').textContent }));
    await tv.waitForTimeout(+(process.env.DELAY || 0));
    await tv.click('#playBtn', { timeout: 20000 });
    const waited = Date.now() - t0;
    const r = await tv.evaluate(() => ({ start: TV.round?.start ?? null }));
    // watch for up to 25s: what does the screen do while the song isn't playing?
    let max = 0, sawBig = false, sawTap = false, sawStarting = false, tapAt = 0;
    for (let i = 0; i < 100; i++) {
      const s = await tv.evaluate(() => ({ left: +document.getElementById('timeLeft').textContent, big: document.getElementById('playerWrap').classList.contains('big'), hint: !document.getElementById('tapHint').hidden, tap: document.body.classList.contains('need-tap'), info: document.getElementById('songInfo').textContent, playing: MusicKit.getInstance().isPlaying, phase: TV.phase }));
      max = Math.max(max, s.left || 0); sawBig ||= s.big || s.hint; sawStarting ||= /Starting/.test(s.info);
      if (s.tap && !sawTap) { sawTap = true; tapAt = i; await tv.waitForTimeout(400); await tv.screenshot({ path: out + 'vis/tap-' + (process.env.TAG || 'x') + '-r' + round + '.png' }); await tv.click('#tapStart'); }
      if (s.big && !s.tap && process.env.ROOT && !sawTap) { sawTap = true; await tv.click('#playerWrap'); } // the old version: tap the big player
      if (s.playing && i > tapAt + 8) break;
      await tv.waitForTimeout(250);
    }
    // a few seconds of countdown
    let maxAfter = 0; const pos = [];
    for (let i = 0; i < 8; i++) { const s = await tv.evaluate(() => ({ left: +document.getElementById('timeLeft').textContent, t: MusicKit.getInstance().currentPlaybackTime })); maxAfter = Math.max(maxAfter, s.left); pos.push(s.t.toFixed(1)); await tv.waitForTimeout(250); }
    const ok = maxAfter <= lead && max <= lead && !sawBig;
    if (!ok) fails++;
    console.log(`round ${round}: button before tap ${JSON.stringify(btn0)} (waited ${waited}ms) | asked for tap: ${sawTap} | big player: ${sawBig} | "Starting the music": ${sawStarting} | clock max ${max} then ${maxAfter} (lead ${lead}) | song at ${pos[0]}..${pos[pos.length - 1]} | ${ok ? 'OK' : 'PROBLEM'}`);
    await tv.evaluate(() => window.__setRate(30));
    await tv.waitForSelector('#reveal:not([hidden])', { timeout: 60000 });
    await tv.evaluate(() => window.__setRate(1));
    await tv.click('#nextBtn').catch(() => {}); await tv.waitForTimeout(300);
    if (await tv.isVisible('#chatNext')) await tv.click('#chatNext');
    await tv.waitForSelector('#ready:not([hidden])', { timeout: 20000 });
  }
  if (process.env.END) { // end the game: the winner's song
    await tv.click('#quitBtn'); await tv.waitForSelector('#end.active');
    let asked = false, playing = false, t = 0;
    for (let i = 0; i < 60 && !playing; i++) {
      const s = await tv.evaluate(() => ({ tap: document.body.classList.contains('need-tap'), playing: MusicKit.getInstance().isPlaying, txt: document.getElementById('tapStartText').textContent }));
      if (s.tap && !asked) { asked = s.txt; await tv.waitForTimeout(400); await tv.screenshot({ path: out + 'vis/tap-' + (process.env.TAG || 'x') + '-end.png' }); await tv.click('#tapStart'); }
      playing = s.playing; await tv.waitForTimeout(250);
    }
    await tv.waitForTimeout(500); t = await tv.evaluate(() => MusicKit.getInstance().currentPlaybackTime);
    const btns = await tv.evaluate(() => [...document.querySelectorAll('#end button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.textContent.trim() + ':' + (b.contains(e) ? 'reachable' : 'COVERED'); }));
    console.log('victory song: asked for tap:', asked, '| playing:', playing, '| at', t.toFixed(1), '| end buttons', btns.join(', '));
  }
  console.log('restarts from the top:', await tv.evaluate(() => window.__restarts || 0), '| plays', await tv.evaluate(() => window.__plays));
  if (process.env.LOG) console.log((await tv.evaluate(() => window.__log)).join('\n'));
  console.log(fails ? 'FAILED ' + fails : 'ALL OK');
  await b.close(); srv.close();
})();
