const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const here = process.env.BTL_TEST_DIR || __dirname, root = process.env.ROOT || path.resolve(here, '../..'), out = process.cwd() + '/'; // run.sh runs these from a scratch folder, so screenshots never land in the repo
const types = { webp: 'image/webp', jpg: 'image/jpeg', js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(d); } }); }).listen(+process.env.PORT||8766);
const fakeYT = fs.readFileSync(here + '/' + 'fakeyt2.js', 'utf8');
const SONGS = (() => { const w = {}; new Function('window', fs.readFileSync(root + '/songs.js', 'utf8') + fs.readFileSync(root + '/songs-kids.js', 'utf8') + ['xmas','club','eighties','rock','screen'].map(f => fs.readFileSync(root + '/songs-' + f + '.js', 'utf8')).join('') + (fs.existsSync(root + '/songs-apple.js') ? fs.readFileSync(root + '/songs-apple.js', 'utf8') : ''))(w); return [...w.SONGS, ...w.KIDS_SONGS, ...w.XMAS_SONGS, ...w.CLUB_SONGS, ...w.EIGHTIES_SONGS, ...w.ROCK_SONGS, ...w.SCREEN_SONGS]; })();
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
  await pg.route('https://js-cdn.music.apple.com/**', r => r.fulfill({ body: fs.readFileSync(here + '/' + (process.env.FAKEMK || 'fakemk.js'), 'utf8'), contentType: 'text/javascript' }));
  await pg.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#e0457b"/><circle cx="150" cy="150" r="60" fill="#1b0b3a"/></svg>', contentType: 'image/svg+xml' }));
  await pg.route('https://api.music.apple.com/**', r => {
    global.__amSearches = (global.__amSearches || 0) + 1;
    const term = new URL(r.request().url()).searchParams.get('term'); (global.__terms = global.__terms || []).push(term);
    const song = SONGS.find(s => term.startsWith(s.title.replace(/\(.*?\)/g, '').trim())) || SONGS[0];
    r.fulfill({ json: { results: { songs: { data: [{ id: 'am' + (++global.__vid || (global.__vid = 1)), attributes: { name: song.title, artistName: song.artist.replace(/^\*/, ''), albumName: 'Greatest Hits', durationInMillis: 150500, artwork: { url: 'https://is1-ssl.mzstatic.com/art/{w}x{h}.jpg' } } }] } } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await pg.route('https://www.googleapis.com/**', r => {
    const u = r.request().url();
    if (u.includes('/search')) return r.fulfill({ json: { items: [{ id: { videoId: 'v' + (++global.__vid || (global.__vid = 1)) } }] }, headers: { 'access-control-allow-origin': '*' } });
    r.fulfill({ json: { items: [{ id: new URL(u).searchParams.get('id'), status: { embeddable: true }, contentDetails: { duration: 'PT2M30S' }, snippet: { title: SONGS.map(s => s.title).join(' '), channelTitle: 'Artist - Topic' } }] }, headers: { 'access-control-allow-origin': '*' } });
  });
}
