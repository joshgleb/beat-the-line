#!/usr/bin/env node
// Builds the Apple TV app's data file from the web game's own files, so both ask the same questions:
//   node tools/make-tvos-data.js [out.json]   (default: tvos/Resources/data.json, which is not kept in git)
// It loads the scripts in the order the Apple Music copy (beta/index.html) does, then saves what they made.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const out = process.argv[2] || path.join(root, "tvos", "Resources", "data.json");

const noop = () => {};
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : stub), apply: () => stub, construct: () => stub });
const ctx = vm.createContext({ addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), location: { search: "", origin: "", pathname: "" },
  document: stub, navigator: {}, localStorage: { getItem: () => null, setItem: noop }, console, setTimeout, clearTimeout, URLSearchParams });
const window = ctx; ctx.window = ctx; // the scripts' "window" is their global, as in a browser

const files = ["songs.js", "songs-choices.js", "songs-kids.js", "songs-xmas.js", "songs-club.js", "songs-eighties.js", "songs-rock.js", "songs-screen.js", "songs-country.js",
  "songs-hiphop.js", "songs-punk.js", "songs-onehit.js", "songs-kidspop.js", "songs-cartoons.js", "songs-toons.js",
  "songs-levels.js", "songs-apple.js", "songs-rewrite.js", "songs-from.js", "trivia.js", "art/roster.js"];
for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });

// looks.js keeps the victory songs inside its closure: let it hand them out too
let looks = fs.readFileSync(path.join(root, "looks.js"), "utf8");
const hook = "return { grownUp:";
if (!looks.includes(hook)) throw new Error("looks.js changed: update tools/make-tvos-data.js");
looks = looks.replace(hook, "window.__WIN = { WIN_SETS, GROWN_UP }; " + hook);
vm.runInContext(looks, ctx, { filename: "looks.js" });

const pick = s => { const o = {}; for (const k of ["id", "lv", "title", "artist", "q", "lq", "a", "alt", "c"]) if (s[k] != null) o[k] = s[k]; return o; };
const list = k => (window[k] || []).map(pick);
const A = window.BTL_ART;
const data = {
  songs: { main: list("SONGS"), kids: list("KIDS_SONGS"), xmas: list("XMAS_SONGS"), club: list("CLUB_SONGS"), eighties: list("EIGHTIES_SONGS"), rock: list("ROCK_SONGS"), screen: list("SCREEN_SONGS"), country: list("COUNTRY_SONGS"),
    hiphop: list("HIPHOP_SONGS"), punk: list("PUNK_SONGS"), onehit: list("ONEHIT_SONGS"), kidspop: list("KIDSPOP_SONGS"), cartoons: list("CARTOON_SONGS"), toons: list("TOON_SONGS") },
  trivia: window.TRIVIA,
  characters: A.characters.map(c => ({ id: c.id, label: c.label, portrait: c.portrait, accent: c.accent, kidPortrait: c.kidPortrait })),
  categories: A.categories.map(c => ({ id: c.id, label: c.label, bg: c.bg })),
  moments: Object.fromEntries(Object.entries(A.moments).map(([k, v]) => [k, v.bg])),
  winSets: window.__WIN.WIN_SETS,
  grownUp: window.__WIN.GROWN_UP,
  // guests open the preview's Apple copy: the phone page the app was made with (it holds each answer back until
  // the TV reveals it). The live /beta/ phone page (v35) joins too, but shows answers early, and on a first visit it
  // reloads itself a few seconds in, wiping the name a new guest is typing (fixed in v45).
  joinBase: "https://joshgleb.github.io/beat-the-line/next/beta/",
  films: window.FILM_FROM,
  // the sets' painted lights, brought to life on the TV (the Pop-Punk trial): where each sits on its picture
  lights: JSON.parse(fs.readFileSync(path.join(root, "lights.json"), "utf8")),
};
const n = Object.values(data.songs).reduce((a, l) => a + l.length, 0);
if (n < 400 || data.characters.length !== 12 || data.characters.some(c => !c.kidPortrait || !fs.existsSync(path.join(root, c.kidPortrait))) || !data.songs.country.length || ["hiphop", "punk", "onehit", "kidspop", "cartoons", "toons"].some(k => !data.songs[k].length || !(data.trivia[k] || []).length) || Object.keys(data.films || {}).length < 100) throw new Error(`unexpected data: ${n} songs, ${data.characters.length} characters`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data));
console.log(`${path.relative(root, out)}: ${n} songs, ${Object.values(data.trivia).flat().length} trivia questions, ${data.characters.length} characters`);
