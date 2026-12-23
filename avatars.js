// Full-body 90s characters, drawn as SVG with movable parts (head, arms, legs).
// Every character shares one skeleton so the same animations work on all of them:
//   head pivots at the neck (60,66), arms at the shoulders (46,80)/(74,80),
//   legs at the hips (54,120)/(66,120), the whole figure at the feet (60,190).
window.AV = (() => {
  const INK = "#1b0b3a";
  const face = (mouth = "smile") => `<circle cx="52" cy="46" r="2.7" fill="${INK}"/><circle cx="68" cy="46" r="2.7" fill="${INK}"/>` + ({
    smile: `<path d="M53 54 Q60 61 67 54" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
    grin: `<path d="M52 53 Q60 65 68 53Z" fill="${INK}"/><path d="M54.5 54 Q60 57 65.5 54" stroke="#fff" stroke-width="2" fill="none"/>`,
    smirk: `<path d="M54 56 Q62 59 67 53" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
    ooh: `<ellipse cx="60" cy="56" rx="3.5" ry="4.5" fill="${INK}"/>`,
  }[mouth]);
  const cheeks = `<circle cx="47" cy="53" r="3.5" fill="#ff7dbd" opacity=".45"/><circle cx="73" cy="53" r="3.5" fill="#ff7dbd" opacity=".45"/>`;
  const headShape = skin => `<rect x="55" y="60" width="10" height="14" fill="${skin}"/><circle cx="60" cy="44" r="22" fill="${skin}"/>`;
  const arm = (side, sleeve, skin, opts = {}) => {
    const [sx, hx] = side === "L" ? [46, 36] : [74, 84], w = opts.w || 10;
    const cuff = opts.cuff ? `<path d="M${hx + (side === "L" ? 1.2 : -1.2)} 112 L${hx} 116" stroke="${opts.cuff}" stroke-width="${w + 1}" stroke-linecap="round"/>` : "";
    return `<g class="arm${side}"><path d="M${sx} 82 L${hx} 116" stroke="${sleeve}" stroke-width="${w}" stroke-linecap="round"/>${cuff}<circle cx="${hx}" cy="119" r="5" fill="${skin}"/></g>`;
  };
  const leg = (side, pants, shoe, opts = {}) => {
    const x = side === "L" ? 54 : 66, fx = side === "L" ? 50 : 70;
    return `<g class="leg${side}"><path d="M${x} 118 L${x + (side === "L" ? -1 : 1)} 178" stroke="${pants}" stroke-width="${opts.w || 11}" stroke-linecap="${opts.cap || "butt"}"/>${opts.extra || ""}<ellipse cx="${fx}" cy="${184 - (opts.sole || 0) / 2}" rx="10" ry="5.5" fill="${shoe}"/>${opts.sole ? `<rect x="${fx - 10}" y="${186 - opts.sole / 2}" width="20" height="${opts.sole}" rx="3" fill="#fff"/>` : ""}</g>`;
  };

  const list = [
    { id: "popstar", name: "Schoolgirl Pop Star", bg: "#ff3d9a", move: "flip",
      draw() {
        const skin = "#f5c9a0", hair = "#6b3e1f";
        return `
        ${leg("L", skin, "#1b1b1b", { w: 8, extra: `<path d="M53 158 L52 180" stroke="#fff" stroke-width="9"/>` })}
        ${leg("R", skin, "#1b1b1b", { w: 8, extra: `<path d="M67 158 L68 180" stroke="#fff" stroke-width="9"/>` })}
        <g class="body">
          <path d="M44 74 Q60 70 76 74 L78 114 L42 114Z" fill="#fff"/>
          <path d="M44 74 L54 74 L52 114 L42 114Z M76 74 L66 74 L68 114 L78 114Z" fill="#8f96ad"/>
          <path d="M58 76 L62 76 L63 96 L60 100 L57 96Z" fill="#1b0b3a"/>
          <path d="M42 112 L78 112 L84 134 L36 134Z" fill="#3c3f58"/>
          <path d="M44 112 L40 134 M54 112 L52 134 M66 112 L68 134 M76 112 L80 134 M38 122 L82 122" stroke="#ff3d9a" stroke-width="1.6" opacity=".8"/>
        </g>
        ${arm("L", "#8f96ad", skin)}${arm("R", "#8f96ad", skin)}
        <g class="head">
          <circle cx="60" cy="40" r="24" fill="${hair}"/>
          ${headShape(skin)}
          <path d="M38 40 Q40 18 60 18 Q80 18 82 40 Q72 28 60 30 Q48 28 38 40Z" fill="${hair}"/>
          <path d="M37 38 Q22 50 30 74 Q36 60 41 48Z M83 38 Q98 50 90 74 Q84 60 79 48Z" fill="${hair}"/>
          <circle cx="38" cy="38" r="4.5" fill="#ff7dbd"/><circle cx="82" cy="38" r="4.5" fill="#ff7dbd"/>
          ${face("smile")}${cheeks}
        </g>`;
      } },
    { id: "boyband", name: "Ramen-Curl Boy Bander", bg: "#19e3d1", move: "point",
      draw() {
        const skin = "#ffdbac", denim = "#3b6ea8", dark = "#2c5585";
        return `
        ${leg("L", dark, "#f4f4f4", { w: 12 })}${leg("R", dark, "#f4f4f4", { w: 12 })}
        <g class="body">
          <path d="M42 74 Q60 69 78 74 L80 122 L40 122Z" fill="${denim}"/>
          <path d="M60 74 L60 122" stroke="${dark}" stroke-width="2"/>
          <path d="M50 74 L60 90 L70 74" fill="#fff"/>
          <circle cx="56" cy="100" r="1.6" fill="#ffe14d"/><circle cx="56" cy="110" r="1.6" fill="#ffe14d"/>
          <rect x="45" y="86" width="9" height="7" rx="1" fill="none" stroke="${dark}" stroke-width="1.6"/><rect x="66" y="86" width="9" height="7" rx="1" fill="none" stroke="${dark}" stroke-width="1.6"/>
        </g>
        ${arm("L", denim, skin, { w: 11 })}${arm("R", denim, skin, { w: 11 })}
        <g class="head">
          ${headShape(skin)}
          <g fill="#f7e08a">${[[42, 30], [48, 22], [56, 18], [64, 18], [72, 22], [78, 30], [40, 38], [80, 38], [52, 26], [60, 24], [68, 26]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7"/>`).join("")}</g>
          <g fill="none" stroke="#d9b94f" stroke-width="1.4">${[[48, 22], [64, 18], [78, 30], [56, 26]].map(([x, y]) => `<path d="M${x - 3} ${y} q3 -4 6 0"/>`).join("")}</g>
          ${face("smirk")}
        </g>`;
      } },
    { id: "girlpower", name: "Girl Power", bg: "#ffe14d", move: "kick",
      draw() {
        const skin = "#d9a066", hair = "#3b1f5e";
        return `
        ${leg("L", skin, "#ff3d9a", { w: 8, sole: 14 })}${leg("R", skin, "#ff3d9a", { w: 8, sole: 14 })}
        <g class="body">
          <path d="M46 74 Q60 70 74 74 L82 128 L38 128Z" fill="#c9c9e6"/>
          <path d="M46 74 Q60 70 74 74 L82 128 L38 128Z" fill="url(#sparkle)"/>
          <g fill="#fff">${[[50, 86], [66, 82], [58, 100], [46, 114], [72, 110], [62, 120]].map(([x, y]) => `<path d="M${x} ${y - 3} L${x + 1} ${y - 1} L${x + 3} ${y} L${x + 1} ${y + 1} L${x} ${y + 3} L${x - 1} ${y + 1} L${x - 3} ${y} L${x - 1} ${y - 1}Z"/>`).join("")}</g>
          <path d="M38 128 L82 128" stroke="#ff3d9a" stroke-width="3"/>
        </g>
        ${arm("L", skin, skin, { w: 8 })}${arm("R", skin, skin, { w: 8 })}
        <g class="head">
          <path d="M70 18 Q98 14 92 52 Q86 34 74 30Z" fill="${hair}"/>
          <circle cx="72" cy="21" r="5" fill="#ff3d9a"/>
          ${headShape(skin)}
          <path d="M38 44 Q38 20 60 20 Q82 20 82 44 Q72 30 60 32 Q48 30 38 44Z" fill="${hair}"/>
          ${face("grin")}${cheeks}
        </g>`;
      } },
    { id: "neonkid", name: "Neon Jacket Kid", bg: "#b18cff", move: "shimmy",
      draw() {
        const skin = "#8d5524";
        return `
        ${leg("L", "#1b1b1b", "#e63946", { w: 13, extra: `<rect x="44" y="170" width="18" height="12" rx="3" fill="#e63946"/><path d="M46 174 H60" stroke="#fff" stroke-width="2"/>` })}
        ${leg("R", "#1b1b1b", "#e63946", { w: 13, extra: `<rect x="58" y="170" width="18" height="12" rx="3" fill="#e63946"/><path d="M60 174 H74" stroke="#fff" stroke-width="2"/>` })}
        <g class="body">
          <path d="M40 74 Q60 68 80 74 L82 124 L38 124Z" fill="#19e3d1"/>
          <path d="M40 74 L60 74 L60 100 L39 100Z" fill="#ff3d9a"/>
          <path d="M60 100 L82 100 L82 124 L60 124Z" fill="#ffe14d"/>
          <path d="M60 74 L60 124" stroke="#1b0b3a" stroke-width="2" stroke-dasharray="3 3"/>
          <path d="M52 74 L60 82 L68 74" fill="#fff"/>
        </g>
        ${arm("L", "#ffe14d", skin, { w: 12, cuff: "#ff3d9a" })}${arm("R", "#ff3d9a", skin, { w: 12, cuff: "#19e3d1" })}
        <g class="head">
          ${headShape(skin)}
          <path d="M38 38 Q38 16 60 16 Q82 16 82 38Z" fill="#5b2a86"/>
          <path d="M80 34 Q98 32 96 40 L80 40Z" fill="#3f1c63"/>
          <rect x="37" y="34" width="46" height="6" rx="3" fill="#3f1c63"/>
          ${face("grin")}
        </g>`;
      } },
    { id: "grunge", name: "Grunge Rocker", bg: "#5b2a86", move: "bang",
      draw() {
        const skin = "#f5c9a0", hair = "#9a6a3b";
        return `
        ${leg("L", "#4a6fa5", "#2a2a2a", { w: 12, extra: `<path d="M50 146 h7" stroke="#e8eef8" stroke-width="4"/>` })}
        ${leg("R", "#4a6fa5", "#2a2a2a", { w: 12, extra: `<path d="M63 156 h7" stroke="#e8eef8" stroke-width="4"/>` })}
        <g class="body">
          <path d="M42 74 Q60 69 78 74 L80 122 L40 122Z" fill="#c0392b"/>
          <path d="M40 86 H80 M40 100 H80 M40 114 H80 M50 74 V122 M70 74 V122" stroke="#1b0b3a" stroke-width="2.4" opacity=".45"/>
          <path d="M52 74 L60 86 L68 74" fill="#333"/>
        </g>
        <g class="prop">
          <path d="M34 132 L84 84" stroke="#5a3a1a" stroke-width="5"/>
          <ellipse cx="44" cy="120" rx="15" ry="11" transform="rotate(-42 44 120)" fill="#d97706"/>
          <circle cx="46" cy="118" r="3.5" fill="#3b1f0e"/>
          <rect x="82" y="78" width="9" height="7" rx="2" transform="rotate(-42 86 82)" fill="#3b1f0e"/>
        </g>
        ${arm("L", "#c0392b", skin)}${arm("R", "#c0392b", skin)}
        <g class="head">
          <path d="M36 40 Q34 16 60 16 Q86 16 84 40 L86 76 L76 72 L74 44 L46 44 L44 72 L34 76Z" fill="${hair}"/>
          ${headShape(skin)}
          <path d="M38 42 Q40 20 60 20 Q80 20 82 42 Q70 28 60 34 Q50 28 38 42Z" fill="${hair}"/>
          <path d="M40 42 L38 66 M80 42 L82 66" stroke="${hair}" stroke-width="5"/>
          ${face("smirk").replace(/r="2.7"/g, 'r="2.4"')}
        </g>`;
      } },
    { id: "hammer", name: "Hammer Pants Dancer", bg: "#ff8a3d", move: "shuffle",
      draw() {
        const skin = "#6b4226", pants = "#e0b03a", fold = "#b8891f";
        return `
        <g class="legL"><path d="M58 116 Q16 142 42 178 L56 178 Q58 150 60 130Z" fill="${pants}"/><path d="M40 138 Q36 156 46 172" stroke="${fold}" stroke-width="2" fill="none"/><rect x="43" y="174" width="14" height="5" rx="2" fill="${fold}"/><ellipse cx="49" cy="184" rx="10" ry="5" fill="#111"/></g>
        <g class="legR"><path d="M62 116 Q104 142 78 178 L64 178 Q62 150 60 130Z" fill="${pants}"/><path d="M80 138 Q84 156 74 172" stroke="${fold}" stroke-width="2" fill="none"/><rect x="63" y="174" width="14" height="5" rx="2" fill="${fold}"/><ellipse cx="71" cy="184" rx="10" ry="5" fill="#111"/></g>
        <g class="body">
          <path d="M44 74 Q60 70 76 74 L77 120 L43 120Z" fill="#fff"/>
          <path d="M44 74 L54 74 L54 120 L43 120Z M76 74 L66 74 L66 120 L77 120Z" fill="#5b2a86"/>
          <rect x="42" y="114" width="36" height="7" rx="3" fill="${fold}"/>
        </g>
        ${arm("L", "#fff", skin, { w: 9 })}${arm("R", "#fff", skin, { w: 9 })}
        <g class="head">
          ${headShape(skin)}
          <rect x="40" y="16" width="40" height="16" rx="4" fill="#1b1b1b"/>
          <rect x="46" y="41" width="12" height="8" rx="3" fill="#111"/><rect x="62" y="41" width="12" height="8" rx="3" fill="#111"/><path d="M58 44 H62" stroke="#111" stroke-width="2"/>
          <path d="M53 55 Q60 61 67 55" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        </g>`;
      } },
  ];
  const byId = Object.fromEntries(list.map(a => [a.id, a]));
  const valid = id => byId[id] ? id : null;
  const pick = id => byId[id] || list[0];
  const defs = `<defs><linearGradient id="sparkle" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7dbd" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#19e3d1" stop-opacity=".55"/></linearGradient></defs>`;
  const cache = {};
  const art = a => cache[a.id] ??= a.draw();

  // Full body (dancing). cls can add: "move" (signature move), "win", "out".
  // A prop (drawn for the 100x120 selfie, face at 50,55) placed on the character's head; it moves with the head.
  const onHead = prop => prop ? `<g class="head"><g transform="translate(60 44) scale(.92) translate(-50 -55)">${prop}</g></g>` : "";
  const full = (id, cls = "", prop = "") => {
    const a = pick(id);
    return `<svg class="avf c-${a.id} ${cls}" viewBox="0 0 120 200" role="img" aria-label="${a.name}">${defs}<ellipse class="shadow" cx="60" cy="192" rx="30" ry="5" fill="#000" opacity=".25"/><g class="fig">${art(a)}${onHead(prop)}</g></svg>`;
  };
  // Head and shoulders in a 5:6 box (same shape as a selfie), for picture frames.
  // Styled like an album cover: a vinyl record behind the head, studio light from above (the backdrop colour is in stage.css, from --av).
  const record = `<circle cx="60" cy="45" r="39" fill="#100c1a"/>${[34, 29, 24].map(r => `<circle cx="60" cy="45" r="${r}" fill="none" stroke="#ffffff14" stroke-width="1"/>`).join("")}<path d="M29 30 A34 34 0 0 1 50 13" stroke="#ffffff38" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M91 60 A34 34 0 0 1 80 73" stroke="#ffffff22" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const bust = (id, prop = "") => {
    const a = pick(id);
    return `<svg class="avf lk-pic cover c-${a.id}" viewBox="10 -8 100 120" role="img" aria-label="${a.name}" style="--av:${a.bg}">${defs}<rect x="10" y="-8" width="100" height="120" fill="${a.bg}" class="cover-bg"/>${record}<g class="fig">${art(a)}${onHead(prop)}</g></svg>`;
  };
  // Head-and-shoulders portrait in a coloured circle, for small spots (lists, scores).
  const svg = (id, cls = "av") => {
    const a = pick(id);
    return `<svg class="${cls}" viewBox="16 2 88 88" role="img" aria-label="${a.name}">${defs}<clipPath id="bust"><circle cx="60" cy="46" r="44"/></clipPath><g clip-path="url(#bust)"><rect x="0" y="0" width="120" height="120" fill="${a.bg}"/>${art(a)}</g></svg>`;
  };
  // Grid of full-body choices; calls onPick(id)
  function picker(el, selected, onPick) {
    const draw = sel => {
      el.innerHTML = list.map(a => `<button type="button" class="av-pick" data-av="${a.id}" aria-pressed="${a.id === sel}" style="--bg:${a.bg}">${full(a.id, a.id === sel ? "move" : "")}<span>${a.name}</span></button>`).join("");
    };
    draw(selected);
    el.onclick = e => { const b = e.target.closest("[data-av]"); if (!b) return; draw(b.dataset.av); onPick(b.dataset.av); };
  }
  // Play a one-off animation on a rendered figure
  function play(svgEl, cls = "move", ms = 1500) {
    if (!svgEl) return;
    svgEl.classList.remove(cls); void svgEl.getBoundingClientRect(); svgEl.classList.add(cls);
    clearTimeout(svgEl._t); svgEl._t = setTimeout(() => svgEl.classList.remove(cls), ms);
  }
  const random = () => list[Math.random() * list.length | 0].id;
  return { list, svg, full, bust, picker, play, valid: id => valid(id) || list[0].id, isValid: valid, random };
})();
