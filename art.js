// Artwork: the twelve characters (one painted portrait each, the same in every category; a Kids game shows each
// character's kid version, art/ck, with the same ID)
// and the stage backgrounds (one per category, plus the lightning round, the final round and the winner).
// The list of characters and pictures comes from art/roster.js (made by tools/make-art.py from characters.json).
window.ART = (() => {
  const A = window.BTL_ART;
  const root = () => window.BTL_ROOT || ""; // the Apple Music beta lives one folder down
  const CATS = Object.fromEntries(A.categories.map(c => [c.id, c]));
  const cat = t => (CATS[t] ? t : "main"); // "pop" and anything unknown use the 90s pop pictures
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- characters ----------
  const list = A.characters; // in the delivered order: {id, label, portrait, accent}
  const byId = Object.fromEntries(list.map(c => [c.id, c]));
  // Characters saved on phones by earlier versions: the same person in the new roster. Anyone else (the Neon Jacket
  // Kid, say) has no match and simply picks again.
  const OLD = { boyband: "boy-band-singer", hammer: "party-dancer", popstar: "pop-star", girlpower: "girl-power", grunge: "grunge-rocker", punk: "punk-rebel", disco: "disco-king" };
  const isValid = id => (byId[id] ? id : byId[OLD[id]] ? OLD[id] : null);
  const label = id => byId[isValid(id)]?.label || "";
  const accent = id => byId[isValid(id)]?.accent || "#2a2440";
  let kids = false; // a Kids game: everyone shows as their character's kid version
  const setKids = on => { kids = !!on; };
  const pic = c => (kids && c.kidPortrait) || c.portrait;
  const portrait = id => (isValid(id) ? root() + pic(byId[isValid(id)]) : "");
  // The portrait as an <img> (only for a real character: check isValid first)
  const img = (id, cls = "") => `<img class="lk-pic art ${cls}" src="${esc(portrait(id))}" style="--acc:${accent(id)}" alt="" decoding="async" draggable="false">`;
  document.addEventListener("error", e => { if (e.target.classList?.contains("art")) e.target.classList.add("missing"); }, true); // didn't load: the frame's colour shows

  // The character picker: pages of four big cards (two by two on a phone, a row of four held sideways) that you swipe
  // through, with dots and arrows. Calls onPick(id). Drawn again only if it isn't there yet, so a page you swiped to stays.
  const PER_PAGE = 4;
  function picker(el, selected, onPick) {
    if (el.dataset.kids !== String(kids)) { el.innerHTML = ""; el.dataset.kids = String(kids); } // kid or grown-up pictures: drawn afresh
    const fresh = !el.querySelector(".cp");
    if (fresh) {
      const pages = [];
      for (let i = 0; i < list.length; i += PER_PAGE) pages.push(list.slice(i, i + PER_PAGE));
      el.innerHTML = `<div class="cp"><div class="cp-track">${pages.map((pg, n) => `<div class="cp-page" role="group" aria-label="Characters, page ${n + 1} of ${pages.length}">${pg.map(c =>
        `<button type="button" class="cp-card" data-av="${c.id}" aria-pressed="false" style="--acc:${c.accent}"><img class="cp-img" src="${esc(root() + pic(c))}" alt="" decoding="async" draggable="false"><span class="cp-name">${esc(c.label)}</span><span class="cp-tick" aria-hidden="true"></span></button>`).join("")}</div>`).join("")}</div>
        <div class="cp-nav"><button type="button" class="cp-arrow" data-go="-1" aria-label="Previous characters">‹</button><span class="cp-dots">${pages.map((_, n) => `<button type="button" class="cp-dot" data-page="${n}" aria-label="Characters page ${n + 1}"></button>`).join("")}</span><button type="button" class="cp-arrow" data-go="1" aria-label="More characters">›</button></div></div>`;
      const track = el.querySelector(".cp-track"), dots = [...el.querySelectorAll(".cp-dot")];
      let target = null; // the page an arrow or dot is sliding to (a second quick tap goes on from there)
      const page = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      const mark = () => { if (target != null && Math.abs(track.scrollLeft - target * track.clientWidth) < 2) target = null; const n = target ?? page(); dots.forEach((d, i) => d.toggleAttribute("aria-current", i === n)); el.querySelector('[data-go="-1"]').disabled = n === 0; el.querySelector('[data-go="1"]').disabled = n === dots.length - 1; };
      el._go = (n, smooth = true) => { n = Math.max(0, Math.min(dots.length - 1, n)); target = smooth ? n : null; track.scrollTo({ left: n * track.clientWidth, behavior: smooth ? "smooth" : "auto" }); mark(); };
      track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
      el.addEventListener("click", e => {
        const d = e.target.closest("[data-page]"), a = e.target.closest("[data-go]"), c = e.target.closest("[data-av]");
        if (d) el._go(+d.dataset.page); else if (a) el._go((target ?? page()) + +a.dataset.go);
        else if (c) { el.querySelectorAll("[data-av]").forEach(x => x.setAttribute("aria-pressed", x === c)); navigator.vibrate?.(15); el._onPick?.(c.dataset.av); }
      });
      requestAnimationFrame(mark);
    }
    el._onPick = onPick;
    const sel = isValid(selected);
    el.querySelectorAll("[data-av]").forEach(x => x.setAttribute("aria-pressed", x.dataset.av === sel));
    // open on the page with your character (not again on every redraw: the page you swiped to stays)
    if (fresh || el._sel !== sel) { const at = sel ? Math.floor(list.findIndex(c => c.id === sel) / PER_PAGE) : 0; requestAnimationFrame(() => el._go?.(at, false)); }
    el._sel = sel;
  }
  // A quick happy bounce (a tap on your picture, a cheer on the TV)
  function play(el, cls = "bump", ms = 750) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove(cls), ms);
  }

  // ---------- stage backgrounds ----------
  // Two layers inside #atmo, under its colour washes and the moving lights: the new picture fades in over the old one
  // only once it has loaded, so nothing flashes or goes blank. If a picture can't load, the drawn stage shows instead.
  const loaded = new Map();
  function load(u) {
    if (!loaded.has(u)) loaded.set(u, new Promise((ok, no) => {
      const im = new Image(); im.decoding = "async";
      im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => ok(u));
      im.onerror = () => { loaded.delete(u); no(u); };
      im.src = u;
    }));
    return loaded.get(u);
  }
  const upright = matchMedia("(orientation: portrait)");
  const stageKey = () => {
    const b = document.body, c = b.classList;
    if (c.contains("bonusing")) return "lightning";
    if (c.contains("finale")) return "final";
    if (b.dataset.screen === "end" || c.contains("top-player")) return "winner";
    return cat(b.dataset.theme);
  };
  const bgUrl = (k, up = upright.matches) => { const e = A.moments[k] || CATS[k] || CATS.main; return root() + (up ? e.bgUp : e.bg); };
  let layers = null, want = "", momentsReady = false;
  function stage() {
    const atmo = document.getElementById("atmo"); if (!atmo) return;
    if (!layers) { atmo.insertAdjacentHTML("afterbegin", '<i class="art-l"></i><i class="art-l"></i>'); layers = [...atmo.querySelectorAll(".art-l")]; }
    const k = stageKey(), u = bgUrl(k);
    document.body.dataset.stage = k;
    // once a game is under way, get the lightning, final-round and winner pictures ready too
    if (!momentsReady && ["round", "pgame", "loading"].includes(document.body.dataset.screen)) { momentsReady = true; Object.keys(A.moments).forEach(m => load(bgUrl(m)).catch(() => {})); }
    if (u === want) return; want = u;
    load(u).then(() => {
      if (want !== u) return;
      const [a, b] = layers, next = a.classList.contains("on") ? b : a, prev = next === a ? b : a;
      next.style.backgroundImage = `url("${u}")`; next.classList.add("on"); prev.classList.remove("on");
      document.body.classList.add("has-art");
    }, () => {
      if (want !== u) return;
      layers.forEach(l => l.classList.remove("on")); document.body.classList.remove("has-art");
    });
  }
  let queued = false;
  const update = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; stage(); }); } };
  const start = () => {
    new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "data-screen"] });
    upright.addEventListener?.("change", update);
    stage();
  };
  // after every script has run (the Apple Music beta sets its folder, BTL_ROOT, in a later one)
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  return { list, isValid, label, accent, portrait, img, picker, play, cat, setKids, kids: () => kids };
})();
