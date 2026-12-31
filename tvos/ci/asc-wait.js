#!/usr/bin/env node
// After a TestFlight upload: waits while App Store Connect checks and processes the build, then says what TestFlight
// does with it. Fails, with Apple's reasons, if the upload was refused or the build isn't going to testers.
//   ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=<the .p8 file> node tvos/ci/asc-wait.js <build number>
// Read-only: it changes nothing in App Store Connect. Node 18+, no packages.
const crypto = require("crypto"), fs = require("fs");
const BUNDLE = "io.github.joshgleb.beattheline";
const N = String(process.argv[2] || "");
const { ASC_KEY_ID: KID, ASC_ISSUER_ID: ISS, ASC_KEY_PATH: KEYFILE } = process.env;
if (!N || !KID || !ISS || !KEYFILE) { console.log("usage: ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=… node asc-wait.js <build number>"); process.exit(2); }
const key = fs.readFileSync(KEYFILE, "utf8");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: KID, typ: "JWT" }) + "." + b64({ iss: ISS, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" });
  return head + "." + crypto.sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
}
async function get(path) {
  for (let t = 0; ; t++) {
    const r = await fetch("https://api.appstoreconnect.apple.com" + path, { headers: { Authorization: "Bearer " + token() } }).catch(e => ({ ok: false, status: 0, e }));
    if (r.ok) return r.json();
    if (t >= 4) throw new Error(`App Store Connect answered ${r.status} for ${path}`);
    await sleep(5000 * (t + 1));
  }
}
const say = s => console.log(new Date().toISOString().slice(11, 19), s);

(async () => {
  const app = (await get(`/v1/apps?filter[bundleId]=${BUNDLE}`)).data?.[0];
  if (!app) throw new Error(`no app with bundle ID ${BUNDLE} in App Store Connect`);
  const end = Date.now() + 45 * 60000;

  // 1. Apple's checks on the upload (a refused build only shows here, with the reasons)
  // One upload can leave a second, empty entry (AWAITING_UPLOAD) beside the real one: it is ignored.
  let last = "";
  const warned = new Set();
  for (;;) {
    const ups = ((await get(`/v1/apps/${app.id}/buildUploads?limit=50`)).data || [])
      .filter(u => u.attributes.cfBundleVersion === N && u.attributes.platform === "TV_OS").map(u => u.attributes.state || {});
    for (const w of ups.flatMap(s => s.warnings || [])) if (!warned.has(w.code)) { warned.add(w.code); say(`Apple's warning ${w.code}: ${w.description}`); }
    const done = ups.find(s => s.state === "COMPLETE");
    if (done) { say(`upload of build ${N}: checked and accepted`); break; }
    const busy = ups.some(s => !["FAILED", "AWAITING_UPLOAD"].includes(s.state));
    if (ups.some(s => s.state === "FAILED") && !busy) {
      say(`Apple refused build ${N}:`);
      for (const e of ups.flatMap(s => s.errors || [])) console.log(`  ${e.code}: ${e.description}`);
      process.exit(1);
    }
    const now = ups.map(s => s.state).join(", ") || "not listed yet";
    if (now !== last) { say(`upload of build ${N}: ${now}`); last = now; }
    if (Date.now() > end) throw new Error(`build ${N} still not checked after 45 minutes (App Store Connect → TestFlight → Build Uploads)`);
    await sleep(30000);
  }

  // 2. Processing, then what TestFlight does with it
  last = "";
  for (;;) {
    const r = await get(`/v1/builds?filter[app]=${app.id}&filter[version]=${N}&filter[preReleaseVersion.platform]=TV_OS&include=buildBetaDetail&limit=1`);
    const b = r.data?.[0], d = (r.included || []).find(x => x.type === "buildBetaDetails")?.attributes || {};
    const p = b?.attributes?.processingState, s = d.internalBuildState;
    const now = `${p || "not listed yet"} / ${s || "-"}`;
    if (now !== last) { say(`build ${N}: processing ${p || "not listed yet"}, TestFlight ${s || "-"}`); last = now; }
    if (p === "FAILED" || p === "INVALID") { say(`Apple couldn't process build ${N} (${p})`); process.exit(1); }
    if (p === "VALID" && s === "IN_BETA_TESTING") { say(`build ${N} is in TestFlight for the testers (the Home group)`); return; }
    if (p === "VALID" && s === "MISSING_EXPORT_COMPLIANCE") {
      say(`build ${N} waits for the encryption questions (TestFlight → Manage); project.yml's ITSAppUsesNonExemptEncryption should answer them`);
      process.exit(1);
    }
    if (Date.now() > end) throw new Error(`build ${N} not in testing after 45 minutes (now: ${now})`);
    await sleep(30000);
  }
})().catch(e => { console.log("ERROR:", e.message); process.exit(1); });
