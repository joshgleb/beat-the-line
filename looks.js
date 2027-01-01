// Player looks: a selfie, a badge or a character, in a frame that matches the category.
// Selfies and badges wear a themed prop; characters are painted portraits, the same in every category (art.js).
// Props are drawn on a 100x120 "photo" where the face always sits in the same oval (the camera guide makes sure):
//   face centre (50,55), about 46 wide and 54 tall, eyes at y≈56, top of the head y≈28, chin y≈82.
window.LOOK = (() => {
  const P = {
    // ---- 90s pop
    cap: `<path d="M25 44 Q26 20 50 19 Q74 20 75 44 Q62 35 50 35 Q38 35 25 44Z" fill="#e63946"/><path d="M64 39 Q83 37 91 46 Q78 46 66 43Z" fill="#b8202c"/><circle cx="50" cy="20" r="2.5" fill="#b8202c"/><rect x="44" y="37" width="12" height="4" rx="2" fill="#fff" opacity=".7"/>`,
    scrunchie: `<g transform="translate(73 27)"><circle r="9" fill="#ff4fd8"/><circle r="9" fill="none" stroke="#c22fa6" stroke-width="2" stroke-dasharray="3 3"/><circle r="3.5" fill="#8a1c74"/></g>`,
    clips: [[33, 33, '#3ef0ff'], [44, 27, '#ff4fd8'], [57, 27, '#ffe14d'], [68, 33, '#8f7bff']].map(([x, y, c]) => `<g transform="translate(${x} ${y})"><path d="M0 0 Q-7 -6 -6 1 Q-6 6 0 2 Q6 6 6 1 Q7 -6 0 0Z" fill="${c}" stroke="#fff" stroke-width=".8"/></g>`).join(''),
    frosted: `<path d="M27 42 L30 27 L35 36 L39 22 L44 33 L50 19 L56 33 L61 22 L65 36 L70 27 L73 42 Q50 32 27 42Z" fill="#fff3a6" stroke="#e8c64a" stroke-width="1"/>`,
    // ---- Christmas
    santa: `<path d="M24 41 Q29 13 56 11 Q80 11 90 30 L84 34 Q77 22 67 24 Q75 30 77 41Z" fill="#d62828"/><circle cx="88" cy="33" r="6" fill="#fff"/><rect x="21" y="35" width="58" height="10" rx="5" fill="#fff"/>`,
    antlers: `<g fill="#8b5a2b" stroke="#6b4220" stroke-width="1"><path d="M36 32 L30 14 L26 6 M30 14 L22 12 M31 20 L36 11" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M64 32 L70 14 L74 6 M70 14 L78 12 M69 20 L64 11" stroke-width="4" stroke-linecap="round" fill="none"/></g><path d="M28 37 Q50 26 72 37" stroke="#5a3a1a" stroke-width="3.5" fill="none"/><circle cx="50" cy="66" r="5" fill="#e11d2e"/><circle cx="48.5" cy="64.5" r="1.6" fill="#fff" opacity=".7"/>`,
    elf: `<path d="M25 42 Q34 10 60 6 Q72 4 86 18 Q74 14 66 18 Q76 28 75 42Z" fill="#1f9d55"/><circle cx="86" cy="18" r="4.5" fill="#ffd23f"/><rect x="22" y="36" width="56" height="9" rx="4.5" fill="#d62828"/><path d="M22 40.5 L78 40.5" stroke="#ffd23f" stroke-width="1.5" stroke-dasharray="3 3"/>`,
    scarf: `<path d="M22 92 Q50 104 78 92 L80 102 Q50 114 20 102Z" fill="#d62828"/><path d="M26 96 L30 104 M36 99 L39 107 M48 101 L49 109 M60 100 L58 108 M70 97 L67 105" stroke="#fff" stroke-width="2.5"/><path d="M62 104 L66 120 L76 120 L70 102Z" fill="#b51d1d"/>`,
    // ---- 80s
    shades80: `<rect x="29" y="49" width="19" height="13" rx="4" fill="#111"/><rect x="52" y="49" width="19" height="13" rx="4" fill="#111"/><rect x="46" y="53" width="8" height="2.5" fill="#111"/><path d="M31 51 L40 51" stroke="#ff4fd8" stroke-width="2"/><path d="M54 51 L63 51" stroke="#3ef0ff" stroke-width="2"/><rect x="25" y="36" width="50" height="7" rx="3.5" fill="#ff4fd8"/><rect x="25" y="38.5" width="50" height="2" fill="#ffe14d"/>`,
    perm: [[24, 40], [28, 30], [35, 22], [44, 17], [55, 17], [64, 22], [71, 30], [76, 40], [22, 51], [78, 51], [21, 62], [79, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8.5" fill="#7a4a24" stroke="#5e3718" stroke-width="1.2"/>`).join(''),
    aviators: `<path d="M28 50 Q28 47 31 47 L46 47 Q48 47 47.5 50 L46 59 Q44 64 38 64 Q30 64 28.5 57Z" fill="#c9a227" opacity=".55" stroke="#d4af37" stroke-width="1.6"/><path d="M72 50 Q72 47 69 47 L54 47 Q52 47 52.5 50 L54 59 Q56 64 62 64 Q70 64 71.5 57Z" fill="#c9a227" opacity=".55" stroke="#d4af37" stroke-width="1.6"/><path d="M47 49 Q50 47 53 49" stroke="#d4af37" stroke-width="1.6" fill="none"/>`,
    sweatband: `<rect x="24" y="36" width="52" height="9" rx="4.5" fill="#3ef0ff"/><path d="M24 40.5 L76 40.5" stroke="#ff4fd8" stroke-width="2.5"/>`,
    // ---- classic rock
    bandana: `<path d="M24 43 Q50 29 76 43 L75 49 Q50 38 25 49Z" fill="#c1121f"/><circle cx="38" cy="42" r="1.4" fill="#fff"/><circle cx="50" cy="38" r="1.4" fill="#fff"/><circle cx="62" cy="42" r="1.4" fill="#fff"/><path d="M75 45 L88 54 L82 41Z" fill="#c1121f"/>`,
    roundshades: `<circle cx="40" cy="55" r="8" fill="#141414" stroke="#c0c0c0" stroke-width="1.4"/><circle cx="60" cy="55" r="8" fill="#141414" stroke="#c0c0c0" stroke-width="1.4"/><path d="M48 54 Q50 52 52 54" stroke="#c0c0c0" stroke-width="1.4" fill="none"/><circle cx="37" cy="52" r="2" fill="#fff" opacity=".35"/><circle cx="57" cy="52" r="2" fill="#fff" opacity=".35"/>`,
    leathercap: `<path d="M25 43 Q24 22 50 21 Q76 22 75 43Z" fill="#1d1d1d"/><path d="M20 44 Q50 34 80 44 Q50 40 20 44Z" fill="#111"/><path d="M28 37 L72 37" stroke="#c0c0c0" stroke-width="1.6"/><circle cx="50" cy="30" r="2.5" fill="#c0c0c0"/>`,
    bolt: `<path d="M44 34 L58 34 L51 50 L61 50 L41 78 L47 56 L38 56Z" fill="#e63946" stroke="#3ef0ff" stroke-width="1.5" opacity=".9"/>`,
    // ---- 2000s club
    glow: `<rect x="28" y="49" width="20" height="12" rx="6" fill="#0b0b18" stroke="#39ff88" stroke-width="2"/><rect x="52" y="49" width="20" height="12" rx="6" fill="#0b0b18" stroke="#39ff88" stroke-width="2"/><rect x="47" y="53" width="6" height="2" fill="#39ff88"/>`,
    trucker: `<path d="M25 45 Q25 20 50 19 Q75 20 75 45Z" fill="#fff"/><path d="M25 45 Q25 26 37 21 L37 45Z M75 45 Q75 26 63 21 L63 45Z" fill="#2fd5ff"/><path d="M20 46 Q50 36 80 46 Q76 52 50 46 Q24 52 20 46Z" fill="#ff4fd8"/><text x="50" y="38" font-size="9" font-weight="800" text-anchor="middle" fill="#ff4fd8" font-family="sans-serif">VIP</text>`,
    chain: `<path d="M28 90 Q50 112 72 90" stroke="#ffd23f" stroke-width="3.5" fill="none" stroke-dasharray="4 2"/><circle cx="50" cy="104" r="6" fill="#ffd23f" stroke="#c99a00" stroke-width="1.5"/><text x="50" y="107" font-size="7" font-weight="900" text-anchor="middle" fill="#7a5a00" font-family="sans-serif">$</text>`,
    sticks: `<rect x="8" y="30" width="5" height="36" rx="2.5" fill="#39ff88" transform="rotate(-18 10 48)"/><rect x="87" y="30" width="5" height="36" rx="2.5" fill="#ff4fd8" transform="rotate(18 90 48)"/><rect x="80" y="62" width="5" height="34" rx="2.5" fill="#2fd5ff" transform="rotate(30 82 80)"/>`,
    // ---- TV & movies
    glasses3d: `<rect x="27" y="48" width="46" height="15" rx="2" fill="#fff"/><rect x="30" y="50.5" width="17" height="10" fill="#ff3b3b" opacity=".85"/><rect x="53" y="50.5" width="17" height="10" fill="#2f8cff" opacity=".85"/>`,
    beret: `<ellipse cx="46" cy="32" rx="27" ry="11" fill="#1b1b1b" transform="rotate(-10 46 32)"/><rect x="24" y="36" width="52" height="6" rx="3" fill="#2b2b2b"/><path d="M46 21 L48 15" stroke="#1b1b1b" stroke-width="3" stroke-linecap="round"/>`,
    popcorn: `<g transform="translate(70 86)"><path d="M0 0 L26 0 L22 34 L4 34Z" fill="#fff"/><path d="M4 0 L7 34 M11 0 L12 34 M17 0 L16 34 M22 0 L19 34" stroke="#e11d2e" stroke-width="3"/>${[[2, -3], [8, -6], [14, -4], [20, -6], [25, -2], [11, -10], [18, -11]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#fff6d0" stroke="#e8c64a" stroke-width=".8"/>`).join('')}</g>`,
    starshades: ['40', '60'].map(x => `<path transform="translate(${x} 55)" d="M0 -10 L3 -3 L10 -3 L4.5 1.5 L6.5 9 L0 4.5 L-6.5 9 L-4.5 1.5 L-10 -3 L-3 -3Z" fill="#ffd23f" stroke="#ff4f9a" stroke-width="1.4"/>`).join('') + `<path d="M48 54 L52 54" stroke="#ff4f9a" stroke-width="2"/>`,
    // ---- kids
    crown: `<path d="M30 34 L33 16 L42 27 L50 12 L58 27 L67 16 L70 34Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.5"/><circle cx="50" cy="23" r="2.6" fill="#ff4f9a"/><circle cx="38" cy="29" r="2" fill="#3ef0ff"/><circle cx="62" cy="29" r="2" fill="#3ef0ff"/>`,
    mask: `<path d="M26 50 Q38 44 50 51 Q62 44 74 50 Q75 60 64 62 Q55 62 50 57 Q45 62 36 62 Q25 60 26 50Z" fill="#e11d2e"/><ellipse cx="39" cy="55" rx="5" ry="3.5" fill="#fff" opacity=".9"/><ellipse cx="61" cy="55" rx="5" ry="3.5" fill="#fff" opacity=".9"/><path d="M26 51 L16 46 M74 51 L84 46" stroke="#e11d2e" stroke-width="3" stroke-linecap="round"/>`,
    wizard: `<path d="M22 42 L50 0 L78 42Z" fill="#4b3fd1"/><ellipse cx="50" cy="42" rx="32" ry="6" fill="#3a2fb0"/>${[[44, 22], [56, 30], [50, 12], [40, 34]].map(([x, y]) => `<path transform="translate(${x} ${y}) scale(.55)" d="M0 -6 L1.8 -1.8 L6 0 L1.8 1.8 L0 6 L-1.8 1.8 L-6 0 L-1.8 -1.8Z" fill="#ffd23f"/>`).join('')}`,
    ears: `<circle cx="29" cy="27" r="10" fill="#8b5a2b"/><circle cx="29" cy="27" r="5" fill="#f2b6a0"/><circle cx="71" cy="27" r="10" fill="#8b5a2b"/><circle cx="71" cy="27" r="5" fill="#f2b6a0"/><path d="M27 36 Q50 26 73 36" stroke="#8b5a2b" stroke-width="4" fill="none"/>`,
  };
  // Each category: its frame, and four props. A player's prop is a slot (0-3, or -1 for none), so a new category swaps it for that category's version.
  const THEMES = {
    pop: { frame: 'pop', props: [['cap', 'Backwards cap'], ['scrunchie', 'Scrunchie'], ['clips', 'Butterfly clips'], ['frosted', 'Frosted tips']] },
    xmas: { frame: 'xmas', props: [['santa', 'Santa hat'], ['antlers', 'Reindeer'], ['elf', 'Elf hat'], ['scarf', 'Cozy scarf']] },
    eighties: { frame: 'eighties', props: [['shades80', 'Neon shades'], ['perm', 'Big perm'], ['aviators', 'Aviators'], ['sweatband', 'Sweatband']] },
    rock: { frame: 'rock', props: [['bandana', 'Bandana'], ['roundshades', 'Rock shades'], ['leathercap', 'Leather cap'], ['bolt', 'Lightning bolt']] },
    club: { frame: 'club', props: [['glow', 'Glow shades'], ['trucker', 'Trucker hat'], ['chain', 'Gold chain'], ['sticks', 'Glow sticks']] },
    screen: { frame: 'screen', props: [['glasses3d', '3D glasses'], ['beret', 'Director beret'], ['popcorn', 'Popcorn'], ['starshades', 'Star shades']] },
    kids: { frame: 'kids', props: [['crown', 'Crown'], ['mask', 'Hero mask'], ['wizard', 'Wizard hat'], ['ears', 'Bear ears']] },
  };
  const theme = t => THEMES[t === 'main' || !THEMES[t] ? 'pop' : t];
  const slot = n => (Number.isInteger(n) && n >= -1 && n <= 3 ? n : 0);
  const propSvg = (t, n) => { n = slot(n); return n < 0 ? '' : P[theme(t).props[n][0]]; };
  const propNames = t => theme(t).props.map(p => p[1]);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const okPhoto = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 150000;
  // Each player gets their own light colour (the strip above their portrait, their ring in the score list).
  // It comes from the name, so the TV and the player's phone always agree.
  const COLORS = ['#b395ff', '#59f2dd', '#ff7eb6', '#ffb86b', '#7cc4ff', '#c9ff3f', '#ff8f6b', '#e6a8ff'];
  const nameHash = p => { let h = 7; for (const ch of String(p.name || '').replace(/ \(here\)$/, '').toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  // a badge takes its colour from the category instead (one of four, set per category in stage.css), so it always suits the theme
  const color = p => badgeSlot(p.badge) !== null ? `var(--tc${nameHash(p) % 4})` : COLORS[nameHash(p) % COLORS.length];
  // Badges: for anyone who'd rather not use a photo or a character. Their initial, big, on a music emblem in their own colour.
  // Drawn on the same 100x120 "photo" as a selfie (the letter sits where a face would), so the category props still fit.
  const BADGES = [['vinyl', 'Record'], ['phones', 'Headphones'], ['mic', 'Mic'], ['bolt', 'Bolt'], ['star', 'Star'], ['wave', 'Sound wave']];
  const badgeSlot = n => (Number.isInteger(n) && n >= 0 && n < BADGES.length ? n : null);
  const initial = p => ([...String(p.name || '?').replace(/ \(here\)$/, '').trim()][0] || '?').toUpperCase();
  const EMBLEM = {
    vinyl: `<circle cx="50" cy="58" r="41" fill="#0c0a12"/>${[35, 29, 23].map(r => `<circle cx="50" cy="58" r="${r}" fill="none" stroke="#ffffff16" stroke-width="1"/>`).join('')}<path d="M22 40 A34 34 0 0 1 44 25" stroke="#ffffff30" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="50" cy="58" r="16" fill="currentColor"/><circle cx="50" cy="58" r="1.8" fill="#0c0a12"/>`,
    phones: `<circle cx="50" cy="60" r="26" fill="currentColor" opacity=".16"/><path d="M19 70 Q19 21 50 21 Q81 21 81 70" stroke="currentColor" stroke-width="6" fill="none" stroke-linecap="round"/><rect x="11" y="60" width="15" height="27" rx="7" fill="currentColor"/><rect x="74" y="60" width="15" height="27" rx="7" fill="currentColor"/>`,
    mic: `<circle cx="50" cy="58" r="31" fill="currentColor" opacity=".2"/><g transform="translate(77 88) rotate(28)" fill="currentColor"><rect x="-7" y="-18" width="14" height="22" rx="7"/><path d="M-10.5 -2 Q-10.5 11 0 11 Q10.5 11 10.5 -2" stroke="currentColor" stroke-width="2.6" fill="none"/><rect x="-1.4" y="11" width="2.8" height="11"/></g>`,
    bolt: `<path d="M60 12 L24 68 H45 L37 110 L77 50 H55 Z" fill="currentColor"/>`,
    star: `<path d="${Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 19 : 44, a = Math.PI * (i / 5) - Math.PI / 2; return (i ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(1) + ' ' + (60 + r * Math.sin(a)).toFixed(1); }).join(' ')}Z" fill="currentColor"/>`,
    wave: `<circle cx="50" cy="56" r="28" fill="currentColor" opacity=".16"/>${[10, 22, 14, 30, 18, 34, 20, 26, 12].map((h, i) => `<rect x="${13 + i * 8.4}" y="${112 - h}" width="5" height="${h}" rx="2.5" fill="currentColor"/>`).join('')}`,
  };
  function badge(p, n, prop = '') {
    const b = BADGES[badgeSlot(n) ?? 0][0], c = `var(--tc${nameHash(p) % 4})`; // the category's colours, even in the picker
    return `<svg viewBox="0 0 100 120" class="lk-pic badge b-${b}" style="--pc0:${c};color:${c}" role="img" aria-label="${esc(initial(p))} badge">${EMBLEM[b]}<text x="50" y="78" text-anchor="middle" font-family="'BTL Display',sans-serif" font-weight="900" font-size="54" letter-spacing="-2" fill="#fff" stroke="#0c0a12" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">${esc(initial(p))}</text>${prop}</svg>`;
  }
  // the row of badge choices, showing the player's own initial and colour
  const badgeRow = (p, sel) => BADGES.map(([, label], n) => `<button type="button" class="badge-pick" data-badge="${n}" aria-pressed="${n === sel}">${badge(p, n)}<span>${label}</span></button>`).join('');
  // the picture inside a frame: the selfie or a badge (with the prop on top), or the character's portrait;
  // a player still picking shows a question mark until they choose
  function picture(p, t) {
    if (okPhoto(p.photo)) return `<svg viewBox="0 0 100 120" class="lk-pic photo"><image href="${p.photo}" width="100" height="120" preserveAspectRatio="xMidYMid slice"/>${propSvg(t, p.prop)}</svg>`;
    if (badgeSlot(p.badge) !== null) return badge(p, p.badge, propSvg(t, p.prop));
    if (ART.isValid(p.avatar)) return ART.img(p.avatar);
    return `<svg viewBox="0 0 100 120" class="lk-pic picking" role="img" aria-label="Still picking"><text x="50" y="76" text-anchor="middle">?</text></svg>`;
  }
  // Framed look for big spots (lobby stage, round winner, final winner). size = width in px or a CSS length.
  function card(p, t, cls = '', name = true) {
    const f = theme(t).frame;
    return `<div class="lk lk-${f} ${cls}" style="--pc0:${color(p)}">${f === 'xmas' ? '<i class="cap"></i>' : ''}<div class="win">${picture(p, t)}</div>${name ? `<b class="nm">${esc(p.name)}</b>` : ''}</div>`;
  }
  // Small square look for lists (scores, results)
  const thumb = (p, t, cls = '') => `<span class="lk-thumb lk-t-${theme(t).frame} ${cls}" style="--pc0:${color(p)}">${picture(p, t)}</span>`;
  // Camera, shared by guests' phones and the host's device. Front camera, shown mirrored like a mirror.
  async function startCam(video) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } }, audio: false });
    video.srcObject = stream; video.play().catch(() => {});
    return stream;
  }
  // The same 5:6 crop the preview shows, mirrored like the preview, shrunk to 200x240 (a small photo, sent only to the TV).
  function snap(video) {
    const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
    let sw = vw, sh = vw * 6 / 5; if (sh > vh) { sh = vh; sw = vh * 5 / 6; }
    const c = document.createElement("canvas"); c.width = 200; c.height = 240;
    const x = c.getContext("2d"); x.translate(200, 0); x.scale(-1, 1);
    x.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, 200, 240);
    return c.toDataURL("image/jpeg", 0.72);
  }
  // The row of prop choices (None + the category's four)
  const propRow = (t, sel) => [-1, 0, 1, 2, 3].map(n => `<button type="button" class="prop-pick" data-prop="${n}" aria-pressed="${n === sel}">${n < 0 ? '<span class="none">✕</span>' : `<svg viewBox="0 8 100 104">${propSvg(t, n)}</svg>`}<small>${n < 0 ? "None" : esc(propNames(t)[n])}</small></button>`).join("");
  // ---------- victory songs: five to choose from for each character, each badge, and for selfies (the first is the default) ----------
  const WIN_SETS = {
    'boy-band-singer': ['everybody', 'iwitw', 'alylm', 'c-sexyback', 'mmmbop'],
    'party-dancer': ['canttouch', 'iceice', 'mambo5', 'c-partyrock', 'c-heyya'],
    dj: ['c-onemore', 'c-gotta', 'c-titanium', 'groove', 'c-dynamite'],
    cowboy: ['r-alabama', 'r-takeiteasy', 'r-proud', 'dontimpress', 'r-freefallin'],
    'pop-star': ['bomt', 'genie', 'c-toxic', 'believe', 'e-girlsfun'],
    'girl-power': ['wannabe', 'mifl', 'dontimpress', 'c-singleladies', 'e-wannadance'],
    'grunge-rocker': ['whatsup', 'tubthumping', 'ironic', 'r-sweetchild', 'e-jett'],
    diva: ['believe', 's-circleoflife', 'vogue', 'e-eclipse', 'c-badromance'],
    'hair-metal-rocker': ['e-sugar', 'e-prayer', 'r-sweetchild', 'e-tiger', 'r-dreamon'],
    'disco-king': ['s-stayin', 's-mammamia', 'groove', 'e-billiejean', 's-grease'],
    'country-queen': ['mifl', 'dontimpress', 'alliwannado', 'r-proud', 'r-alabama'],
    'punk-rebel': ['e-jett', 'r-satisfaction', 'tubthumping', 'r-rockyou', 'r-gotyou'],
    'b-vinyl': ['s-stayin', 'e-wakeme', 'r-dontstop', 's-mammamia', 'vidaloca'],
    'b-phones': ['c-titanium', 'c-summer', 'c-gotta', 'c-low', 's-happy'],
    'b-mic': ['e-believin', 'e-prayer', 'r-bohemian', 's-timeofmylife', 'r-pianoman'],
    'b-bolt': ['e-tiger', 's-danger', 'r-gotyou', 'e-jett', 'c-dynamite'],
    'b-star': ['allstar', 'c-justdance', 's-greatestshow', 'c-crazyinlove', 'e-material'],
    'b-wave': ['c-everytime', 'c-giveme', 'c-hips', 'c-tiktok', 'c-yeah'],
    photo: ['s-happy', 'e-girlsfun', 'c-partyrock', 'r-dontstop', 'e-eileen'],
  };
  let songMap = null;
  const songById = id => (songMap ??= new Map([window.SONGS, window.EIGHTIES_SONGS, window.CLUB_SONGS, window.ROCK_SONGS, window.SCREEN_SONGS, window.XMAS_SONGS, window.KIDS_SONGS]
    .flat().filter(Boolean).reverse().map(s => [s.id, s]))).get(id);
  const winKey = p => okPhoto(p.photo) || p.photo === true ? 'photo' : badgeSlot(p.badge) !== null ? 'b-' + BADGES[p.badge][0] : WIN_SETS[ART.isValid(p.avatar)] ? ART.isValid(p.avatar) : 'photo';
  const winList = p => WIN_SETS[winKey(p)].map(songById).filter(Boolean);
  const GROWN_UP = ['c-toxic', 'c-sexyback', 'c-low', 'c-giveme', 'c-tiktok', 'c-yeah', 'c-crazyinlove', 'r-gotyou', 'c-badromance']; // not played in a kids game: the look's first song plays instead
  const winSong = (p, kids) => { const l = winList(p), pick = l.find(s => s.id === p.win); return pick && !(kids && GROWN_UP.includes(pick.id)) ? pick : l[0]; };
  const okWin = id => (typeof id === 'string' && Object.values(WIN_SETS).some(l => l.includes(id)) ? id : null);
  const winRow = p => { const cur = winList(p).some(s => s.id === p.win) ? p.win : null; /* only a song they chose is marked */ return winList(p).map(s => `<button type="button" class="win-pick" data-win="${esc(s.id)}" aria-pressed="${s.id === cur}"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></button>`).join(''); };
  const winLabel = p => { const s = winSong(p); return s ? `<span class="trophy" aria-hidden="true">🏆</span><span>Victory song: <b>${esc(s.title)}</b></span>` : ''; };

  return { grownUp: id => GROWN_UP.includes(id), card, thumb, color, badge, badgeSlot, badgeRow, winSong, winList, winRow, winLabel, okWin, songById, hasLook: p => okPhoto(p.photo) || badgeSlot(p.badge) !== null, picture, propSvg, propNames, propRow, okPhoto, slot, startCam, snap, raw: P };
})();
