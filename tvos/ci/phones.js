#!/usr/bin/env node
// Real phones for the Apple TV test: headless Chrome opens the web game's phone page, joins the Apple TV app
// (running in the simulator) by its code through PeerJS's server, makes a look, then plays: answers, bets, picks.
//   node tvos/ci/phones.js <code> <phone page url> [number of phones]
// Exits non-zero if a phone can't join or never reaches the end of the game.
const { chromium } = require("playwright");
const [code, base, count = "2"] = process.argv.slice(2);
const N = +count, names = ["Sam", "Max", "Zoe"].slice(0, N);
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? "PASS" : "FAIL"} ${msg}`); if (!c) fails++; };
const text = (p, sel) => p.evaluate(s => (document.querySelector(s)?.innerText || "").replace(/\s+/g, " ").trim(), sel);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const phones = await Promise.all(names.map(async (name, k) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const ph = await ctx.newPage();
    ph.on("pageerror", e => console.log(`${name} page error: ${e.message}`));
    await ph.goto(`${base}?join=${code}`, { waitUntil: "load" });
    // the join form: the code is filled in from the link; it waits until the TV answers
    await ph.fill("#joinName", name);
    await ph.click("#joinForm .btn.big");
    try { await ph.waitForSelector("#pLook:not([hidden])", { timeout: 60000 }); }
    catch { ok(false, `${name} couldn't reach the TV (${await text(ph, "#joinMsg, #pStatus")})`); return null; }
    ok(true, `${name} reached the TV`);
    if (!(await ph.isVisible("#pPick .cp"))) await ph.click("#lookChar");
    await ph.click(`#pPick .cp-card >> nth=${k + 2}`); await sleep(600);
    await ph.click(`#pWins [data-win] >> nth=${k}`); await sleep(300);
    await ph.click("#lookDone"); await sleep(800);
    const st = await text(ph, "#pStatus");
    ok(/you're in/i.test(st), `${name} is in the game ("${st.slice(0, 60)}")`);
    return { name, ph, answered: 0, bets: 0, picks: 0, reveals: 0, ended: false, seen: new Set() };
  }));
  const live = phones.filter(Boolean);
  if (live.length !== N) { await browser.close(); process.exit(1); }

  // play until the end of the game (the TV presses its own buttons in the test)
  const end = Date.now() + 9 * 60000;
  while (Date.now() < end && !live.every(p => p.ended)) {
    for (const p of live) {
      const ph = p.ph;
      try {
        const roundText = await text(ph, "#pRound"), round = (roundText.match(/Round (\d+)/) || [])[1] || roundText.slice(0, 12);
        const status = await text(ph, "#pStatus");
        if (await ph.isVisible("#pAnswer") && !p.seen.has("a" + round)) {
          p.seen.add("a" + round);
          await ph.fill("#pAnswerText", p.answered % 2 ? "la la la" : "I don't know"); await ph.press("#pAnswerText", "Enter");
          p.answered++;
        } else if (await ph.isVisible("#pChoices") && !p.seen.has("c" + (await text(ph, "#pQuestion")))) {
          p.seen.add("c" + (await text(ph, "#pQuestion")));
          await ph.waitForTimeout(900); // read it first: the lightning question's answers ignore taps for 0.7 s after they appear
          await ph.locator("#pChoices .ch").first().click(); p.picks++;
        } else if (await ph.isVisible("#pBets") && !p.seen.has("b" + status.slice(0, 80))) {
          p.seen.add("b" + status.slice(0, 80));
          await ph.locator("#pBets .btn").nth(1).click(); p.bets++;
        }
        if (/Right!|Wrong|No answer|Not this time/.test(status) && /Answer:/.test(status) && !p.seen.has("r" + round)) { p.seen.add("r" + round); p.reveals++; }
        if (roundText === "Final results") p.ended = true;
      } catch (e) { /* a screen changing under us: try again next time */ }
    }
    await sleep(400);
  }
  for (const p of live) {
    await p.ph.screenshot({ path: `${process.env.OUT || "."}/phone-${p.name}.png` }).catch(() => {});
    ok(p.answered >= 3, `${p.name} answered ${p.answered} rounds`);
    ok(p.reveals >= 2, `${p.name} saw ${p.reveals} results`);
    ok(p.bets >= 1 && p.picks >= 1, `${p.name} played the lightning round (bets ${p.bets}, picks ${p.picks})`);
  }
  console.log(`${fails ? "FAILED" : "all phone checks passed"}`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
