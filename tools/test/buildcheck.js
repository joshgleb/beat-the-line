// The reveal build-up and the podium build, filmed frame by frame, with the phones checked at each step.
(async () => {
  const port = process.env.PORT, base = `http://localhost:${port}`, TAG = process.env.TAG || 'b', shots = [];
  const b = await chromium.launch(); const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const tv = await ctx.newPage(); await tv.setViewportSize(TVSIZE); await mocks(tv);
  await tv.goto(`${base}/?local=1`); await NOTCH(tv);
  await tv.click(process.env.KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent)); const code = await tv.textContent('#code');
  await tv.fill('#ytKey', 'k'); await tv.click('#saveKey'); if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  const names = process.env.MANY ? ['Josh', 'Sam', 'Tiffany', 'Corey', 'Dana', 'Marcus', 'Jen'] : ['Josh', 'Sam', 'Tiffany', 'Corey'];
  const phones = [];
  for (const [i, name] of names.entries()) {
    const ph = await ctx.newPage(); await ph.setViewportSize({ width: 390, height: 844 }); await mocks(ph);
    await ph.addInitScript(() => ['btl-name', 'btl-cid', 'btl-lastcode', 'btl-avatar', 'btl-char', 'btl-photo', 'btl-badge', 'btl-win'].forEach(k => localStorage.removeItem(k)));
    await ph.goto(`${base}/?join=${code}&local=1`); await ph.fill('#joinName', name); await ph.click('#joinForm .btn.big');
    await ph.waitForSelector('#pLook[data-mode="chars"]'); await ph.waitForTimeout(250);
    await ph.click(`#pPick .cp-card >> nth=${(i * 3 + 1) % 12}`); await ph.click('#pWins [data-win] >> nth=0'); await ph.click('#lookDone'); await ph.waitForSelector('#pgame.active');
    phones.push(ph);
  }
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  await tv.selectOption('#roundCount', '5'); if (!process.env.KIDS) await tv.selectOption('#level', '4');
  if (process.env.CAT) await tv.selectOption('#cat', process.env.CAT);
  if (sideways) await tv.click('#setDone');
  const MC = !!process.env.KIDS;
  const answer = async (ph, s, ok) => {
    await ph.waitForSelector(MC ? '#pChoices:not([hidden])' : '#pAnswer:not([hidden])');
    if (MC) await ph.locator('#pChoices .ch', { hasText: ok ? s.a : s.c[0] }).first().click();
    else { await ph.fill('#pAnswerText', ok ? s.a : 'banana'); await ph.click('#pAnswer button[type=submit]'); }
    await ph.waitForTimeout(300);
  };
  const play = async plan => {
    await tv.click('#playBtn'); const s = await tv.evaluate(() => TV.song);
    for (const [i, ok] of plan) await answer(phones[i], s, ok);
    await tv.waitForSelector('#reveal:not([hidden])', { timeout: 30000 }); return performance.now();
  };
  const at = async (t0, ms) => { const w = ms - (performance.now() - t0); if (w > 0) await tv.waitForTimeout(w); };
  const st = () => tv.evaluate(() => {
    const box = document.getElementById('reveal'), rows = [...document.querySelectorAll('#results li')], vis = e => e && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05;
    return { step: box.dataset.step, answer: document.getElementById('answerBig').textContent, who: vis(document.querySelector('.winrow')),
      rowsOnScreen: rows.map(li => ({ li, y: li.getBoundingClientRect().top })).sort((a, b) => a.y - b.y).map(({ li }) => li.querySelector('.nm span').textContent.trim() + ' ' + li.querySelector('.tot').textContent + (vis(li.querySelector('.pts')) ? ' (' + li.querySelector('.pts').textContent + ')' : '')).join(', '),
      ranks: vis(rows[0]?.querySelector('.rk')) };
  });
  const phone = async i => (await phones[i].textContent('#pStatus')).replace(/\s+/g, ' ').trim() + ' [score ' + (await phones[i].textContent('#pScore')) + ']';
  const shot = async name => { const f = `vis/bc-${TAG}-${name}.png`; await tv.screenshot({ path: f }); shots.push(f); };
  await tv.click('#startGame'); await tv.waitForSelector('#round.active');

  // Round 1: Josh right, Sam wrong, Tiffany right (slower), Corey no answer
  let t0 = await play([[0, true], [1, false], [2, true]]); await at(t0, 3600);
  console.log('round 1 after:', JSON.stringify(await st()));
  // Round 2: Sam right first, Corey right, Josh wrong: the order changes
  await tv.click('#nextBtn'); t0 = await play([[1, true], [3, true], [0, false]]);
  await at(t0, 250); console.log('r2 0.25s:', JSON.stringify(await st()), '| Josh phone:', await phone(0), '| Sam phone:', await phone(1)); await shot('r2-a');
  await at(t0, 1050); console.log('r2 1.05s:', JSON.stringify(await st())); await shot('r2-b');
  await at(t0, 1900); console.log('r2 1.9s:', JSON.stringify(await st())); await shot('r2-c');
  await at(t0, 3500); const fin = await st(); console.log('r2 3.5s:', JSON.stringify(fin), '| Josh phone:', await phone(0), '| Sam phone:', await phone(1)); await shot('r2-d');
  const lay = await tv.evaluate(CHECK); console.log('r2 layout:', lay.length ? lay.join(' | ') : 'OK');
  // Round 3: a tap on the screen skips the build-up
  await tv.click('#nextBtn'); t0 = await play([[2, true], [0, true]]);
  await at(t0, 300); await tv.click('#answerBig', { force: true }); const sk = await st();
  await phones[0].waitForTimeout(400); console.log('r3 tap to skip at 0.3s:', sk.step === '3' ? 'skipped OK' : 'NOT skipped ' + sk.step, '| Josh phone:', await phone(0));
  // Next round mid build-up: nothing from the old build-up leaks into the next round
  await tv.click('#nextBtn'); t0 = await play([[1, true]]); await at(t0, 400); await tv.click('#nextBtn'); await tv.waitForTimeout(3000);
  console.log('r4 next round during the build-up:', JSON.stringify(await tv.evaluate(() => ({ ready: !document.getElementById('ready').hidden, round: document.getElementById('roundNo').textContent, confetti: document.querySelectorAll('.confetti').length }))), '| Sam phone:', await phone(1));
  // End: the podium builds
  await tv.click('#quitBtn'); await tv.waitForSelector('#end.active'); t0 = performance.now();
  const es = () => tv.evaluate(() => ({ up: [...document.querySelectorAll('#end .stand')].filter(s => +getComputedStyle(s).opacity > .05).map(s => s.className.match(/p\d/)[0]).join(','), champ: +getComputedStyle(document.querySelector('.champ')).opacity > .05, list: +getComputedStyle(document.querySelector('#finalScores li')).opacity > .05, np: getComputedStyle(document.getElementById('nowPlaying')).visibility + ':' + document.getElementById('nowPlaying').textContent.replace(/\s+/g, ' ').trim().slice(0, 40) }));
  for (const [ms, n] of [[300, 'a'], [1100, 'b'], [2100, 'c'], [3700, 'd'], [5200, 'e']]) {
    await at(t0, ms); console.log(`end ${ms / 1000}s:`, JSON.stringify(await es()), n === 'b' || n === 'e' ? '| Josh phone: ' + await phone(0) : ''); await shot('end-' + n);
  }
  const lay2 = await tv.evaluate(CHECK); console.log('end layout:', lay2.length ? lay2.join(' | ') : 'OK');
  console.log('SHOTS', shots.join(' '));
  await b.close(); srv.close();
})().catch(e => { console.log('FAILED', e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
