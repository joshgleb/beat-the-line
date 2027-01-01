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
