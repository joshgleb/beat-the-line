const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const here = process.env.BTL_TEST_DIR || __dirname, root = process.env.ROOT || path.resolve(here, '../..'), out = process.cwd() + '/'; // run.sh runs these from a scratch folder, so screenshots never land in the repo
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(d); } }); }).listen(+process.env.PORT||8766);
const fakeYT = fs.readFileSync(here + '/' + 'fakeyt.js', 'utf8');
const SONGS = (() => { const w = {}; new Function('window', fs.readFileSync(root + '/songs.js', 'utf8') + fs.readFileSync(root + '/songs-kids.js', 'utf8') + ['xmas','club','eighties','rock','screen','country','hiphop','punk','onehit','kidspop','cartoons','toons'].map(f => fs.readFileSync(root + '/songs-' + f + '.js', 'utf8')).join(''))(w); return [...w.SONGS, ...w.KIDS_SONGS, ...w.XMAS_SONGS, ...w.CLUB_SONGS, ...w.EIGHTIES_SONGS, ...w.ROCK_SONGS, ...w.SCREEN_SONGS, ...(w.COUNTRY_SONGS || []), ...(w.HIPHOP_SONGS || []), ...(w.PUNK_SONGS || []), ...(w.ONEHIT_SONGS || []), ...(w.KIDSPOP_SONGS || []), ...(w.CARTOON_SONGS || []), ...(w.TOON_SONGS || [])]; })();
async function mocks(pg) {
  pg.on('pageerror', e => console.log('PAGEERROR', e.message));
  pg.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) console.log('console', m.text()); });
  await pg.route('https://fonts.googleapis.com/**', r => r.abort());
  await pg.route('https://www.youtube.com/iframe_api', r => r.fulfill({ body: fakeYT, contentType: 'text/javascript' }));
  await pg.route('https://lrclib.net/**', r => {
    const title = new URL(r.request().url()).searchParams.get('track_name');
    const song = SONGS.find(s => s.title.replace(/\(.*?\)/g, '').trim() === title);
    let lrc = ''; for (let i = 0; i < 20; i++) { const t = 4 + i * 4; lrc += `[00:${String(t % 60).padStart(2, '0')}.00]`.replace('[00:', `[0${Math.floor(t / 60)}:`) + ` ${i === 14 ? 'Oh yeah ' + song.a + ' tonight' : 'Filler line ' + i}\n`; }
    r.fulfill({ json: [{ artistName: song.artist, duration: 150, syncedLyrics: lrc, instrumental: false }], headers: { 'access-control-allow-origin': '*' } });
  });
  await pg.route('https://www.googleapis.com/**', r => {
    const u = r.request().url();
    if (u.includes('/search')) return r.fulfill({ json: { items: [{ id: { videoId: 'v' + (++global.__vid || (global.__vid = 1)) } }] }, headers: { 'access-control-allow-origin': '*' } });
    r.fulfill({ json: { items: [{ id: new URL(u).searchParams.get('id'), status: { embeddable: true }, contentDetails: { duration: 'PT2M30S' }, snippet: { title: SONGS.map(s => s.title).join(' '), channelTitle: 'Artist - Topic' } }] }, headers: { 'access-control-allow-origin': '*' } });
  });
}
async function playBonus(tv, phones, shot) {
  await tv.waitForSelector('#bonus:not([hidden])', { timeout: 10000 });
  await tv.waitForTimeout(400);
  if (shot) { await shot(tv, 'tv-7-bet'); await phones[0].waitForSelector('#pBets:not([hidden])'); await shot(phones[0], 'phone-bet'); }
  console.log('bonus:', (await tv.textContent('#bonusQ')).trim(), '|', (await tv.textContent('#bonusSong')).trim());
  for (const ph of phones) { await ph.waitForSelector('#pBets:not([hidden])'); await ph.click('#pBets .btn:last-child'); }
  if (await tv.isVisible('#tvBet')) await tv.click('#tvBet [data-bet]:nth-of-type(2)');
  await tv.waitForSelector('#bonus[data-phase="trivia"]', { timeout: 25000 }); await tv.waitForTimeout(900); // the phones ignore answer taps for 0.7 s after they appear
  if (shot) { await phones[0].waitForSelector('#pChoices:not([hidden])'); await shot(tv, 'tv-8-trivia'); await shot(phones[0], 'phone-trivia'); }
  const q = (await tv.textContent('#bonusQ')).trim();
  const right = await tv.evaluate(q => Object.values(TRIVIA).flat().find(t => t.q === q).a, q);
  for (const [i, ph] of phones.entries()) {
    await ph.waitForSelector('#pChoices:not([hidden])');
    if (i === 0) await ph.locator('#pChoices .ch', { hasText: right }).first().click();
    else await ph.locator('#pChoices .ch:not(:has-text("' + right.replace(/"/g, '\\"') + '"))').first().click();
  }
  if (await tv.locator('#bonusChoices .ch:not([disabled])').count()) await tv.locator('#bonusChoices .ch', { hasText: right }).first().click();
  await tv.waitForSelector('#bonus[data-phase="bonus"]', { timeout: 20000 }); await tv.waitForTimeout(700);
  if (shot) { await shot(tv, 'tv-9-bonus'); await shot(phones[0], 'phone-bonus'); if (phones[1]) await shot(phones[1], 'phone-bonus-wrong'); }
  console.log('bonus results:', (await tv.textContent('#bonusResults')).replace(/\s+/g, ' '), '| phone0:', (await phones[0].textContent('#pStatus')).replace(/\s+/g, ' ').slice(0, 60));
  await tv.click('#bonusNext');
  await tv.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
}
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ permissions: ['camera'] });
  const tv = await ctx.newPage(); await tv.setViewportSize(process.env.TVWH ? { width: +process.env.TVWH.split('x')[0], height: +process.env.TVWH.split('x')[1] } : process.env.LAND ? { width: 852, height: 372 } : { width: 1280, height: 720 }); await mocks(tv);
  await tv.goto('http://localhost:'+(process.env.PORT||8766)+'/?local=1');
  await tv.click(process.env.KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code'); console.log('code', code);
  await tv.fill('#ytKey', 'k'); await tv.click('#saveKey'); if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  await tv.fill('#tvName', 'Host'); await tv.press('#tvName', 'Enter');
  await tv.waitForSelector('#tvLook:not([hidden])'); await tv.click('#tvLookPhoto'); await tv.waitForSelector('#tvLook[data-mode="cam"]'); await tv.waitForTimeout(600); 
  await tv.click('#tvLookSnap'); await tv.click('#tvLookWins [data-win] >> nth=0'); await tv.click('#tvLookProps [data-prop="2"]'); await tv.waitForTimeout(200); console.log('host look popup:', await tv.isVisible('#tvLook'));
  await tv.click('#tvLookDone');
  const phones = [];
  for (const name of (process.env.MANY ? ['Josh', 'Sam', 'Tiffany', 'Corey', 'Dana', 'Marcus', 'Jen'] : ['Josh', 'Sam'])) {
    const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
    await ph.addInitScript(() => ['btl-name','btl-cid','btl-lastcode'].forEach(k => localStorage.removeItem(k)));
    await ph.goto('http://localhost:'+(process.env.PORT||8766)+'/?join='+code+'&local=1');
    await ph.fill('#joinName', name); await ph.click('#joinForm .btn.big');
    await ph.waitForSelector('#pLook:not([hidden])');
    if (!phones.length) { // first phone: a selfie (stand-in camera), Santa-style prop slot 1
      await ph.click('#lookPhoto'); await ph.waitForSelector('#pLook[data-mode="cam"]'); await ph.waitForTimeout(700);
      
      await ph.click('#lookSnap'); await ph.click(process.env.WIN ? '#pWins [data-win="' + process.env.WIN + '"]' : '#pWins [data-win] >> nth=0'); await ph.click('.prop-pick[data-prop="1"]');
      if (process.env.WIN) { await ph.click('#lookWin'); await ph.click('#pWins [data-win="' + process.env.WIN + '"]'); console.log('picked', await ph.evaluate(() => document.querySelector('#lookWin').textContent)); }
      
    } else { if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar'); await ph.click('#pPick .cp-card >> nth=' + (((phones.length % 6 + 1)) - 1 + (process.env.CHAROFF ? +process.env.CHAROFF : 0)) % 12); await ph.click('#pWins [data-win] >> nth=0'); }
    await ph.click('#lookDone');
    await ph.waitForSelector('#pgame.active');
    phones.push(ph);
  }
  await tv.waitForTimeout(300);
  console.log('lobby players:', await tv.textContent('#lobbyPlayers'));
  await tv.screenshot({ path: out + 't1-lobby.png' });
  await phones[0].screenshot({ path: out + 't2-phone-lobby.png' });
  await phones[1].click('#lookPreview'); await tv.waitForTimeout(250);
  console.log('tapping your picture does nothing on the TV (no dancing):', await tv.evaluate(() => document.querySelectorAll('#lobbyPlayers .bump').length) === 0);
  await tv.screenshot({ path: out + 't1b-lobby.png' });
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  await tv.selectOption('#roundCount', '5');
  if (!process.env.KIDS) await tv.selectOption('#level', process.env.LEVEL || '4');
  console.log('mode select', await tv.inputValue('#mode'), 'level hidden', await tv.isHidden('#levelField'));
  if (process.env.MC) await tv.selectOption('#answerMode', 'mc');
  if (process.env.XMAS) await tv.selectOption('#cat', 'xmas');
  if (process.env.CAT) await tv.selectOption('#cat', process.env.CAT);
  if (sideways) await tv.click('#setDone');
  const MC = !!(process.env.KIDS || process.env.MC);
  const answerOn = async (ph, text) => {
    if (MC) { const btn = ph.locator('#pChoices .ch', { hasText: text }).first(); if (await btn.count()) return btn.click(); return ph.locator('#pChoices .ch').first().click(); }
    await ph.fill('#pAnswerText', text); await ph.click('#pAnswer button[type=submit]');
  };
  await tv.click('#startGame');
  await tv.waitForSelector('#round.active');
  console.log('roundNo', await tv.textContent('#roundNo'));
  await tv.click('#playBtn');
  await phones[0].waitForSelector(MC ? '#pChoices:not([hidden])' : '#pAnswer:not([hidden])');
  const song = await tv.evaluate(() => TV.song);
  console.log('song lv', song.lv, song.title);
  await phones[0].screenshot({ path: out + 't3a-phone-choices.png' });
  await answerOn(phones[0], MC ? song.c[0] : 'banana');
  if (MC) { await tv.screenshot({ path: out + 't4a-tv-choices.png' }); await tv.locator('#tvChoices .ch', { hasText: song.a }).first().click(); }
  else { await tv.fill('#tvAnswerText', song.a); await tv.press('#tvAnswerText', 'Enter'); }
  await phones[1].waitForTimeout(400);
  await answerOn(phones[1], MC ? song.a : song.a.toUpperCase() + '!!');
  await phones[0].waitForTimeout(200);
  console.log('phone0 live status:', await phones[0].textContent('#pStatus'), '| lockCount', await tv.textContent('#lockCount'), '| tvOut', await tv.isVisible('#tvOut'));
  await phones[0].screenshot({ path: out + 't3-phone-locked.png' });
  await tv.screenshot({ path: out + 't4-tv-live.png' });
  console.log('now playing during round:', await tv.textContent('#nowPlaying'), await tv.isVisible('#nowPlaying'));
  await tv.waitForSelector('#reveal:not([hidden])', { timeout: 20000 });
  await phones[1].waitForTimeout(450);
  await tv.screenshot({ path: out + 't5a-tv-reveal-anim.png' });
  await phones[1].waitForTimeout(1500);
  await tv.screenshot({ path: out + 't5-tv-reveal.png' });
  await phones[1].screenshot({ path: out + 't6-phone-right.png' });
  await phones[0].screenshot({ path: out + 't6b-phone-wrong.png' });
  console.log('who', await tv.textContent('#revealWho'));
  console.log('results', (await tv.textContent('#results')).replace(/\s+/g, ' '));
  console.log('music playing after reveal?', await tv.evaluate(() => new Promise(r => setTimeout(() => r(document.querySelector('#yt') && 1), 10))));
  await tv.click('#musicBtn'); console.log('musicBtn now', await tv.textContent('#musicBtn'));
  await tv.click('#musicBtn'); console.log('musicBtn now', await tv.textContent('#musicBtn'));
  await tv.click('.fix summary');
  await tv.click('[data-report="Wrong song or version played"]');
  console.log('reportMsg:', await tv.textContent('#reportMsg'));
  console.log('stored:', await tv.evaluate(() => localStorage.getItem('btl-reports')));
  await tv.click('#revealAttempts li:first-child button');
  console.log('after fix', (await tv.textContent('#results')).replace(/\s+/g, ' '));
  await tv.click('.fix summary');
  for (let i = 0; i < 4; i++) {
    await tv.click('#nextBtn'); if (i === 3) await playBonus(tv, phones); await tv.click('#playBtn');
    const s = await tv.evaluate(() => TV.song); console.log('round', i + 2, 'lv', s.lv, await tv.textContent('#roundNo'));
    if (i === 3) { await phones[0].waitForSelector(MC ? '#pChoices:not([hidden])' : '#pAnswer:not([hidden])'); await answerOn(phones[0], s.a); }
    await tv.waitForSelector('#reveal:not([hidden])', { timeout: 20000 });
  }
  console.log('final results', (await tv.textContent('#results')).replace(/\s+/g, ' '));
  if (process.env.BLOCKEND) await tv.evaluate(() => window.__blockLoad = true);
  await tv.click('#nextBtn'); await tv.waitForSelector('#end.active');
  if (process.env.BLOCKEND) {
    await tv.waitForTimeout(3200);
    const st = await tv.evaluate(() => { const reach = id => { const r = document.getElementById(id).getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e && (e.id === id || e.closest('#' + id)) ? 'reachable' : 'COVERED by ' + (e?.id || e?.className); };
      const w = document.getElementById('playerWrap').getBoundingClientRect();
      return { big: document.getElementById('playerWrap').classList.contains('big'), hint: !document.getElementById('tapHint').hidden && document.getElementById('tapHint').textContent, player: [w.x, w.y, w.width, w.height].map(Math.round).join(','), again: reach('againBtn'), lobby: reach('lobbyBtn') }; });
    console.log('blocked victory song:', JSON.stringify(st));
    await tv.screenshot({ path: out + 'vis/t7-end-blocked-' + (process.env.TAG || 'x') + '.png' });
    await tv.click('#playerWrap'); await tv.waitForTimeout(600);
    console.log('after tapping the video:', JSON.stringify(await tv.evaluate(() => ({ unstarted: window.__unstarted, big: document.getElementById('playerWrap').classList.contains('big'), hint: !document.getElementById('tapHint').hidden }))));
  }
  await phones[0].waitForTimeout(300);
  await tv.waitForTimeout(3800); // the podium build: the winner (and the victory song's card) arrive at about 3 s
  await tv.screenshot({ path: out + 't7-end.png' });
  console.log('victory:', await tv.isVisible('#nowPlaying'), await tv.textContent('#nowPlaying'), JSON.stringify(await tv.evaluate(() => window.__loaded)));
  await tv.click('#lobbyBtn'); await tv.waitForTimeout(200);
  console.log('lobby reports visible:', await tv.isVisible('#reportsBox'), await tv.textContent('#reportCount'));
  if (await tv.isVisible('#setBtn')) await tv.click('#setBtn'); await tv.click('#reportsBox summary'); await tv.screenshot({ path: out + 't8-reports.png' });
  console.log('phone end:', await phones[0].textContent('#pStatus'));
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
