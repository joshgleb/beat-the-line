// Finds one checked YouTube video per song and saves them in videos.js, so games don't need to search.
// Usage: YT_KEY=... node tools/build-videos.js   (the key is never written to any file)
// Safe to re-run: songs already in videos.js are skipped; stops cleanly when the day's search limit is used up.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const KEY = process.env.YT_KEY; if (!KEY) { console.error('Set YT_KEY'); process.exit(1); }
global.window = global; global.document = { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } };
global.localStorage = { getItem() { return null; }, setItem() {} }; global.location = { search: '' };
const realFetch = fetch; // the key only works from the game's own site
global.fetch = (u, o = {}) => realFetch(u, { ...o, headers: { Referer: 'https://joshgleb.github.io/beat-the-line/' } });
eval(fs.readFileSync(path.join(root, 'common.js'), 'utf8').replace(/^const BTL = /m, 'global.BTL = ').split('\n// Home screen routing')[0]);
for (const f of ['songs.js', 'songs-kids.js', 'songs-xmas.js', 'songs-club.js', 'songs-eighties.js', 'songs-rock.js', 'songs-screen.js']) eval(fs.readFileSync(path.join(root, f), 'utf8'));
const out = path.join(root, 'videos.js');
const VIDEOS = fs.existsSync(out) ? (eval(fs.readFileSync(out, 'utf8')), window.VIDEOS) : {};
const MISS = window.VIDEO_MISSES || {};
const save = () => fs.writeFileSync(out, '// One checked YouTube video per song (right recording and length), found ahead of time by tools/build-videos.js.\n// Games use these instead of searching YouTube. Format: "title|artist": "videoId".\nwindow.VIDEOS = ' + JSON.stringify(VIDEOS, null, 0).replace(/","/g, '",\n"') + ';\nwindow.VIDEO_MISSES = ' + JSON.stringify(MISS) + ';\n');
const songs = [window.SONGS, window.KIDS_SONGS, window.XMAS_SONGS, window.CLUB_SONGS, window.EIGHTIES_SONGS, window.ROCK_SONGS, window.SCREEN_SONGS].flat();
const max = +(process.env.MAX || 1000);
(async () => {
  const seen = new Set(); let searches = 0, found = 0;
  for (const s of songs) {
    const k = s.title + '|' + s.artist; if (seen.has(k) || VIDEOS[k] || MISS[k]) continue; seen.add(k);
    if (searches >= max) break;
    // try each question about this song until one has a lyrics match (gives the recording's length)
    let ly = null; for (const q of songs.filter(x => x.title === s.title && x.artist === s.artist)) { try { ly = await BTL.fetchLyrics(q); } catch {} if (ly) break; await BTL.sleep(400); }
    if (!ly) { MISS[k] = 'no lyrics'; save(); console.log('no lyrics  ', k); continue; }
    try {
      searches++;
      const v = await BTL.findVideo(s, ly.duration, KEY);
      if (v) { VIDEOS[k] = v.id; found++; console.log('found      ', k, v.id, v.dur + 's', v.title.slice(0, 50)); }
      else { MISS[k] = 'no matching video'; console.log('no match   ', k); }
      save();
    } catch (e) {
      if (e.yt === 'quotaExceeded') { console.log('Search limit reached for today.'); break; }
      console.log('error      ', k, e.message);
    }
    await BTL.sleep(500);
  }
  const left = [...new Set(songs.map(s => s.title + '|' + s.artist))].filter(k => !VIDEOS[k] && !MISS[k]).length;
  console.log(`\nsearches ${searches}, found ${found}; saved ${Object.keys(VIDEOS).length}, misses ${Object.keys(MISS).length}, still to do ${left}`);
})();
