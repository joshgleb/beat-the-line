// Artwork: the eight characters (painted portraits that change outfit with the music category)
// and the stage backgrounds (one per category, plus the lightning round, the final round and the winner).
// The list of characters and pictures comes from art/roster.js (made by tools/make-art.py from character-roster.json).
window.ART = (() => {
  const A = window.BTL_ART;
  const root = () => window.BTL_ROOT || ""; // the Apple Music beta lives one folder down
  const CATS = Object.fromEntries(A.categories.map(c => [c.id, c]));
  const cat = t => (CATS[t] ? t : "main"); // "pop" and anything unknown use the 90s pop pictures
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- characters ----------
  const list = A.characters;
  const byId = Object.fromEntries(list.map(c => [c.id, c]));
  const OLD = { neonkid: "dj" }; // a character from before, saved on someone's phone: the nearest one now
  const isValid = id => (byId[id] ? id : byId[OLD[id]] ? OLD[id] : null);
  const valid = id => isValid(id) || list[0].id;
  const random = () => list[Math.random() * list.length | 0].id;
  const label = id => byId[valid(id)].label;
  const portrait = (id, t) => { const c = byId[valid(id)]; return root() + (c.portraits[cat(t)] || c.portraits.main); };
  const fallback = id => root() + byId[valid(id)].portraits.main;
  // The portrait as an <img>: the category's outfit, or the 90s one if that doesn't load.
  const img = (id, t, cls = "") => `<img class="lk-pic art ${cls}" src="${esc(portrait(id, t))}" data-fb="${esc(fallback(id))}" alt="" decoding="async" draggable="false">`;
  document.addEventListener("error", e => {
    const el = e.target;
    if (el.tagName !== "IMG" || !el.dataset.fb) return;
    if (!el.src.endsWith(el.dataset.fb)) el.src = el.dataset.fb; // the 90s portrait instead
    else { el.removeAttribute("data-fb"); el.classList.add("missing"); } // that too: just the frame's colour
  }, true);
  // Grid of the eight characters, dressed for the category; calls onPick(id)
  function picker(el, selected, onPick, t) {
    el.innerHTML = list.map(c => `<button type="button" class="av-pick art-pick" data-av="${c.id}" aria-pressed="${c.id === selected}"><span class="art-frame">${img(c.id, t)}</span><span class="art-name">${esc(c.label)}</span></button>`).join("");
    el.onclick = e => {
      const b = e.target.closest("[data-av]"); if (!b) return;
      el.querySelectorAll("[data-av]").forEach(x => x.setAttribute("aria-pressed", x === b));
      onPick(b.dataset.av);
    };
  }
  // A quick happy bounce (a tap on your picture, a cheer on the TV)
  function play(el, cls = "bump", ms = 750) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove(cls), ms);
  }
  // Load a category's portraits for these characters ahead of time (so a new category doesn't show empty frames)
  const warm = (ids, t) => Promise.all([...new Set(ids)].map(id => load(portrait(id, t)).catch(() => {})));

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

  return { list, valid, isValid, random, label, portrait, img, picker, play, warm, cat };
})();
