// The winner's own victory song plays at the end of an Apple Music game, and the last round's song doesn't carry on.
// The lyrics site offers two versions of every song (158 s first, then 150 s) and Apple's recording is 150.5 s, so the
// song only matches through the second version (as with a radio edit and an album cut). ONEVERSION=1: one version only.
// NOLYRICS=1: no lyrics for the victory song at all (it must still be found and played).
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const tv = await ctx.newPage(); await tv.setViewportSize({ width: 932, height: 430 });
  await mocks(tv);
  let winTitle = '';
  await tv.route('https://lrclib.net/**', r => {
    const title = new URL(r.request().url()).searchParams.get('track_name');
    const song = SONGS.find(s => s.title.replace(/\(.*?\)/g, '').trim() === title);
    if (process.env.NOLYRICS && title === winTitle) return r.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } });
    let lrc = ''; for (let i = 0; i < 20; i++) { const t = 4 + i * 4; lrc += `[0${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}.00] ${i === 14 ? 'Oh yeah ' + song.a + ' tonight' : 'Filler line ' + i}\n`; }
    const v = d => ({ artistName: song.artist, duration: d, syncedLyrics: lrc, instrumental: false });
    r.fulfill({ json: process.env.ONEVERSION ? [v(150)] : [v(158), v(150)], headers: { 'access-control-allow-origin': '*' } });
  });
  const port = process.env.PORT || 8766;
  await tv.goto(`http://localhost:${port}/beta/?local=1`);
  await tv.click('#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
  await ph.goto(`http://localhost:${port}/?join=${code}&local=1`);
  await ph.fill('#joinName', 'Sam'); await ph.click('#joinForm .btn.big');
  await ph.waitForSelector('#pLook:not([hidden])'); if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar'); await ph.click('#pPick .cp-card >> nth=1');
  winTitle = await ph.textContent('#pWins [data-win] >> nth=2 >> b'); // Sam's pick: the third of five
  await ph.click('#pWins [data-win] >> nth=2'); await ph.click('#lookDone');
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  await tv.selectOption('#cat', 'rock'); await tv.selectOption('#roundCount', '5'); await tv.selectOption('#answerMode', 'mc');
  if (sideways) await tv.click('#setDone');
  await tv.click('#startGame'); await tv.waitForSelector('#round.active', { timeout: 60000 });
  await tv.evaluate(() => window.__setRate(1));
  await tv.click('#playBtn', { timeout: 20000 }); await tv.waitForTimeout(1500);
  await ph.click('#pChoices button >> nth=0').catch(() => {}); // Sam answers, so Sam wins
  await tv.evaluate(() => window.__setRate(30));
  await tv.waitForSelector('#reveal:not([hidden])', { timeout: 60000 });
  await tv.evaluate(() => window.__setRate(1)); await tv.waitForTimeout(1500);
  const last = await tv.evaluate(() => ({ id: window.__loaded?.videoId, playing: MusicKit.getInstance().isPlaying }));
  await tv.click('#quitBtn'); await tv.waitForSelector('#end.active');
  let s = null;
  for (let i = 0; i < 40; i++) { // up to 10 s: the song may be looked up on the spot
    s = await tv.evaluate(() => ({ id: window.__loaded?.videoId, playing: MusicKit.getInstance().isPlaying, title: document.getElementById('npTitle').textContent, label: document.getElementById('npLabel').textContent, tap: document.body.classList.contains('need-tap') }));
    if (s.tap) await tv.click('#tapStart');
    if (s.playing && s.id !== last.id) break;
    await tv.waitForTimeout(250);
  }
  await tv.waitForTimeout(3500); await tv.screenshot({ path: out + 'vis/victory-' + (process.env.TAG || 'x') + '.png' });
  const ok = s.playing && s.id !== last.id && s.title === winTitle;
  console.log(`last round's song ${last.id} (playing ${last.playing}) -> end: queued ${s.id}, playing ${s.playing}, "${s.label}: ${s.title}" | Sam picked "${winTitle}" | ${ok ? 'OK' : 'PROBLEM'}`);
  console.log(ok ? 'ALL OK' : 'FAILED');
  await b.close(); srv.close(); process.exit(ok ? 0 : 1);
})();
