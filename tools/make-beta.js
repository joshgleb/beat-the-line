// Builds the Apple Music beta page (beta/index.html) from the main page, so the two never drift apart.
// Run from the repo: node tools/make-beta.js   (after any change to index.html)
const fs = require("fs");
let h = fs.readFileSync("index.html", "utf8");
// every local file now lives one folder up (the beta keeps its own manifest)
h = h.replace(/(src|href)="(?!https?:|#|data:|manifest\.webmanifest)([^"]+)"/g, '$1="../$2"');
h = h.replace(/\s*<script src="\.\.\/videos\.js"><\/script>/, ""); // YouTube's saved list isn't used here
h = h.replace('<script src="../songs-levels.js"></script>', '<script src="../songs-levels.js"></script>\n<script src="../songs-apple.js"></script>');
h = h.replace('<script src="../common.js"></script>',
  '<script src="config.js"></script>\n<script src="https://js-cdn.music.apple.com/musickit/v3/musickit.js" async></script>\n<script src="../apple.js"></script>\n<script src="../common.js"></script>');
// the newer categories are in the Apple copy only (the YouTube copy has no saved videos for them)
h = h.replace('<option value="xmas">Christmas</option>', '<option value="hiphop" class="grown">90s & 2000s hip-hop & R&B</option><option value="punk" class="grown">Pop-punk & 2000s alt rock</option>' +
  '<option value="onehit" class="grown">One-hit wonders</option><option value="toons" class="grown">Cartoon classics</option>' +
  '<option value="kidspop" class="kidsonly">Clean pop hits</option><option value="cartoons" class="kidsonly">Cartoon theme songs</option><option value="xmas">Christmas</option>');
h = h.replace('<script src="../songs-country.js"></script>', '<script src="../songs-country.js"></script>\n<script src="../songs-hiphop.js"></script>\n<script src="../songs-punk.js"></script>\n' +
  '<script src="../songs-onehit.js"></script>\n<script src="../songs-kidspop.js"></script>\n<script src="../songs-cartoons.js"></script>\n<script src="../songs-toons.js"></script>');
// the opening and the round card are in the Apple copy only
h = h.replace('<link rel="stylesheet" href="../stage.css">', '<link rel="stylesheet" href="../stage.css">\n<link rel="stylesheet" href="../intro.css">');
h = h.replace('<script src="../phone.js"></script>', '<script src="../phone.js"></script>\n<script src="../intro.js"></script>');
h = h.replace("<title>Beat the Line</title>", "<title>Beat the Line Beta</title>")
  .replace('content="Beat the Line">', 'content="BTL Beta">')
  .replace("Party music game · beta", "Apple Music beta")
  .replace("Tap the video to start the music", "Tap here to start the music");
if (!h.includes("songs-apple.js") || !h.includes("songs-kidspop.js") || !h.includes('value="kidspop"') || !h.includes("songs-toons.js") || !h.includes('value="cartoons"') || !h.includes("config.js") || !h.includes("../intro.js") || !h.includes("../intro.css") || h.includes('src="videos.js"')) throw new Error("beta page didn't build as expected");
fs.writeFileSync("beta/index.html", h);
const m = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));
Object.assign(m, { name: "Beat the Line Beta", short_name: "BTL Beta", icons: m.icons.map(i => ({ ...i, src: "../" + i.src })) });
fs.writeFileSync("beta/manifest.webmanifest", JSON.stringify(m, null, 2) + "\n");
console.log("beta/index.html and beta/manifest.webmanifest written");
