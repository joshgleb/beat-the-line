const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const here = process.env.BTL_TEST_DIR || __dirname, root = process.env.ROOT || path.resolve(here, '../..'), out = process.cwd() + '/'; // run.sh runs these from a scratch folder, so screenshots never land in the repo
const types = { webp: 'image/webp', jpg: 'image/jpeg', js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(d); } }); }).listen(+process.env.PORT||8766);
const fakeYT = fs.readFileSync(here + '/' + 'fakeyt2.js', 'utf8');
const SONGS = (() => { const w = {}; new Function('window', fs.readFileSync(root + '/songs.js', 'utf8') + fs.readFileSync(root + '/songs-kids.js', 'utf8') + ['xmas','club','eighties','rock','screen','country','hiphop','punk','onehit','kidspop','cartoons','toons'].map(f => fs.readFileSync(root + '/songs-' + f + '.js', 'utf8')).join('') + (fs.existsSync(root + '/songs-apple.js') ? fs.readFileSync(root + '/songs-apple.js', 'utf8') : ''))(w); return [...w.SONGS, ...w.KIDS_SONGS, ...w.XMAS_SONGS, ...w.CLUB_SONGS, ...w.EIGHTIES_SONGS, ...w.ROCK_SONGS, ...w.SCREEN_SONGS, ...(w.COUNTRY_SONGS || []), ...(w.HIPHOP_SONGS || []), ...(w.PUNK_SONGS || []), ...(w.ONEHIT_SONGS || []), ...(w.KIDSPOP_SONGS || []), ...(w.CARTOON_SONGS || []), ...(w.TOON_SONGS || [])]; })();
async function mocks(pg) {
  pg.on('pageerror', e => console.log('PAGEERROR', e.message));
  pg.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) console.log('console', m.text()); });
  await pg.route('https://www.youtube.com/iframe_api', r => r.fulfill({ body: fakeYT, contentType: 'text/javascript' }));
  await pg.route('https://lrclib.net/**', r => {
    const title = new URL(r.request().url()).searchParams.get('track_name');
    const song = SONGS.find(s => s.title.replace(/\(.*?\)/g, '').trim() === title);
    let lrc = ''; for (let i = 0; i < 20; i++) { const t = 4 + i * 4; lrc += `[00:${String(t % 60).padStart(2, '0')}.00]`.replace('[00:', `[0${Math.floor(t / 60)}:`) + ` ${i === 14 ? 'Oh yeah ' + song.a + ' tonight' : 'Filler line ' + i}\n`; }
    r.fulfill({ json: [{ artistName: song.artist, duration: 150, syncedLyrics: lrc, instrumental: false }], headers: { 'access-control-allow-origin': '*' } });
  });
  await pg.route('https://js-cdn.music.apple.com/**', r => r.fulfill({ body: fs.readFileSync(here + '/' + 'fakemk.js', 'utf8'), contentType: 'text/javascript' }));
  await pg.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#e0457b"/><circle cx="150" cy="150" r="60" fill="#1b0b3a"/></svg>', contentType: 'image/svg+xml' }));
  await pg.route('https://api.music.apple.com/**', r => {
    global.__amSearches = (global.__amSearches || 0) + 1;
    const term = new URL(r.request().url()).searchParams.get('term'); if (term == null) return r.fulfill({ status: 404, json: { errors: [] }, headers: { 'access-control-allow-origin': '*' } }); // a song by its number (the final round's preview): not in the pretend catalog (global.__terms = global.__terms || []).push(term);
    const song = SONGS.find(s => term.startsWith(s.title.replace(/\(.*?\)/g, '').trim())) || SONGS[0];
    r.fulfill({ json: { results: { songs: { data: [{ id: 'am' + (++global.__vid || (global.__vid = 1)), attributes: { name: song.title, artistName: song.artist.replace(/^\*/, ''), albumName: 'Greatest Hits', durationInMillis: 150500, artwork: { url: 'https://is1-ssl.mzstatic.com/art/{w}x{h}.jpg' } } }] } } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await pg.route('https://www.googleapis.com/**', r => {
    const u = r.request().url();
    if (u.includes('/search')) return r.fulfill({ json: { items: [{ id: { videoId: 'v' + (++global.__vid || (global.__vid = 1)) } }] }, headers: { 'access-control-allow-origin': '*' } });
    r.fulfill({ json: { items: [{ id: new URL(u).searchParams.get('id'), status: { embeddable: true }, contentDetails: { duration: 'PT2M30S' }, snippet: { title: SONGS.map(s => s.title).join(' '), channelTitle: 'Artist - Topic' } }] }, headers: { 'access-control-allow-origin': '*' } });
  });
}
const V = process.env.V || 'v';
const TVSIZE = process.env.PORTRAIT ? { width: 390, height: 844 } : process.env.WH ? { width: +process.env.WH.split('x')[0], height: +process.env.WH.split('x')[1] } : process.env.MAX ? { width: 932, height: 430 } : { width: 852, height: 393 };
const NOTCH = async pg => { if (process.env.NOTCH) await pg.addStyleTag({ content: '@media (orientation:landscape){.screen{padding-left:59px!important;padding-right:59px!important;padding-bottom:max(6px,21px)!important}}' }); };
// finds visible text that runs off the screen or is clipped by its box
const CHECK = () => {
  const vw = innerWidth, vh = innerHeight, bad = [];
  const scr = document.querySelector('.screen.active');
  const els = [...(scr ? scr.querySelectorAll('*') : []), ...document.querySelectorAll('#dock *, #toast')];
  for (const el of els) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;
    if (el.closest('.toast')) continue;
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!hasText && !['BUTTON','INPUT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.right > vw + 1 || r.bottom > vh + 1 || r.left < -1 || r.top < -1) bad.push('OFFSCREEN ' + el.tagName + '#' + el.id + '.' + el.className + ' "' + el.textContent.trim().slice(0, 30) + '" ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflow !== 'visible' || cs.overflowY !== 'visible') {
        const q = p.getBoundingClientRect();
        if (r.bottom > q.bottom + 2 || r.top < q.top - 2 || r.right > q.right + 2) { if (!(el.closest('.results') && p.matches('.results'))) bad.push('CLIPPED ' + el.tagName + '#' + el.id + '.' + el.className + ' "' + el.textContent.trim().slice(0, 30) + '" in ' + p.tagName + '#' + p.id + '.' + p.className); }
        break;
      }
    }
  }
  // overlapping dock vs buttons
  const dock = document.querySelector('#dock'); if (dock && getComputedStyle(dock).display !== 'none') {
    const d = document.querySelector('#playerWrap').getBoundingClientRect();
    for (const btn of (scr ? scr.querySelectorAll('button, .results li, .chat-title, .chat-artist, .chat-pills span') : [])) { if (!btn.offsetParent) continue; const r = btn.getBoundingClientRect(); if (r.width && r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) bad.push('UNDER MUSIC TILE ' + btn.tagName + '#' + btn.id + ' "' + btn.textContent.trim().slice(0, 24) + '"'); }
  }
  // OVERLAP: two separate visible things (text, buttons, pictures) drawn on top of each other
  {
    const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && !e.closest('details:not([open]) > :not(summary), [hidden], #fx, .confetti, #toast'); };
    const items = [...new Set([...(scr ? scr.querySelectorAll('h1,h2,h3,p,button,a,input,.lk,.lk-thumb,.avf,.count,.champ,.block,.pill,.tag,#roundNo,#incomingLabel,#nowPlaying,.np-card,label') : []), ...document.querySelectorAll('#dock > *, #nowPlaying, #playerWrap')])]
      .filter(e => vis(e) && (e.matches('.lk,.lk-thumb,.avf,input,button,#nowPlaying,#playerWrap') || e.textContent.trim()))
      .filter(e => !e.parentElement.closest('.lk,.lk-thumb,button,.avf'));
    const modal = document.querySelector('body.set-open #setCard, #tvLook:not([hidden])');
    const items2 = modal ? items.filter(e => modal.contains(e)) : items.filter(e => !e.matches('.lineup li > button'));
    items.length = 0; items.push(...items2);
    const R = items.map(e => e.getBoundingClientRect()), seen = new Set();
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j]; if (a.contains(b) || b.contains(a)) continue;
      const x = Math.min(R[i].right, R[j].right) - Math.max(R[i].left, R[j].left), y = Math.min(R[i].bottom, R[j].bottom) - Math.max(R[i].top, R[j].top);
      if (x > 4 && y > 4 && x * y > 60) { const k = (a.id || a.className) + '|' + (b.id || b.className); if (seen.has(k)) continue; seen.add(k);
        const nm = e => e.tagName + '#' + e.id + '.' + String(e.className.baseVal ?? e.className).slice(0, 18) + ' "' + e.textContent.trim().slice(0, 18) + '"';
        bad.push('OVERLAP ' + nm(a) + ' x ' + nm(b)); }
    }
  }
  const se = document.scrollingElement; if (se.scrollHeight > innerHeight + 2) { bad.push('PAGE SCROLLS: ' + se.scrollHeight + ' > ' + innerHeight); const low = [...document.querySelectorAll('.screen.active *')].filter(e => e.getClientRects().length && e.getBoundingClientRect().bottom > innerHeight + 2).filter(e => ![...e.children].some(c => c.getBoundingClientRect().bottom > innerHeight + 2)).slice(0, 4).map(e => e.tagName + '#' + e.id + '.' + String(e.className.baseVal ?? e.className).slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().top) + '-' + Math.round(e.getBoundingClientRect().bottom)); bad.push('LOW: ' + low.join(' , ')); }
  if (se.scrollWidth > innerWidth + 2) bad.push('PAGE SCROLLS SIDEWAYS: ' + se.scrollWidth);
  return [...new Set(bad)];
};
async function playBonus(tv, phones, shot) {
  await tv.waitForSelector('#bonus:not([hidden])', { timeout: 10000 });
  await tv.waitForTimeout(400);
  // the phones show the TV's lightning clock, within a second of it
  const clockCheck = async when => {
    const vis = await phones[0].isVisible('#pClock'), p = vis ? +(await phones[0].textContent('#pClock')) : NaN, t = +(await tv.textContent('#bonusTime'));
    const ok = vis && Math.abs(p - t) <= 1;
    console.log(ok ? `phone-clock-${when} OK` : `phone-clock-${when} NOT IN STEP (phone ${vis ? p : 'none'}, TV ${t})`); if (!ok) process.exitCode = 1;
  };
  await phones[0].waitForSelector('#pClock:not([hidden])', { timeout: 5000 }).catch(() => {}); await clockCheck('bet');
  if (shot) { await shot(tv, 'tv-7-bet'); await phones[0].waitForSelector('#pBets:not([hidden])'); await shot(phones[0], 'phone-bet'); }
  console.log('bonus:', (await tv.textContent('#bonusQ')).trim(), '|', (await tv.textContent('#bonusSong')).trim());
  for (const ph of phones) { await ph.waitForSelector('#pBets:not([hidden])'); await ph.click('#pBets .btn:last-child'); }
  if (await tv.isVisible('#tvBet')) await tv.click('#tvBet [data-bet]:nth-of-type(2)');
  await tv.waitForSelector('#bonus[data-phase="trivia"]', { timeout: 25000 }); await tv.waitForTimeout(300);
  await phones[0].waitForTimeout(1200); await clockCheck('trivia');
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
  const report = async (pg, tag) => { const bad = await pg.evaluate(CHECK); console.log(tag, bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); };
  const shot = async (pg, name) => { await pg.screenshot({ path: out + 'vis/' + V + '-' + name + '.png' }); await report(pg, name); };
  const ctx = await b.newContext({ deviceScaleFactor: 1, reducedMotion: 'no-preference', permissions: ['camera'] });
  const tv = await ctx.newPage(); await tv.setViewportSize(TVSIZE); await mocks(tv);
  await tv.goto('http://localhost:' + (process.env.PORT || 8766) + (process.env.BETA ? '/beta/' : '/') + '?local=1');
  await NOTCH(tv); await tv.evaluate(() => document.fonts.ready); await tv.waitForTimeout(600);
  { const bad = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/' + V + '-home.png' }); console.log('home', bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); }
  await tv.click('#home .rules summary'); { const bad = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/' + V + '-home-rules.png' }); console.log('home-rules', bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); } await tv.click('#home .rules summary');
  { const pj = await ctx.newPage(); await pj.setViewportSize(TVSIZE); await mocks(pj); await pj.goto('http://localhost:' + (process.env.PORT || 8766) + '/?local=1'); await pj.evaluate(() => document.fonts.ready); await pj.click('#goJoin'); await pj.waitForTimeout(400); const bad = await pj.evaluate(CHECK); await pj.screenshot({ path: out + 'vis/' + V + '-join.png' }); console.log('join', bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); await pj.close(); }
  await tv.click(process.env.KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (!process.env.BETA) { await tv.fill('#ytKey', 'k'); await tv.click('#saveKey'); }
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  await tv.waitForTimeout(300); await shot(tv, 'lobby-empty');
  if (!process.env.ONE) {
  await tv.fill('#tvName', 'Host'); await tv.press('#tvName', 'Enter');
  await tv.waitForSelector('#tvLook:not([hidden])'); await tv.click('#tvLookPhoto'); await tv.waitForSelector('#tvLook[data-mode="cam"]'); await tv.waitForTimeout(600); { const bad = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/' + V + '-host-cam.png' }); console.log('host-cam', bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); }
  await tv.click('#tvLookSnap'); await tv.click('#tvLookWins [data-win] >> nth=0'); await tv.click('#tvLookProps [data-prop="2"]'); await tv.waitForTimeout(200); { const bad = await tv.evaluate(CHECK); await tv.screenshot({ path: out + 'vis/' + V + '-host-look.png' }); console.log('host-look', bad.length ? '\n  ' + bad.join('\n  ') : 'OK'); }
  await tv.click('#tvLookDone');
  }
  const names = process.env.MANY ? ['Josh', 'Sam', 'Tiffany', 'Corey', 'Dana', 'Marcus', 'Jennifer'] : process.env.ONE ? ['Lily'] : ['Josh', 'Sam'];
  const phones = [];
  for (const name of names) {
    const ph = await ctx.newPage(); await ph.setViewportSize(process.env.PHONEWH ? { width: +process.env.PHONEWH.split('x')[0], height: +process.env.PHONEWH.split('x')[1] } : process.env.PHONELAND ? { width: 852, height: 393 } : { width: 390, height: 844 }); await mocks(ph);
    await ph.addInitScript(() => ['btl-name', 'btl-cid', 'btl-lastcode'].forEach(k => localStorage.removeItem(k)));
    await ph.goto('http://localhost:' + (process.env.PORT || 8766) + '/?join=' + code + '&local=1');
    await ph.fill('#joinName', name); await ph.click('#joinForm .btn.big');
    await ph.waitForSelector('#pLook:not([hidden])');
    if (!phones.length) { // first phone: a selfie (stand-in camera), Santa-style prop slot 1
      await ph.click('#lookPhoto'); await ph.waitForSelector('#pLook[data-mode="cam"]'); await ph.waitForTimeout(700);
      await ph.screenshot({ path: out + 'vis/' + V + '-phone-cam.png' }); console.log('phone-cam', (await ph.evaluate(CHECK)).join(' | ') || 'OK');
      await ph.click('#lookSnap'); await ph.click(process.env.WIN ? '#pWins [data-win="' + process.env.WIN + '"]' : '#pWins [data-win] >> nth=0'); await ph.click('.prop-pick[data-prop="1"]');
      await ph.screenshot({ path: out + 'vis/' + V + '-phone-look.png' }); console.log('phone-look', (await ph.evaluate(CHECK)).join(' | ') || 'OK');
    } else { if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar'); await ph.click('#pPick .cp-card >> nth=' + (((phones.length % 6 + 1)) - 1 + (process.env.CHAROFF ? +process.env.CHAROFF : 0)) % 12); await ph.click('#pWins [data-win] >> nth=0'); }
    await ph.click('#lookDone');
    await ph.waitForSelector('#pgame.active'); phones.push(ph);
  }
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  await tv.selectOption('#roundCount', '5');
  if (process.env.MC) await tv.selectOption('#answerMode', 'mc');
  if (process.env.CAT) await tv.selectOption('#cat', process.env.CAT);
  if (process.env.LEVEL) await tv.selectOption('#level', process.env.LEVEL);
  if (sideways) await tv.click('#setDone');
  const MC = !!(process.env.KIDS || process.env.MC);
  await shot(tv, 'lobby');
  if (sideways) { await tv.click('#setBtn'); await tv.waitForTimeout(200); await shot(tv, 'lobby-settings'); await tv.click('#setDone'); }
  await tv.click('#startGame'); await tv.waitForSelector('#round.active');
  const P2 = () => phones[1] || phones[0];
  for (let round = 1; round <= 5; round++) {
    if (round === 2) { await tv.waitForTimeout(700); await shot(tv, 'tv-2-ready'); } // the round card has landed (Apple copy)
    if (round === 5) { await playBonus(tv, phones, shot); await tv.waitForTimeout(700); await shot(tv, 'tv-5-ready'); }
    await tv.click('#playBtn');
    const s = await tv.evaluate(() => TV.song);
    const ans = async (ph, t) => { if (MC) { const x = ph.locator('#pChoices .ch', { hasText: t }).first(); await ph.waitForSelector('#pChoices:not([hidden])'); return (await x.count()) ? x.click() : ph.locator('#pChoices .ch').first().click(); } await ph.waitForSelector('#pAnswer:not([hidden])'); await ph.fill('#pAnswerText', t); await ph.click('#pAnswer button[type=submit]'); };
    await ans(phones[0], s.a); // Josh always right -> streak
    if (round === 5) {
      await tv.evaluate(() => window.__setRate(1)); await tv.waitForTimeout(200);
      await shot(tv, 'tv-1-playing'); await shot(P2(), 'phone-live');
      await tv.waitForFunction(() => document.body.classList.contains('incoming'), null, { timeout: 60000 });
      await tv.evaluate(() => window.__setRate(0.05)); await tv.waitForTimeout(500);
      await shot(tv, 'tv-2-incoming'); await P2().waitForTimeout(300); await shot(P2(), 'phone-buzz');
      await tv.evaluate(() => window.__setRate(8));
    } else if (phones[1]) await ans(phones[1], MC ? (s.c || [s.a])[0] : 'banana');
    await tv.waitForSelector('#reveal:not([hidden])', { timeout: 60000 });
    if (round === 4) {
      await tv.waitForTimeout(3200); await shot(tv, 'tv-3-reveal'); if (process.env.FIXOPEN) { await tv.click('#reveal .fix summary'); await tv.waitForTimeout(300); const r = await tv.evaluate(() => { const d = document.querySelector('#reveal .fix'), b = d.getBoundingClientRect(); return { bottom: Math.round(b.bottom), page: document.documentElement.scrollHeight, vh: innerHeight, open: d.open }; }); console.log('FIXOPEN', JSON.stringify(r)); await tv.evaluate(() => scrollTo(0, 1e5)); await tv.waitForTimeout(150); await tv.screenshot({ path: out + 'vis/' + V + '-tv-3b-fix.png' }); await tv.evaluate(() => scrollTo(0, 0)); await tv.click('#reveal .fix summary'); await tv.waitForTimeout(200); }
      await shot(phones[0], 'phone-streak');
      await tv.waitForSelector('#chat:not([hidden])', { timeout: 20000 }); await tv.waitForTimeout(400);
      await shot(tv, 'tv-4-chat');
    }
    if (round < 5) await tv.click(round === 4 ? '#chatNext' : '#nextBtn'); else await tv.click('#nextBtn').catch(() => tv.click('#chatNext'));
  }
  console.log('streak', await tv.evaluate(() => document.querySelector('#miniScores').textContent.replace(/\s+/g, ' ')));
  await tv.waitForSelector('#end.active'); await tv.waitForTimeout(4600); await shot(tv, 'tv-6-end'); if (process.env.DEBUGEND) console.log('ENDDBG', await tv.evaluate(() => ['#end','#end > h2','#podium','#finalScores','#end > .row'].map(q => { const e = document.querySelector(q), c = getComputedStyle(e), r = e.getBoundingClientRect(); return q + ' ' + c.display + ' ' + c.flex + ' h=' + Math.round(r.height) + ' top=' + Math.round(r.top) + ' minH=' + c.minHeight + ' maxH=' + c.maxHeight + ' ov=' + c.overflowY + ' pad=' + c.paddingTop; }).join('\n')));
  await shot(phones[0], 'phone-end');
  if (process.env.BETA) console.log('beta songs:', (global.__terms || []).join(' / '), '\nbeta: apple searches', global.__amSearches, '| authorized', await tv.evaluate(() => window.__authorized), '| plays', await tv.evaluate(() => window.__plays), '| last seek', await tv.evaluate(() => window.__lastSeek), '| art', await tv.evaluate(() => document.querySelector('#yt img')?.src));
  await b.close(); srv.close();
})();
