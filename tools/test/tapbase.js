const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const here = process.env.BTL_TEST_DIR || __dirname, root = process.env.ROOT || path.resolve(here, '../..'), out = process.cwd() + '/'; // run.sh runs these from a scratch folder, so screenshots never land in the repo
const types = { webp: 'image/webp', jpg: 'image/jpeg', js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); r.end(d); } }); }).listen(+process.env.PORT||8766);
const fakeYT = fs.readFileSync(here + '/' + 'fakeyt2.js', 'utf8');
const SONGS = (() => { const w = {}; new Function('window', fs.readFileSync(root + '/songs.js', 'utf8') + fs.readFileSync(root + '/songs-kids.js', 'utf8') + ['xmas','club','eighties','rock','screen','country','hiphop','punk','onehit','kidspop','cartoons','toons'].map(f => fs.readFileSync(root + '/songs-' + f + '.js', 'utf8')).join('') + (fs.existsSync(root + '/songs-apple.js') ? fs.readFileSync(root + '/songs-apple.js', 'utf8') : ''))(w); return [...w.SONGS, ...w.KIDS_SONGS, ...w.XMAS_SONGS, ...w.CLUB_SONGS, ...w.EIGHTIES_SONGS, ...w.ROCK_SONGS, ...w.SCREEN_SONGS, ...(w.COUNTRY_SONGS || []), ...(w.HIPHOP_SONGS || []), ...(w.PUNK_SONGS || []), ...(w.ONEHIT_SONGS || []), ...(w.KIDSPOP_SONGS || []), ...(w.CARTOON_SONGS || []), ...(w.TOON_SONGS || [])]; })();
// A stand-in for Apple's 30-second preview of the opening song (this Chromium can't decode AAC): quiet until the drop at
// 1.733 s, then a loud beat every 0.438 s, like the real one.
const PREVIEW_WAV = (() => { const sr = 22050, n = sr * 30, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr, v = t < 1.733 ? Math.sin(i * 12.9898) * 0.02 : 0.25 * Math.sin(2 * Math.PI * 110 * t) + ((t - 1.733) % 0.438 < 0.05 ? 0.5 * Math.sin(2 * Math.PI * 60 * t) : 0);
    b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2); }
  return b; })();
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
  await pg.route('https://audio-ssl.itunes.apple.com/**', r => r.fulfill({ body: PREVIEW_WAV, contentType: 'audio/x-m4p', headers: { 'access-control-allow-origin': '*' } }));
  await pg.route('https://api.music.apple.com/**', r => {
    if (/\/songs\/[^/?]+$/.test(new URL(r.request().url()).pathname)) // one song by its number: the opening asks for its preview
      return r.fulfill({ json: { data: [{ id: '1631123438', attributes: { name: 'Better Off Alone', artistName: 'Alice Deejay', durationInMillis: 214883, previews: [{ url: 'https://audio-ssl.itunes.apple.com/itunes-assets/test/bol.p.m4a' }] } }] }, headers: { 'access-control-allow-origin': '*' } });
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
