// Builds the preview copy (joshgleb.github.io/beat-the-line/next/) from this checkout.
//   node tools/make-next.js <folder>     e.g. the next/ folder of a checkout of main
// The copy has its own name ("BTL Next") and its own offline cache, so it never touches the live game.
// It shares the site's saved settings (YouTube key, names, code), which is handy for testing.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, ".."), out = process.argv[2];
if (!out) throw new Error("usage: node tools/make-next.js <folder>");
const SKIP = new Set([".git", "tools", "README.md", "CLAUDE.md", "next", "node_modules"]);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) if (!SKIP.has(f) && !f.startsWith(".")) fs.cpSync(path.join(src, f), path.join(out, f), { recursive: true });
const edit = (f, fn) => { const p = path.join(out, f), before = fs.readFileSync(p, "utf8"), after = fn(before); if (after === before) throw new Error("nothing changed in " + f); fs.writeFileSync(p, after); };
edit("index.html", h => h.replace("<title>Beat the Line</title>", "<title>Beat the Line · preview</title>")
  .replace('content="Beat the Line">', 'content="BTL Next">').replace("Party music game · beta", "New look · preview"));
edit("beta/index.html", h => h.replace("<title>Beat the Line Beta</title>", "<title>Beat the Line Beta · preview</title>")
  .replace('content="BTL Beta">', 'content="BTL Next Beta">').replace("Apple Music beta", "Apple Music beta · new look"));
edit("manifest.webmanifest", m => m.replace('"name": "Beat the Line"', '"name": "Beat the Line Next"').replace('"short_name": "Beat the Line"', '"short_name": "BTL Next"'));
edit("beta/manifest.webmanifest", m => m.replace(/"short_name": "[^"]*"/, '"short_name": "BTL Next Beta"'));
// its own cache, and it only ever clears its own old caches (never the live game's)
const stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, "");
edit("sw.js", s => s.replace(/const V = "btl-v\d+"/, `const V = "btl-next-${stamp}"`)
  .replace(/ks\.filter\(k => k !== V( && !k\.startsWith\("btl-next"\))?\)/, 'ks.filter(k => k.startsWith("btl-next") && k !== V)')); // the preview only ever clears its own old caches
const sw = fs.readFileSync(path.join(out, "sw.js"), "utf8");
if (!sw.includes('ks.filter(k => k.startsWith("btl-next") && k !== V)')) throw new Error("preview cache rule missing");
for (const f of ["stage.css", "fonts/inter-900-italic.woff2", "beta/config.js"]) if (!fs.existsSync(path.join(out, f))) throw new Error("missing " + f);
console.log("preview written to", out, "· cache", `btl-next-${stamp}`);
