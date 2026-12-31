#!/usr/bin/env node
// Expected answers for the Apple TV app's core check (tvos/Tests/CoreCheck), worked out by the web game's own code:
// answer judging (common.js judge/norm), where the line is sung (parseLrc/locateAll/contextHits, on made-up lyrics),
// and PeerJS's BinaryPack bytes (vendor/peerjs.min.js). The Swift port must agree with every one.
//   node tools/test/tvos-fixtures.js <out.json>
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..", "..");
const out = process.argv[2];
if (!out) throw new Error("usage: tvos-fixtures.js <out.json>");

const noop = () => {};
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : stub), apply: () => stub, construct: () => stub });
const ctx = vm.createContext({ addEventListener: noop, location: { search: "" }, document: stub, navigator: {}, localStorage: { getItem: () => null, setItem: noop }, console, setTimeout, clearTimeout,
  URLSearchParams, TextEncoder, TextDecoder, Blob, ArrayBuffer, Uint8Array, DataView, Promise, Math, Date, JSON });
const window = ctx; ctx.window = ctx; // the scripts' "window" is their global, as in a browser
for (const f of ["songs.js", "songs-choices.js", "songs-kids.js", "songs-xmas.js", "songs-club.js", "songs-eighties.js", "songs-rock.js", "songs-screen.js", "songs-levels.js", "songs-apple.js", "songs-rewrite.js", "common.js"])
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
const BTL = vm.runInContext("window.BTL", ctx);
const songs = ["SONGS", "KIDS_SONGS", "XMAS_SONGS", "CLUB_SONGS", "EIGHTIES_SONGS", "ROCK_SONGS", "SCREEN_SONGS"].flatMap(k => window[k] || []);

// a little seeded randomness, so the cases are the same each run
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const typo = s => { if (s.length < 3) return s; const i = 1 + rnd(s.length - 2); const k = rnd(3); return k === 0 ? s.slice(0, i) + s.slice(i + 1) : k === 1 ? s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2) : s.slice(0, i) + "e" + s.slice(i); };

const norms = ["Nothing's gonna change my love", "  Rock & Roll  ", "1 2 3 10 100 2024", "Beyoncé — Crazy in Love!", "sing singing sang", "it's", "’Cause I’m",
  "Don't stop believin'", "99 Red Balloons", "ABC", "a-ha", "", "   ", "M.M.M.Bop", "Ça plane pour moi", "Hey-ey-ey", "10cc", "  7  ", "I'm Walking on Sunshine"];
const judge = [];
for (const s of songs) {
  const guesses = new Set([s.a, s.a.toUpperCase(), typo(s.a), typo(typo(s.a)), s.a + " yeah", "and " + s.a, s.a.split(" ")[0], ...(s.alt || []), ...(s.c || []),
    songs[rnd(songs.length)].a, s.a.replace(/ing\b/g, "in'"), s.a.replace(/\s+/g, ""), (s.c || [])[0] ? typo(s.c[0]) : "", "the", "1999", "twenty five", "25"]);
  for (const g of guesses) judge.push({ id: s.id, g, ok: BTL.judge(g, s) });
}

// made-up lyrics: the answer sung a few times, around lines that use (or don't use) the question's words
const filler = ["la la la", "oh oh oh", "here we go again", "under the city lights", "turn it up", "one more time tonight", "we were young and free"];
const lyrics = [];
for (const s of songs.filter((_, i) => i % 3 === 0)) {
  const qw = BTL.norm(s.lq || s.q).trim().split(" ").filter(w => w.length > 3).slice(0, 3).join(" ");
  const lines = []; let t = 5 + rnd(10);
  for (let k = 0; k < 14; k++) {
    const r = rnd(6);
    const text = r === 0 ? `${qw} ${s.a}` : r === 1 ? `${s.a} ${filler[rnd(filler.length)]}` : r === 2 ? `${filler[rnd(filler.length)]} ${qw}` : r === 3 && s.a.includes(" ") ? `${filler[rnd(filler.length)]} ${s.a.split(" ")[0]}` : filler[rnd(filler.length)];
    const m = Math.floor(t / 60), sec = (t % 60).toFixed(2).padStart(5, "0");
    lines.push(`[${String(m).padStart(2, "0")}:${sec}]${text}`);
    if (rnd(5) === 0) lines.push(`[${String(m).padStart(2, "0")}:${sec}]${filler[0]}`); // two lines on one stamp
    t += 2 + rnd(6) + rnd(100) / 100;
  }
  if (rnd(4) === 0) lines.push("[ar:Someone]", "", "[00:01.00]");
  const lrc = lines.join(rnd(2) ? "\n" : "\r\n");
  const parsed = BTL.parseLrc(lrc);
  lyrics.push({ id: s.id, lrc, parsed, hits: BTL.locateAll(parsed, s) });
}

// BinaryPack: the phones' encoder, from the PeerJS file the phones load
const pctx = vm.createContext({ window: {}, self: {}, navigator: { userAgent: "node", mediaDevices: {} }, document: stub, location: { protocol: "https:" }, console: { log: noop, warn: noop, error: noop },
  setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder, TextDecoder, Blob, ArrayBuffer, Uint8Array, DataView, Promise, Math, Date, JSON, Object, Array, Error, Symbol, Map, Set, WeakMap, Number, String, Boolean, RegExp, parseInt, parseFloat, isNaN });
pctx.globalThis = pctx; pctx.window = pctx;
vm.runInContext(fs.readFileSync(path.join(root, "vendor/peerjs.min.js"), "utf8"), pctx, { filename: "peerjs.min.js" });
const util = vm.runInContext("(window.peerjs && window.peerjs.util) || (window.util)", pctx);
if (!util?.pack) throw new Error("couldn't find PeerJS's BinaryPack");
const photo = "data:image/jpeg;base64," + "A".repeat(40000);
const values = [
  { t: "hello", name: "Josh", cid: "k3j4h5g6f7", avatar: "dj", prop: 0, badge: null, win: "c-onemore", ready: true },
  { t: "hello", name: "Zoë 🎤", cid: "abc", avatar: "", prop: -1, badge: 3, win: null, photo, ready: false },
  { t: "answer", text: "killing me" }, { t: "bet", amount: 250 }, { t: "pick", text: "TLC" }, { t: "emote" }, { t: "look", photo: null, prop: 2, badge: null, win: "iceice" },
  { n: [0, 1, 127, 128, 255, 256, 65535, 65536, 4294967295, -1, -32, -33, -128, -129, -32768, -32769, -2147483648, 1.5, -0.25, 3.14159], s: ["", "x".repeat(15), "y".repeat(16), "z".repeat(70000)], b: [true, false, null] },
];
const packs = [];
for (const v of values) {
  const bytes = Buffer.from(new Uint8Array(util.pack(v)));
  packs.push({ value: v, hex: bytes.toString("hex") });
}

fs.writeFileSync(out, JSON.stringify({ norms: norms.map(s => ({ s, n: BTL.norm(s) })), judge, lyrics, packs }));
console.log(`${judge.length} judged guesses, ${lyrics.length} lyric sheets, ${packs.length} packed messages`);
