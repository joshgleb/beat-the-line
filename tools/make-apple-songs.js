// Builds songs-apple.js (Apple Music beta only) from tools/apple-songs.txt.
// Each line: tag|title|artist|question|answer|wrong1;wrong2;wrong3   (tag = genre letter + level 1-3)
const fs = require("fs");
const LIST = { m: "SONGS", c: "CLUB_SONGS", e: "EIGHTIES_SONGS", r: "ROCK_SONGS", s: "SCREEN_SONGS", x: "XMAS_SONGS", k: "KIDS_SONGS" };
const skip = new Set(fs.existsSync("tools/apple-songs-skip.txt") ? fs.readFileSync("tools/apple-songs-skip.txt", "utf8").split("\n").map(s => s.trim()).filter(Boolean) : []);
const out = {}, ids = new Set();
for (const line of fs.readFileSync("tools/apple-songs.txt", "utf8").split("\n")) {
  if (!line.trim()) continue;
  const [tag, title, artist, q, a, c] = line.split("|");
  const slug = title.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, "").slice(0, 14);
  let id = "a" + tag[0] + "-" + slug; while (ids.has(id)) id += "2"; ids.add(id);
  if (skip.has(id)) continue;
  const s = { id, title, artist, q, a, c: c.split(";"), lv: +tag[1] };
  // typed answers: accept the spelled-out form of sung contractions ("rockin'" -> "rocking") and plain spacing
  const alt = new Set();
  if (/in'$/.test(a)) alt.add(a.replace(/in'$/, "ing"));
  if (/[-.]/.test(a)) { alt.add(a.replace(/[-.]/g, " ").replace(/\s+/g, " ").trim()); alt.add(a.replace(/[-.]/g, "")); }
  alt.delete(a); if (alt.size) s.alt = [...alt];
  (out[tag[0]] = out[tag[0]] || []).push(s);
}
let js = "// Extra songs for the Apple Music beta (built by tools/make-apple-songs.js from Apple Music's genre playlists).\n// Each carries its own level (lv 1 easy, 2 medium, 3 hard) and wrong choices for multiple choice.\n(() => {\n  const add = (list, songs) => { window[list] = (window[list] || []).concat(songs); };\n";
for (const k in out) js += `  add(${JSON.stringify(LIST[k])}, ${JSON.stringify(out[k], null, 0).replace(/\},\{/g, "},\n    {")});\n`;
js += "})();\n";
fs.writeFileSync("songs-apple.js", js);
console.log(Object.entries(out).map(([k, v]) => k + " " + v.length).join(", "), "| total", Object.values(out).flat().length);
