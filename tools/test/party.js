// The whole party, start to finish, the way it happens at the TV (Apple Music copy), on a stand-in for Apple's player that
// acts like an iPhone: slow to load a song, and a song only starts within a second of a real tap (fakemk-ios.js).
//   opening with its music (never touching Apple's player) → the host joins on the TV and three guests join on phones,
//   each step by step (character, victory song, I'm ready) → a whole game: every round's song must really start, from the
//   right place; the reveal names the answer and marks right and wrong on the TV and the phones; the lightning round →
//   the end: the winner's own victory song plays (not the last round's song) → Play again: the first song starts →
//   Back to lobby: everyone is still there. No page errors anywhere.
// KIDS=1 for a Kids game (with CAT=kidspop for its clean pop hits, CAT=cartoons for cartoon theme songs); CAT=main|club|eighties|rock|screen|country|hiphop|punk|onehit|toons|xmas for a grown-ups category; TYPE=1 for typed answers;
// ROUNDS=5|10; UP=1 for an upright TV phone; NOINTRO=1 to start without the opening.
process.env.FAKEMK = process.env.FAKEMK || 'fakemk-ios.js';
const KIDS = !!process.env.KIDS, CAT = process.env.CAT || 'main', TYPE = !!process.env.TYPE && !KIDS, ROUNDS = process.env.ROUNDS || '5';
const TAG = process.env.TAG || (KIDS ? 'kids' + (process.env.CAT ? '-' + CAT : '') : CAT + (TYPE ? '-typed' : ''));
let bad = 0; const errs = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; return c; };
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ deviceScaleFactor: 1 });
  await ctx.addInitScript(m => { window.__mk = m; }, { slowQueue: 2500, block: 1, playDelay: 900 });
  const page = async (w, h) => { const p = await ctx.newPage(); await p.setViewportSize({ width: w, height: h }); await mocks(p); p.on('pageerror', e => errs.push(e.message)); return p; };
  const tv = await (process.env.UP ? page(430, 932) : page(852, 393));
  // the TV's picture memory through the whole party, at iPhone resolution (see memcheck.js): a bitmap per element mid-animation
  await tv.addInitScript(() => {
    window.__memPeak = { mb: 0 };
    setInterval(() => {
      const vw = innerWidth, vh = innerHeight, seen = new Set(), top = []; let px = 0;
      for (const a of document.getAnimations()) {
        const e = a.effect?.target; if (!e || seen.has(e) || !e.isConnected) continue; seen.add(e);
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const v = Math.min(r.width, vw * 1.5) * Math.min(r.height, vh * 1.5); px += v; top.push([v, (e.id ? '#' + e.id : '') + (e.classList[0] ? '.' + e.classList[0] : e.tagName)]);
      }
      const mb = px * 9 * 4 / 1048576;
      if (mb > window.__memPeak.mb) window.__memPeak = { mb: Math.round(mb), n: seen.size, screen: document.body.dataset.screen || 'home', intro: !!document.getElementById('intro'),
        top: top.sort((x, y) => y[0] - x[0]).slice(0, 5).map(t => t[1] + ' ' + Math.round(t[0] * 36 / 1048576)).join(', ') };
    }, 300);
  });
  const shot = (p, n) => p.screenshot({ path: `${out}vis/party-${TAG}-${n}.png` });
  const port = process.env.PORT || 8766, root = `http://localhost:${port}/beta/`;
  const mk = () => tv.evaluate(() => { const m = MusicKit.getInstance(); return { song: window.__loaded?.videoId || null, start: window.__loaded?.startTime, playing: m.isPlaying, at: m.currentPlaybackTime, queues: (window.__queues || []).length, plays: window.__plays || 0, tap: document.body.classList.contains('need-tap') }; });

  // ---------- 1. the opening ----------
  await tv.goto(root + '?local=1' + (process.env.NOINTRO ? '' : '&intro=1'));
  if (!process.env.NOINTRO) {
    const ready = await tv.waitForFunction(() => document.querySelector('.i-note')?.textContent.includes('Sound on'), null, { timeout: 12000 }).then(() => true, () => false);
    ok(ready, 'opening: "Tap to start", music ready');
    await tv.click('.i-wait'); await tv.waitForTimeout(3000);
    const mid = await tv.evaluate(() => window.BTL_INTRO_STATE());
    await tv.waitForSelector('#intro', { state: 'detached', timeout: 20000 }); await tv.waitForTimeout(3300);
    const s = await tv.evaluate(() => window.BTL_INTRO_STATE()), m = await mk();
    ok(mid.playing && s.playing && Math.abs(s.gain - .5) < .06, `opening: music during it, and after it at half volume (gain ${s.gain})`);
    ok(!m.queues && !m.plays, "opening: Apple's player untouched (the game's songs need it fresh)");
  }

  // ---------- 2. the lobby: the host joins on the TV, three guests on phones, step by step ----------
  await tv.click(KIDS ? '#goKids' : '#goAdults');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  if (await tv.isVisible('#setDone')) await tv.click('#setDone');
  // the lineup as the TV draws it: "○ Picking…" and "● Ready" come from the stylesheet, so read what it puts after each card
  const lineup = () => tv.evaluate(() => [...document.querySelectorAll('#lobbyPlayers li')].map(li => {
    const nm = (li.querySelector('.nm,b,strong')?.textContent || li.textContent).replace(/[?×]/g, '').replace(/\s+/g, ' ').trim();
    const tag = [...li.querySelectorAll('*')].map(e => getComputedStyle(e, '::after').content).find(c => /Picking|Ready/.test(c || '')) || '';
    return nm + ':' + tag.replace(/["○●]/g, '').trim();
  }).join(' | '));
  const title = (p, id) => p.evaluate(id => (document.getElementById(id)?.innerText || '').replace(/\s+/g, ' ').trim(), id);
  if (await tv.isVisible('#tvName')) {
    await tv.fill('#tvName', 'Josh'); await tv.click('#tvPlayForm button[type=submit], #tvPlayForm .btn'); await tv.waitForTimeout(400);
    let t = await title(tv, 'tvLookTitle'), l = await lineup();
    ok(/step 1 of 2/i.test(t) && /character/i.test(t) && /Josh.*Picking/.test(l), `host: step 1, character ("${t}"), lineup "${l}"`);
    await tv.locator('#tvLookChars .cp-card').nth(3).click(); await tv.waitForTimeout(300); t = await title(tv, 'tvLookTitle');
    ok(/step 2 of 2/i.test(t), `host: step 2, victory song ("${t}")`);
    await tv.locator('#tvLookWins [data-win]').nth(0).click(); await tv.waitForTimeout(300); t = await title(tv, 'tvLookTitle');
    ok(/your look/i.test(t) && /I'm ready/i.test(await tv.textContent('#tvLookDone')), `host: "Your look" with I'm ready`);
    await tv.click('#tvLookDone'); await tv.waitForTimeout(400); l = await lineup();
    ok(/Josh.*Ready/.test(l) && !/Josh[^|]*Picking/.test(l), `host ready: lineup "${l}"`);
  }
  const names = ['Sam', 'Ana', 'Max'], phones = [], wins = {};
  for (const [k, name] of names.entries()) {
    const ph = await page(390, 844);
    // each guest has their own phone: in this one browser they'd share saved data, so start each tab as a brand-new phone
    await ph.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); ['btl-name', 'btl-cid', 'btl-lastcode', 'btl-avatar', 'btl-char', 'btl-photo', 'btl-badge', 'btl-win', 'btl-role'].forEach(k => localStorage.removeItem(k)); } });
    await ph.goto(`${root}?join=${code}&local=1`);
    await ph.fill('#joinName', name); await ph.click('#joinForm .btn.big'); await ph.waitForSelector('#pLook:not([hidden])');
    if (!(await ph.isVisible('#pPick .cp'))) await ph.click('#lookChar');
    let t = await title(ph, 'lookTitle'), st = await title(ph, 'pStatus'), l = await lineup();
    ok(/step 1 of 2/i.test(t) && !/you're in/i.test(st) && new RegExp(name + '[^|]*Picking').test(l), `${name}: step 1 character ("${t}"), not "in" yet ("${st}"), TV: ${l}`);
    await ph.click(`#pPick .cp-card >> nth=${k + 1}`); await ph.waitForTimeout(600); t = await title(ph, 'lookTitle');
    ok(/step 2 of 2/i.test(t), `${name}: step 2 victory song ("${t}")`);
    wins[name] = (await ph.textContent(`#pWins [data-win] >> nth=${k + 1} >> b`)).trim();
    await ph.click(`#pWins [data-win] >> nth=${k + 1}`); await ph.waitForTimeout(250);
    ok(/your look/i.test(await title(ph, 'lookTitle')), `${name}: "Your look" (picked "${wins[name]}")`);
    await ph.click('#lookDone'); await ph.waitForTimeout(500); st = await title(ph, 'pStatus'); l = await lineup();
    ok(/you're in/i.test(st) && new RegExp(name + '[^|]*Ready').test(l), `${name}: I'm ready → "${st}", TV: ${l}`);
    phones.push(ph);
  }
  await shot(tv, '1-lobby');

  // ---------- 3. settings, then the game ----------
  const sideways = await tv.isVisible('#setBtn'); if (sideways) await tv.click('#setBtn');
  await tv.selectOption('#roundCount', ROUNDS); await tv.selectOption('#lead', '30');
  if (!KIDS) { await tv.selectOption('#cat', CAT); await tv.selectOption('#answerMode', TYPE ? 'type' : 'mc'); }
  else if (process.env.CAT) await tv.selectOption('#cat', CAT);
  if (sideways) await tv.click('#setDone');
  const s0 = await tv.evaluate(() => window.BTL_INTRO_STATE?.() || {});
  await tv.click('#startGame'); await tv.waitForSelector('#round.active', { timeout: 90000 });
  const s1 = await tv.evaluate(() => window.BTL_INTRO_STATE?.() || {});
  if (!process.env.NOINTRO) ok(s0.playing && !s1.playing, "the opening's music played in the lobby and stopped when the game began");
  const total = await tv.evaluate(() => +document.getElementById('roundNo').textContent.match(/of (\d+)/)?.[1] || 0);
  console.log(`     game: ${KIDS ? 'Kids' + (process.env.CAT ? ' ' + CAT : '') : CAT}${TYPE ? ', typed answers' : ''}, ${total} rounds`);

  const answer = (ph, text, right) => answer1(ph, text, right).catch(e => ok(false, `${names[phones.indexOf(ph)]} couldn't answer: ${e.message.split('\n')[0]} `));
  const answer1 = async (ph, text, right) => {
    if (TYPE) { await ph.waitForSelector('#pAnswer:not([hidden])', { timeout: 15000 }); await ph.fill('#pAnswerText', right ? text : 'banana'); return ph.press('#pAnswerText', 'Enter'); }
    await ph.waitForSelector('#pChoices:not([hidden])', { timeout: 15000 });
    // by the exact choice ("here" is inside "there")
    const q = `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    const pick = right ? ph.locator(`#pChoices .ch[data-choice=${q}]`).first() : ph.locator(`#pChoices .ch:not([data-choice=${q}])`).first();
    return pick.click();
  };
  async function bonus() {
    await tv.waitForTimeout(400);
    for (const ph of phones) { await ph.waitForSelector('#pBets:not([hidden])', { timeout: 15000 }); await ph.click('#pBets .btn:last-child'); }
    if (await tv.isVisible('#tvBet')) await tv.click('#tvBet [data-bet]:nth-of-type(2)');
    await tv.waitForSelector('#bonus[data-phase="trivia"]', { timeout: 25000 }); await tv.waitForTimeout(900); // the phones ignore answer taps for 0.7 s after they appear
    const q = (await tv.textContent('#bonusQ')).trim(), right = await tv.evaluate(q => Object.values(TRIVIA).flat().find(t => t.q === q)?.a, q);
    const rq = `"${right.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    for (const [i, ph] of phones.entries()) { await ph.waitForSelector('#pChoices:not([hidden])'); await (i === 0 ? ph.locator(`#pChoices .ch[data-choice=${rq}]`).first() : ph.locator(`#pChoices .ch:not([data-choice=${rq}])`).first()).click(); }
    if (await tv.locator('#bonusChoices .ch:not([disabled])').count()) await tv.locator(`#bonusChoices .ch[data-choice=${rq}]`).first().click();
    await tv.waitForSelector('#bonus[data-phase="bonus"]', { timeout: 20000 }); await tv.waitForTimeout(700);
    const sam = await title(phones[0], 'pStatus');
    ok(!!right && /right|won|\+/i.test(sam), `lightning round: "${q.slice(0, 50)}…" Sam right ("${sam.slice(0, 40)}")`);
    await tv.click('#bonusNext');
  }
  // one round: the host taps Play; the song must really start (a tap prompt counts, the stand-in turns down a song outside a tap)
  async function playRound(label) {
    await tv.waitForSelector('#ready:not([hidden])', { timeout: 20000 });
    const song = await tv.evaluate(() => TV.song), vid = await tv.evaluate(() => TV.round?.videoId);
    // TV & movies and the cartoon songs: the round card names the show or film (the cover too, where its album shows it)
    if (['screen', 'cartoons', 'toons'].includes(CAT)) {
      const card = el => tv.evaluate(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(), img = e.querySelector('img');
        return { shown: !e.hidden && r.width > 0, text: e.textContent, img: !!img, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight }; }, el);
      const want = await tv.evaluate(t => window.FILM_FROM[t.toLowerCase().replace(/[^a-z0-9]/g, '')] || null, song.title);
      const c = await card('readyFilm'), kindRe = CAT === 'screen' ? /From the (movie|TV show)/ : /From the (cartoon|TV show)/;
      const fine = !want ? CAT === 'screen' && !c.shown : c.shown && kindRe.test(c.text) && c.text.includes(want.from) && c.img === !!want.art && c.right <= c.w && c.bottom <= c.h;
      if (n === 1 || !fine) ok(fine, `${label}: the round card shows the show: "${c.text}"${want?.art ? ' with its cover' : ''}${c.img ? '' : ' (words only)'}`);
    }
    await tv.evaluate(() => window.__setRate(1));
    await tv.click('#playBtn', { timeout: 20000 });
    let m = null, asked = false;
    for (let i = 0; i < 80; i++) { m = await mk(); if (m.tap && !asked) { asked = true; await tv.waitForTimeout(300); await tv.click('#tapStart'); } if (m.playing && m.song === vid) break; await tv.waitForTimeout(250); }
    const fromStart = m.playing && m.start != null && Math.abs(m.at - m.start) < 4;
    ok(m.playing && m.song === vid && fromStart, `${label}: "${song.title}" plays (${m.song === vid ? 'the right song' : 'WRONG SONG ' + m.song}, at ${m.at?.toFixed(1)} s from ${m.start}${asked ? ', after a tap prompt' : ''})`);
    // the phones name what's playing, as the TV does (and not before the song starts)
    const now = await phones[0].waitForFunction(t => { const e = document.getElementById('pNow'); return !e.hidden && document.getElementById('pNowTitle').textContent === t && e.textContent; }, song.title, { timeout: 4000 }).then(h => h.jsonValue()).catch(() => '');
    if (n === 1) ok(!!now, `${label}: the phones show what's playing ("${now}")`); else if (!now) ok(false, `${label}: the phones should show "${song.title}" while it plays`);
    if (['screen', 'cartoons', 'toons'].includes(CAT)) {
      const live = await tv.evaluate(() => { const e = document.getElementById('liveFilm'); return !e.hidden && e.getBoundingClientRect().width > 0 ? e.textContent : ''; });
      if (n === 1 || !live) ok(!!live, `${label}: the show's card stays above the question while the song plays ("${live}")`);
    }
    return { song, vid };
  }
  let last = null, lastTitle = null, n = 0;
  while (n < 30) {
    await tv.waitForTimeout(200);
    if (await tv.isVisible('#end.active')) break;
    if (await tv.isVisible('#bonus:not([hidden])')) { await bonus(); continue; }
    if (await tv.isVisible('#chat:not([hidden])')) { await tv.click('#chatNext'); continue; }
    if (!(await tv.isVisible('#ready:not([hidden])'))) { if (await tv.isVisible('#nextBtn')) await tv.click('#nextBtn').catch(() => {}); continue; }
    n++;
    const { song, vid } = await playRound(`round ${n}`); last = vid; lastTitle = song.title;
    await answer(phones[0], song.a, true); await answer(phones[1], (KIDS || !TYPE ? song.a : song.a), n % 2 === 0); await answer(phones[2], song.a, false);
    const scoreBefore = await phones[0].evaluate(() => document.getElementById('pScore').textContent.trim());
    await tv.evaluate(() => window.__setRate(30));
    await tv.waitForSelector('#reveal:not([hidden])', { timeout: 60000 }); await tv.evaluate(() => window.__setRate(1));
    // the TV's build-up ("Time's up!", the answer, the rows one by one), then the phones hear how they did (they wait for the TV)
    await tv.waitForSelector('#reveal[data-step="3"]', { timeout: 15000 }).catch(() => {});
    await Promise.all(phones.map(p => p.waitForFunction(() => !/Time's up/.test(document.getElementById('pStatus').textContent), null, { timeout: 3000 }).catch(() => {})));
    const r = await tv.evaluate(() => ({ big: document.getElementById('answerBig').textContent, rows: [...document.querySelectorAll('#results li')].map(li => li.querySelector('.nm span').textContent.trim().split(' ')[0] + ':' + li.className.split(' ')[0]) }));
    const ph = await Promise.all(phones.map(p => title(p, 'pStatus')));
    const row = nm => r.rows.find(x => x.startsWith(nm + ':'))?.split(':')[1];
    ok(norm(r.big).includes(norm(song.a)) && row('Sam') === 'ok' && row('Max') === 'no' && row('Ana') === (n % 2 === 0 ? 'ok' : 'no') && /^Right!/.test(ph[0]) && /^(Wrong|Not this time)/.test(ph[2]),
      `round ${n} reveal: answer "${r.big.trim()}", TV ${r.rows.join(' ')}, phones "${ph[0].slice(0, 12)}" / "${ph[2].slice(0, 14)}"`);
    // after the final round the phones keep the winner secret: no place, and the score at the top waits for the podium
    if (n === total) {
      const sc = await phones[0].evaluate(() => document.getElementById('pScore').textContent.trim());
      ok(!/You're \d/.test(ph.join(' ')) && /Eyes on the TV/.test(ph[0]) && sc === scoreBefore, `final round: phones show no place or new total ("${ph[0].replace(/\s+/g, ' ').slice(-40)}", score ${sc}, was ${scoreBefore})`);
    }
    if (n === 1) await shot(tv, '2-reveal');
  }
  ok(n === total, `played all ${total} rounds (${n})`);

  // ---------- 4. the end: the winner's victory song ----------
  await tv.waitForSelector('#end.active', { timeout: 30000 });
  let m = null;
  const same = wins.Sam === lastTitle; // the winner's victory song can be the last round's song too
  for (let i = 0; i < 60; i++) { m = await mk(); if (m.tap) await tv.click('#tapStart'); if (m.playing && (m.song !== last || same) && await tv.evaluate(() => /victory/i.test(document.getElementById('npLabel').textContent))) break; await tv.waitForTimeout(250); }
  const np = await tv.evaluate(() => ({ label: document.getElementById('npLabel').textContent, title: document.getElementById('npTitle').textContent }));
  ok(m.playing && (m.song !== last || same) && np.title === wins.Sam, `victory song: "${np.label}: ${np.title}" (Sam won and picked "${wins.Sam}"), the last round's song stopped`);
  await tv.waitForTimeout(5000); await shot(tv, '3-podium');

  // ---------- 5. Play again, then back to the lobby ----------
  await tv.click('#againBtn'); await tv.waitForSelector('#round.active', { timeout: 90000 });
  await playRound('play again, round 1');
  await tv.click('#quitBtn'); await tv.waitForSelector('#end.active', { timeout: 15000 });
  await tv.click('#lobbyBtn'); await tv.waitForSelector('#lobby.active', { timeout: 10000 }); await tv.waitForTimeout(500);
  const l = await lineup(), mm = await mk();
  ok(['Josh', ...names].every(x => l.includes(x)) && !mm.playing, `back to the lobby: everyone still there, music stopped ("${l}")`);
  const mp = await tv.evaluate(() => window.__memPeak);
  ok(mp.mb <= (+process.env.MEMLIMIT || 300), `the TV's picture memory stayed low: peak ${mp.mb} MB on ${mp.intro ? 'the opening' : mp.screen} (${mp.n} animating; biggest: ${mp.top})`);
  ok(!errs.length, `no page errors${errs.length ? ': ' + [...new Set(errs)].join(' | ') : ''}`);
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (stopped) ' + e.message.split('\n')[0]); console.log(errs.length ? 'page errors: ' + errs.join(' | ') : ''); process.exit(1); });
