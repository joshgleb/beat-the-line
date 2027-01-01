(async () => {
  const b = await chromium.launch();
  const port = process.env.PORT || 8766, base = `http://localhost:${port}`, ROOT = process.env.SUB || '/';
  const W = (process.env.PH || '390x844').split('x').map(Number);
  const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const errs = []; const watch = (pg, who) => pg.on('pageerror', e => errs.push(who + ': ' + e.message));
  const tv = await ctx.newPage(); await tv.setViewportSize({ width: 852, height: 393 }); await mocks(tv); watch(tv, 'tv');
  await tv.goto(`${base}${ROOT}?local=1`); await NOTCH(tv);
  const assets = await tv.evaluate(async () => {
    const A = window.BTL_ART, urls = [...A.categories.flatMap(c => [c.bg, c.bgUp]), ...Object.values(A.moments).flatMap(m => [m.bg, m.bgUp]), ...A.characters.flatMap(c => [c.portrait, c.kidPortrait].map(u => (window.BTL_ROOT || '') + u))];
    const res = await Promise.all(urls.map(u => fetch(u).then(r => r.ok && r.headers.get('content-type'))));
    return { n: urls.length, ok: res.filter(x => x && x.includes('webp')).length, chars: A.characters.map(c => c.label).join(', '), variants: JSON.stringify(A.characters).includes('portraits') };
  });
  console.log(`pictures: ${assets.ok}/${assets.n} load | per-category variants left: ${assets.variants} | ${assets.chars}`);
  await tv.click('#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (!process.env.BETA) { await tv.fill('#ytKey', 'k'); await tv.click('#saveKey'); }
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const phone = async (name, seed) => {
    const ph = await ctx.newPage(); await ph.setViewportSize({ width: W[0], height: W[1] }); await mocks(ph); watch(ph, name);
    await ph.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); ['btl-name', 'btl-cid', 'btl-lastcode', 'btl-avatar', 'btl-char', 'btl-photo', 'btl-badge', 'btl-win'].forEach(k => localStorage.removeItem(k)); Object.entries(s || {}).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); } }, seed);
    await ph.goto(`${base}${ROOT}?join=${code}&local=1`);
    await ph.fill('#joinName', name); await ph.click('#joinForm .btn.big');
    await ph.waitForSelector('#pLook:not([hidden])'); await ph.waitForTimeout(500);
    return ph;
  };
  const panel = ph => ph.evaluate(() => { const p = document.getElementById('pLook'); const cards = [...document.querySelectorAll('#pPick .cp-card')]; const r = cards[0]?.getBoundingClientRect();
    const vis = e => e && e.offsetParent !== null; const track = document.querySelector('#pPick .cp-track');
    return { mode: p.dataset.mode, title: document.getElementById('lookTitle').innerText.replace(/\n/g, ' / '), picked: cards.filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.dataset.av).join() || 'none', card: r ? Math.round(r.width) + 'x' + Math.round(r.height) : '-', page: track ? Math.round(track.scrollLeft / track.clientWidth) + 1 : 0, back: vis(document.getElementById('lookCancel')), photo: vis(document.getElementById('lookPhoto')), badge: vis(document.getElementById('lookBadge')) }; });
  // 1. a brand-new player
  const p1 = await phone('Sam');
  let s = await panel(p1); console.log('new player lands on:', JSON.stringify(s));
  console.log('  TV shows them as:', await tv.evaluate(() => [...document.querySelectorAll('#lobbyPlayers li')].map(li => li.innerText.split('\n')[0] + '=' + (li.querySelector('.picking') ? '?' : li.querySelector('img')?.getAttribute('src'))).join(' ')));
  for (let pg = 1; pg <= 3; pg++) {
    await p1.waitForTimeout(500);
    await p1.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-page${pg}.png` });
    const bad = (await p1.evaluate(CHECK)).filter(x => !/cp-card|cp-name/.test(x)); const on = await p1.evaluate(() => { const t = document.querySelector('#pPick .cp-track'); const n = Math.round(t.scrollLeft / t.clientWidth); return [...t.children[n].querySelectorAll('.cp-name')].map(x => x.textContent).join(', '); });
    console.log(`  page ${pg}: ${on} | layout ${bad.length ? bad.join(' | ') : 'OK'}`);
    if (pg < 3) await p1.click('#pPick [data-go="1"]');
  }
  await p1.click('#pPick [data-av="country-queen"]'); await p1.waitForSelector('#pLook[data-mode="songs"]');
  s = await panel(p1); console.log('picked Country Queen ->', s.mode, '|', s.title, '| songs:', await p1.evaluate(() => [...document.querySelectorAll('#pWins [data-win]')].map(x => x.innerText.split('\n')[0]).join(', ')));
  await p1.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-songs.png` });
  await p1.click('#pWins [data-win] >> nth=2'); await p1.waitForSelector('#pLook[data-mode="edit"]');
  s = await panel(p1); console.log('picked a song ->', s.mode, '|', s.title, '| card:', await p1.evaluate(() => document.querySelector('#lookPreview img')?.getAttribute('src')), '|', await p1.textContent('#lookWin'));
  await p1.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-edit.png` }); console.log('  layout', (await p1.evaluate(CHECK)).join(' | ') || 'OK');
  await p1.click('#lookDone'); await p1.waitForSelector('#pLook[data-mode="ready"]');
  // 2. categories: Sam stays Country Queen (her kid version in Kids games), the background changes
  const samImg = () => tv.evaluate(() => [...document.querySelectorAll('#lobbyPlayers li')].find(li => li.textContent.includes('Sam'))?.querySelector('img')?.getAttribute('src'));
  const bg = () => tv.evaluate(() => (document.querySelector('#atmo .art-l.on')?.style.backgroundImage || '').split('/').pop().replace(/["')]/g, ''));
  const seen = new Set(), bgs = [];
  for (const [mode, cat] of [['adults', 'club'], ['adults', 'eighties'], ['adults', 'rock'], ['adults', 'screen'], ['adults', 'country'], ['adults', 'hiphop'], ['adults', 'punk'], ['adults', 'onehit'], ['adults', 'xmas'], ['kids', 'main'], ['kids', 'kidspop'], ['kids', 'cartoons'], ['adults', 'toons'], ['adults', 'main']]) {
    const side = await tv.isVisible('#setBtn'); if (side) await tv.click('#setBtn');
    await tv.selectOption('#mode', mode); await tv.selectOption('#cat', cat); if (side) await tv.click('#setDone');
    await tv.waitForTimeout(1200); seen.add(await samImg()); bgs.push(await bg());
    seen.add(await p1.evaluate(() => document.querySelector('#lookPreview img')?.getAttribute('src')));
  }
  console.log('category switching: portraits seen:', [...seen].join(', '), '| backgrounds:', bgs.join(' '));
  // the same character throughout: the grown-up portrait, and in a Kids game the kid version
  const pics = [...seen].map(u => String(u).replace(/^.*art\//, 'art/')).sort().join();
  if (pics !== 'art/c/country-queen.webp,art/ck/country-queen.webp') errs.push('switching categories should keep Sam as Country Queen (kid version in Kids games), saw: ' + pics);
  if (new Set(bgs).size !== bgs.length) errs.push('every category should have its own background, saw: ' + bgs.join(' '));
  // 3. old-game players
  const p2 = await phone('Pat', { 'btl-avatar': 'popstar', 'btl-name': 'Pat' }); s = await panel(p2); console.log('had popstar (live game):', s.mode, s.title, '| highlighted:', s.picked, '| opened on page', s.page, '| back:', s.back);
  const p3 = await phone('Neo', { 'btl-avatar': 'neonkid' }); s = await panel(p3); console.log('had Neon Jacket Kid:', s.mode, '| highlighted:', s.picked);
  const p4 = await phone('Rae', { 'btl-avatar': 'diva', 'btl-char': true, 'btl-win': 'vogue' }); s = await panel(p4); console.log('returning Diva:', s.mode, '|', s.title, '|', await p4.textContent('#lookWin'));
  const p5 = await phone('Bo', { 'btl-badge': 2 }); s = await panel(p5); console.log('had a badge (badges are gone, so pick a character):', s.mode, '| badge button:', s.badge ? 'SHOWN' : 'gone');
  if (s.mode !== 'chars' || s.badge) errs.push('a player who had a badge should be asked to pick a character, with no badge button');
  // 4. rejoin: reload Sam's tab
  await p1.reload(); await p1.waitForSelector('#pgame.active', { timeout: 15000 }).catch(() => {}); await p1.waitForTimeout(1500);
  console.log('Sam reloads: rejoined', await p1.isVisible('#pgame.active'), '| still', await samImg());
  // 5. the TV's own player
  await tv.fill('#tvName', 'Host'); await tv.press('#tvName', 'Enter'); await tv.waitForSelector('#tvLook:not([hidden])'); await tv.waitForTimeout(600);
  console.log('TV player:', await tv.evaluate(() => document.getElementById('tvLook').dataset.mode + ' | ' + document.getElementById('tvLookTitle').innerText.replace(/\n/g, ' / ')));
  await tv.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-tvpick.png` }); console.log('  layout', (await tv.evaluate(CHECK)).filter(x => !/cp-card|cp-name/.test(x)).join(' | ') || 'OK');
  await tv.click('#tvLookChars [data-go="1"]'); await tv.waitForTimeout(500); await tv.click('#tvLookChars [data-av="disco-king"]'); await tv.waitForSelector('#tvLook[data-mode="songs"]');
  await tv.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-tvsongs.png` });
  await tv.click('#tvLookWins [data-win] >> nth=0'); await tv.waitForSelector('#tvLook[data-mode="edit"]'); await tv.click('#tvLookDone');
  await tv.waitForTimeout(400); await tv.screenshot({ path: out + `vis/rc-${process.env.TAG || 'x'}-lobby.png` });
  console.log('lineup:', await tv.evaluate(() => [...document.querySelectorAll('#lobbyPlayers li')].map(li => li.innerText.split('\n')[0] + '=' + (li.querySelector('.picking') ? '?' : (li.querySelector('img')?.getAttribute('src') || 'badge/photo').split('/').pop())).join(' ')));
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close(); srv.close();
})().catch(e => { console.log('FAILED', e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
