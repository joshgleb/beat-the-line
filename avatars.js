// 90s-style player avatars, drawn as small SVGs.
window.AV = (() => {
  const INK = "#1b0b3a";
  const eyes = `<circle cx="40" cy="55" r="3.6" fill="${INK}"/><circle cx="60" cy="55" r="3.6" fill="${INK}"/>`;
  const smile = `<path d="M40 66 Q50 75 60 66" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  const grin = `<path d="M38 64 Q50 80 62 64Z" fill="${INK}"/><path d="M41 65 Q50 69 59 65" stroke="#fff" stroke-width="2.4" fill="none"/>`;
  const smirk = `<path d="M42 68 Q52 72 60 64" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  const cheeks = `<circle cx="33" cy="64" r="4" fill="#ff7dbd" opacity=".45"/><circle cx="67" cy="64" r="4" fill="#ff7dbd" opacity=".45"/>`;
  const head = skin => `<circle cx="50" cy="56" r="28" fill="${skin}"/>`;
  const shirt = c => `<path d="M18 100 Q22 84 50 84 Q78 84 82 100Z" fill="${c}"/>`;

  const list = [
    { id: "frosted", name: "Frosted Tips", bg: "#ff3d9a", art:
      shirt("#19a7e3") + head("#f5c9a0") +
      `<path d="M22 52 Q20 30 50 28 Q80 30 78 52 Q70 38 50 38 Q30 38 22 52Z" fill="#7a4a24"/>
       <path d="M24 40 L28 16 L37 32 L45 10 L52 30 L60 10 L64 32 L73 16 L76 40Z" fill="#7a4a24"/>
       <path d="M26 26 L28 16 L32 27Z M42 20 L45 10 L48 21Z M57 20 L60 10 L62 21Z M70 26 L73 16 L75 28Z" fill="#ffe14d"/>` + eyes + smirk },
    { id: "butterfly", name: "Butterfly Clips", bg: "#19e3d1", art:
      `<path d="M20 64 Q14 24 50 22 Q86 24 80 64 L80 92 L66 92 L66 52 L34 52 L34 92 L20 92Z" fill="#2b1a10"/>` + shirt("#b18cff") + head("#d9a066") +
      `<path d="M23 50 Q28 30 50 30 Q72 30 77 50 Q64 40 50 42 Q36 40 23 50Z" fill="#2b1a10"/>
       <g fill="#ff3d9a"><ellipse cx="28" cy="38" rx="4" ry="5"/><ellipse cx="35" cy="37" rx="4" ry="5"/></g>
       <g fill="#ffe14d"><ellipse cx="46" cy="31" rx="4" ry="5"/><ellipse cx="54" cy="31" rx="4" ry="5"/></g>
       <g fill="#7CFC00"><ellipse cx="65" cy="37" rx="4" ry="5"/><ellipse cx="72" cy="38" rx="4" ry="5"/></g>` + eyes + cheeks + smile },
    { id: "bucket", name: "Bucket Hat", bg: "#ffe14d", art:
      shirt("#ff3d9a") + head("#8d5524") +
      `<path d="M28 40 Q30 14 50 14 Q70 14 72 40Z" fill="#19a7e3"/>
       <ellipse cx="50" cy="40" rx="37" ry="9" fill="#1488bb"/>
       <g fill="#ffe14d"><circle cx="40" cy="26" r="2.5"/><circle cx="52" cy="22" r="2.5"/><circle cx="62" cy="30" r="2.5"/><circle cx="46" cy="34" r="2"/></g>` + eyes + grin },
    { id: "grunge", name: "Grunge Kid", bg: "#5b2a86", art:
      `<path d="M18 100 L28 84 L50 92 L72 84 L82 100Z" fill="#c0392b"/><path d="M30 86 L34 100 M44 90 L44 100 M56 90 L56 100 M70 86 L66 100 M24 94 L76 94" stroke="#1b0b3a" stroke-width="2" opacity=".5"/>` +
      head("#ffdbac") +
      `<path d="M24 50 L21 76 L31 68Z M76 50 L79 76 L69 68Z" fill="#9a6a3b"/>
       <path d="M22 46 Q22 16 50 16 Q78 16 78 46Z" fill="#3a5a40"/><rect x="20" y="40" width="60" height="11" rx="5" fill="#2d4632"/>` +
      eyes + `<path d="M43 68 H57" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>` },
    { id: "bandana", name: "Bandana Shades", bg: "#ff8a3d", art:
      shirt("#1b0b3a") + head("#c68642") +
      `<path d="M21 48 Q22 20 50 20 Q78 20 79 48Z" fill="#d62828"/><path d="M78 40 L92 34 L88 48Z" fill="#d62828"/>
       <g fill="#fff"><circle cx="36" cy="34" r="2"/><circle cx="50" cy="28" r="2"/><circle cx="64" cy="34" r="2"/><circle cx="44" cy="40" r="1.6"/><circle cx="58" cy="40" r="1.6"/></g>
       <rect x="29" y="49" width="18" height="11" rx="4" fill="#111"/><rect x="53" y="49" width="18" height="11" rx="4" fill="#111"/><rect x="46" y="52" width="8" height="3" fill="#111"/>
       <path d="M32 51 L38 51" stroke="#fff" stroke-width="2" opacity=".7"/>` + smirk },
    { id: "sidepony", name: "Side Pony", bg: "#b18cff", art:
      `<path d="M72 40 Q98 52 86 84 Q80 66 70 58Z" fill="#f2c14e"/>` + shirt("#19e3d1") + head("#f5c9a0") +
      `<path d="M21 54 Q20 22 50 22 Q80 22 79 54 Q66 34 50 34 Q34 34 21 54Z" fill="#f2c14e"/>
       <circle cx="76" cy="42" r="7" fill="#7CFC00"/><circle cx="76" cy="42" r="3" fill="#4caf00"/>` + eyes + cheeks + smile },
    { id: "boombox", name: "Boombox", bg: "#19a7e3", art:
      `<path d="M30 34 V22 H70 V34" stroke="#444" stroke-width="5" fill="none" stroke-linejoin="round"/>
       <rect x="10" y="32" width="80" height="48" rx="8" fill="#d6d6e2"/><rect x="10" y="32" width="80" height="10" rx="5" fill="#b9b9c9"/>
       <circle cx="31" cy="60" r="14" fill="#2a2a36"/><circle cx="69" cy="60" r="14" fill="#2a2a36"/>
       <circle cx="31" cy="60" r="7" fill="#fff"/><circle cx="69" cy="60" r="7" fill="#fff"/><circle cx="33" cy="61" r="3.5" fill="${INK}"/><circle cx="71" cy="61" r="3.5" fill="${INK}"/>
       <rect x="43" y="47" width="14" height="9" rx="2" fill="#ff3d9a"/><path d="M42 70 Q50 77 58 70" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
    { id: "mixtape", name: "Mixtape", bg: "#ff3d9a", art:
      `<rect x="10" y="26" width="80" height="52" rx="7" fill="#222"/>
       <rect x="16" y="32" width="68" height="22" rx="3" fill="#ffe14d"/>
       <text x="50" y="48" text-anchor="middle" font-family="Bungee, sans-serif" font-size="13" fill="#ff3d9a">MIX</text>
       <rect x="26" y="57" width="48" height="15" rx="7" fill="#444"/>
       <circle cx="36" cy="64" r="6" fill="#fff"/><circle cx="64" cy="64" r="6" fill="#fff"/><circle cx="37" cy="65" r="3" fill="${INK}"/><circle cx="65" cy="65" r="3" fill="${INK}"/>
       <path d="M30 78 L34 70 H66 L70 78" fill="#333"/>` },
    { id: "skater", name: "Rollerblader", bg: "#7CFC00", art:
      shirt("#5b2a86") + head("#6b4226") +
      `<path d="M19 50 Q19 15 50 15 Q81 15 81 50Z" fill="#ff3d9a"/>
       <path d="M36 20 L36 34 M50 16 L50 32 M64 20 L64 34" stroke="#ffe14d" stroke-width="4" stroke-linecap="round"/>
       <path d="M24 50 Q30 76 44 80 M76 50 Q70 76 56 80" stroke="#222" stroke-width="2.5" fill="none"/>` + eyes + grin },
    { id: "spacebuns", name: "Space Buns", bg: "#ff8a3d", art:
      `<circle cx="27" cy="27" r="13" fill="#3b1f5e"/><circle cx="73" cy="27" r="13" fill="#3b1f5e"/>` + shirt("#ffe14d") + head("#d9a066") +
      `<path d="M22 52 Q22 26 50 26 Q78 26 78 52 Q64 36 50 38 Q36 36 22 52Z" fill="#3b1f5e"/>
       <g fill="#ffe14d"><path d="M80 56 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"/><circle cx="20" cy="66" r="1.8"/><circle cx="84" cy="74" r="1.5"/></g>` + eyes + cheeks + smile },
    { id: "backcap", name: "Backwards Cap", bg: "#3d7bff", art:
      shirt("#ff8a3d") + head("#f5c9a0") +
      `<path d="M22 46 Q22 18 50 18 Q78 18 78 46Z" fill="#ffe14d"/>
       <path d="M24 42 Q6 40 8 50 L26 48Z" fill="#e0b800"/><circle cx="50" cy="20" r="3" fill="#e0b800"/>
       <path d="M64 30 Q70 34 72 42" stroke="#ff3d9a" stroke-width="4" fill="none" stroke-linecap="round"/>` + eyes + grin },
    { id: "pixelpet", name: "Pixel Pet", bg: "#ffe14d", art:
      `<path d="M50 10 C76 10 84 44 84 62 C84 84 68 94 50 94 C32 94 16 84 16 62 C16 44 24 10 50 10Z" fill="#ff7dbd"/>
       <rect x="30" y="34" width="40" height="32" rx="5" fill="#b8d8a8"/>
       <g fill="#2f4a2a"><rect x="40" y="42" width="5" height="5"/><rect x="55" y="42" width="5" height="5"/><rect x="40" y="54" width="5" height="4"/><rect x="45" y="57" width="10" height="4"/><rect x="55" y="54" width="5" height="4"/></g>
       <g fill="#5b2a86"><circle cx="38" cy="78" r="4.5"/><circle cx="50" cy="81" r="4.5"/><circle cx="62" cy="78" r="4.5"/></g>` },
  ];
  const byId = Object.fromEntries(list.map(a => [a.id, a]));
  const valid = id => byId[id] ? id : list[0].id;
  const svg = (id, cls = "av") => {
    const a = byId[valid(id)];
    return `<svg class="${cls}" viewBox="0 0 100 100" role="img" aria-label="${a.name}"><clipPath id="c-${a.id}"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#c-${a.id})"><rect width="100" height="100" fill="${a.bg}"/>${a.art}</g></svg>`;
  };
  // grid of choices; calls onPick(id)
  function picker(el, selected, onPick) {
    const draw = sel => {
      el.innerHTML = list.map(a => `<button type="button" class="av-pick" data-av="${a.id}" aria-pressed="${a.id === sel}" title="${a.name}">${svg(a.id)}</button>`).join("");
    };
    draw(valid(selected));
    el.onclick = e => { const b = e.target.closest("[data-av]"); if (!b) return; draw(b.dataset.av); onPick(b.dataset.av); };
  }
  const random = () => list[Math.random() * list.length | 0].id;
  return { list, svg, picker, valid, random };
})();
