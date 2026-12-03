// Jarvis's character: an SVG face rig that turns toward a point, blinks and acts out moods.
// Same characters as the "Pick Jarvis's face" page. Pick one with "character" in config.json.
(function (root) {
const EXPR = {
  ready:     { eye: 'normal', mouth: 'smile', brow: 'neutral' },
  listening: { eye: 'wide',   mouth: 'smile', brow: 'up', perk: 1 },
  thinking:  { eye: 'normal', mouth: 'flat',  brow: 'think', look: [0.8, -0.8] },
  speaking:  { eye: 'normal', mouth: 'talk',  brow: 'neutral' },
  happy:     { eye: 'happy',  mouth: 'grin',  brow: 'neutral', blush: 1 },
  needs:     { eye: 'normal', mouth: 'flat',  brow: 'worried' },
  sleeping:  { eye: 'closed', mouth: 'smile', brow: 'neutral', sleep: 1, look: [0, 0.6] },
  poke:      { eye: 'wide',   mouth: 'o',     brow: 'up', blush: 1 },
  working:   { eye: 'normal', mouth: 'flat',  brow: 'neutral', look: [-0.5, 0.7] },
  looking:   { eye: 'wide',   mouth: 'smile', brow: 'up' }
};

// ---------- shared face parts ----------
function eyes(c, e, t) {
  const { eyeX: dx, eyeY: y, eyeR: r, eyeCol: col, glow } = c;
  let out = '';
  for (const x of [100 - dx, 100 + dx]) {
    const closed = e.eye === 'closed' || e.open < 0.14;
    if (glow) {
      const w = r * 1.5, h = r * (e.eye === 'wide' ? 3 : 2.5) * (closed ? 0.12 : e.open);
      if (e.eye === 'happy') out += `<path d="M${x - w / 2} ${y + 3}q${w / 2} ${-r * 1.4} ${w} 0" fill="none" stroke="${col}" stroke-width="${r * .6}" stroke-linecap="round" filter="url(#glow)"/>`;
      else out += `<rect x="${x - w / 2}" y="${y - Math.max(h, 2) / 2}" width="${w}" height="${Math.max(h, 2.5)}" rx="${Math.min(w / 2, Math.max(h, 2.5) / 2)}" fill="${col}" filter="url(#glow)"/>`;
      continue;
    }
    if (closed) out += `<path d="M${x - r} ${y}q${r} ${r * .75} ${r * 2} 0" fill="none" stroke="${col}" stroke-width="${r * .5}" stroke-linecap="round"/>`;
    else if (e.eye === 'happy') out += `<path d="M${x - r} ${y + 2}q${r} ${-r * 1.5} ${r * 2} 0" fill="none" stroke="${col}" stroke-width="${r * .55}" stroke-linecap="round"/>`;
    else {
      const k = e.eye === 'wide' ? 1.22 : 1, rx = r * k, ry = r * 1.18 * k * e.open, px = e.px * r * .25, py = e.py * r * .25;
      out += `<ellipse cx="${x + px}" cy="${y + py}" rx="${rx}" ry="${ry}" fill="${col}"/>`;
      if (e.open > .5) out += `<circle cx="${x + px + rx * .38}" cy="${y + py - ry * .42}" r="${r * .36}" fill="#fff"/><circle cx="${x + px - rx * .3}" cy="${y + py + ry * .35}" r="${r * .16}" fill="#fff" opacity=".7"/>`;
    }
  }
  return out;
}
function brows(c, e) {
  if (!c.browCol) return '';
  const y = c.browY + (e.brow === 'up' ? -5 : 0), dx = c.eyeX, w = c.eyeR * 1.4;
  let out = '';
  for (const s of [-1, 1]) {
    const x = 100 + s * dx;
    let inner = 0, outer = 0;
    if (e.brow === 'worried') { inner = -4; outer = 2; }
    if (e.brow === 'think') { inner = s > 0 ? -5 : 1; outer = s > 0 ? -5 : 1; }
    const xi = x - s * w, xo = x + s * w;
    out += `<path d="M${xi} ${y + inner}Q${x} ${y - 3 + (inner + outer) / 2} ${xo} ${y + outer}" fill="none" stroke="${c.browCol}" stroke-width="${c.browW || 4}" stroke-linecap="round"/>`;
  }
  return out;
}
function mouth(c, e, t) {
  const x = 100, y = c.mouthY, w = c.mouthW || 10, col = c.mouthCol;
  const stroke = c.glow ? `stroke="${col}" filter="url(#glow)"` : `stroke="${col}"`;
  switch (e.mouth) {
    case 'grin': return c.glow
      ? `<path d="M${x - w} ${y - 2}q${w} ${w * 1.1} ${w * 2} 0" fill="none" ${stroke} stroke-width="3.5" stroke-linecap="round"/>`
      : `<path d="M${x - w * 1.1} ${y - 2}Q${x} ${y + w * 1.5} ${x + w * 1.1} ${y - 2}Z" fill="${col}"/><path d="M${x - w * .5} ${y + w * .55}Q${x} ${y + w * .2} ${x + w * .5} ${y + w * .55}Q${x} ${y + w * 1.05} ${x - w * .5} ${y + w * .55}Z" fill="${c.tongue || '#e06c6c'}"/>`;
    case 'o': return `<ellipse cx="${x}" cy="${y + 2}" rx="${w * .42}" ry="${w * .55}" fill="${c.glow ? 'none' : col}" ${c.glow ? stroke + ' stroke-width="3"' : ''}/>`;
    case 'flat': return `<path d="M${x - w * .6} ${y}h${w * 1.2}" ${stroke} stroke-width="3.5" stroke-linecap="round"/>`;
    case 'talk': {
      const o = .25 + Math.abs(Math.sin(t * 13) * Math.sin(t * 4.7)) * .75;
      return c.glow ? `<rect x="${x - w * .7}" y="${y - 1 - o * 4}" width="${w * 1.4}" height="${2.5 + o * 8}" rx="3" fill="${col}" filter="url(#glow)"/>`
                    : `<ellipse cx="${x}" cy="${y + 1}" rx="${w * .62}" ry="${1.5 + o * w * .55}" fill="${col}"/>`;
    }
    default: return `<path d="M${x - w * .75} ${y - 1}q${w * .75} ${w * .65} ${w * 1.5} 0" fill="none" ${stroke} stroke-width="3.5" stroke-linecap="round" opacity="${e.sleep ? .6 : 1}"/>`;
  }
}
function blush(c, e) {
  if (!c.blush) return '';
  const o = (e.blush ? .55 : .22);
  return [-1, 1].map(s => `<ellipse cx="${100 + s * c.blushX}" cy="${c.blushY}" rx="9" ry="5" fill="${c.blush}" opacity="${o}"/>`).join('');
}

// ---------- the six characters (all original) ----------
const CHARS = [
  { id: 'arjun', name: 'Arjun', line: 'A sharp young assistant in a navy blazer, headset on.',
    eyeX: 19, eyeY: 97, eyeR: 6.5, eyeCol: '#1d1410', browCol: '#1d1410', browY: 82, mouthY: 118, mouthCol: '#7a3a2b', mouthW: 10,
    blush: '#e5866a', blushX: 32, blushY: 109,
    body: () => `<path d="M28 200C28 162 58 146 100 146S172 162 172 200Z" fill="#1f3457"/><path d="M84 147L100 174L116 147Z" fill="#f3f5f8"/><path d="M84 147L76 160L92 168Z" fill="#2a4370"/><path d="M116 147L124 160L108 168Z" fill="#2a4370"/><rect x="90" y="126" width="20" height="24" rx="6" fill="#b4754b"/>`,
    back: () => `<ellipse cx="51" cy="98" rx="10" ry="12" fill="#c98b5e"/><ellipse cx="149" cy="98" rx="10" ry="12" fill="#c98b5e"/><path d="M47 92C42 40 158 40 153 92Z" fill="#1b1410"/>`,
    head: () => `<ellipse cx="100" cy="94" rx="50" ry="52" fill="#cf9165"/>`,
    base: () => `<path d="M97 103q3 5 6 0" fill="none" stroke="#a96a44" stroke-width="2.5" stroke-linecap="round"/>`,
    front: () => `<path d="M49 86C49 50 82 36 112 40C140 44 156 62 151 90C144 74 132 64 116 62C104 72 82 76 62 73C56 77 52 81 49 86Z" fill="#1b1410"/><path d="M50 100C44 40 156 40 150 100" fill="none" stroke="#2b3038" stroke-width="5"/><rect x="42" y="90" width="13" height="22" rx="6" fill="#2b3038"/><path d="M50 110C54 128 70 133 84 130" fill="none" stroke="#2b3038" stroke-width="3.5" stroke-linecap="round"/><circle cx="86" cy="130" r="4.5" fill="#59c8ff"/>` },

  { id: 'bot', name: 'J-1', line: 'A friendly robot butler with a glowing visor and a bow tie.', glow: 1,
    eyeX: 17, eyeY: 92, eyeR: 7, eyeCol: '#62d6ff', mouthY: 108, mouthCol: '#62d6ff', mouthW: 11,
    body: () => `<path d="M34 200C34 166 62 152 100 152S166 166 166 200Z" fill="#e6ecf3"/><path d="M34 200C34 180 44 168 58 161L64 200Z" fill="#cfd8e4"/><rect x="88" y="136" width="24" height="18" rx="5" fill="#8b99ad"/><path d="M100 160L84 152V170ZM100 160L116 152V170Z" fill="#1f3457"/><circle cx="100" cy="161" r="4" fill="#2a4370"/>`,
    back: (e, t) => `<path d="M100 48V30" stroke="#a9b6c8" stroke-width="4" stroke-linecap="round"/><circle cx="100" cy="27" r="6" fill="#62d6ff" filter="url(#glow)" opacity="${.6 + .4 * Math.sin(t * 3)}"/><circle cx="50" cy="92" r="11" fill="#cfd8e4"/><circle cx="150" cy="92" r="11" fill="#cfd8e4"/><circle cx="50" cy="92" r="5" fill="#62d6ff" opacity=".8"/><circle cx="150" cy="92" r="5" fill="#62d6ff" opacity=".8"/>`,
    head: () => `<rect x="52" y="46" width="96" height="92" rx="36" fill="#f4f7fb"/><path d="M52 100C52 124 70 138 100 138S148 124 148 100C140 118 124 126 100 126S60 118 52 100Z" fill="#dfe6ef"/><ellipse cx="80" cy="58" rx="16" ry="6" fill="#fff" opacity=".9"/>`,
    base: () => `<rect x="62" y="68" width="76" height="54" rx="24" fill="#0c1526"/><rect x="62" y="68" width="76" height="54" rx="24" fill="none" stroke="#2a3a55" stroke-width="2"/>`,
    front: () => `` },

  { id: 'kit', name: 'Kit', line: 'A quick, curious fox with a blue scarf. Always on it.',
    eyeX: 20, eyeY: 92, eyeR: 6.5, eyeCol: '#231713', browCol: '#a8521b', browW: 3.5, browY: 79, mouthY: 120, mouthCol: '#3a2018', mouthW: 9,
    blush: '#ff9a8a', blushX: 36, blushY: 106,
    body: () => `<path d="M40 200C40 166 64 150 100 150S160 166 160 200Z" fill="#e8823a"/><path d="M74 200C74 170 86 158 100 158S126 170 126 200Z" fill="#fff4e6"/><path d="M58 152C76 162 124 162 142 152L146 166C120 178 80 178 54 166Z" fill="#2f6fd6"/><path d="M122 166L132 190L118 186Z" fill="#2559b5"/>`,
    back: (e) => { const p = e.perk ? -5 : 0; return `<g transform="translate(0 ${p})"><path d="M56 74L46 20L92 50Z" fill="#e8823a"/><path d="M60 66L54 32L80 52Z" fill="#3b2620"/><path d="M144 74L154 20L108 50Z" fill="#e8823a"/><path d="M140 66L146 32L120 52Z" fill="#3b2620"/></g>`; },
    head: () => `<path d="M42 92C42 58 70 44 100 44S158 58 158 92C158 122 132 140 100 142C68 140 42 122 42 92Z" fill="#ef8a3e"/><path d="M46 100C60 122 80 134 100 136C120 134 140 122 154 100C138 113 120 115 100 109C80 115 62 113 46 100Z" fill="#fff4e6"/>`,
    base: () => `<ellipse cx="100" cy="114" rx="24" ry="16" fill="#fff4e6"/><ellipse cx="100" cy="105" rx="7.5" ry="5.5" fill="#231713"/><ellipse cx="98" cy="103" rx="2.5" ry="1.5" fill="#fff" opacity=".6"/>`,
    front: () => `<path d="M88 48L100 62L112 48C106 45 94 45 88 48Z" fill="#fff4e6" opacity=".9"/>` },

  { id: 'ollie', name: 'Ollie', line: 'A wise owl in round glasses. Calm, careful, never misses a detail.',
    eyeX: 20, eyeY: 90, eyeR: 8, eyeCol: '#1e1612', browCol: '#5e3a24', browW: 4.5, browY: 70, mouthY: 116, mouthCol: '#7a3a1c', mouthW: 7,
    blush: '#f19c84', blushX: 40, blushY: 110,
    body: () => `<path d="M38 200C36 160 62 140 100 140S164 160 162 200Z" fill="#8a5a3c"/><path d="M66 200C66 168 80 154 100 154S134 168 134 200Z" fill="#f1dcc0"/><path d="M78 172q6 4 12 0M110 172q6 4 12 0M92 186q8 4 16 0" stroke="#d8bb98" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M40 196C30 170 40 150 58 146C52 164 52 182 58 198Z" fill="#6f4630"/><path d="M160 196C170 170 160 150 142 146C148 164 148 182 142 198Z" fill="#6f4630"/>`,
    back: (e) => { const p = e.perk ? -5 : 0; return `<g transform="translate(0 ${p})"><path d="M56 60L50 26L80 48Z" fill="#6f4630"/><path d="M144 60L150 26L120 48Z" fill="#6f4630"/></g>`; },
    head: () => `<ellipse cx="100" cy="92" rx="54" ry="50" fill="#8a5a3c"/>`,
    base: () => `<circle cx="80" cy="90" r="23" fill="#f6e7d2"/><circle cx="120" cy="90" r="23" fill="#f6e7d2"/><path d="M93 102L100 116L107 102Z" fill="#f0a830"/>`,
    front: () => `<circle cx="80" cy="90" r="17" fill="none" stroke="#2b2b2b" stroke-width="3.5"/><circle cx="120" cy="90" r="17" fill="none" stroke="#2b2b2b" stroke-width="3.5"/><path d="M97 88q3 -3 6 0" fill="none" stroke="#2b2b2b" stroke-width="3"/>`,
    noMouthAtRest: 1 },

  { id: 'mochi', name: 'Mochi', line: 'A soft little AI spirit with a sprout. Gentle and cheerful.',
    eyeX: 21, eyeY: 108, eyeR: 7.5, eyeCol: '#1b2540', mouthY: 130, mouthCol: '#3a2a4a', mouthW: 8,
    blush: '#ff8fb1', blushX: 38, blushY: 122,
    body: (e, t) => `<ellipse cx="100" cy="186" rx="44" ry="7" fill="#000" opacity=".25"/><ellipse cx="54" cy="150" rx="11" ry="8" fill="#b7c6ff" transform="rotate(-30 54 150)"/><ellipse cx="146" cy="150" rx="11" ry="8" fill="#b7c6ff" transform="rotate(30 146 150)"/>`,
    back: (e, t) => `<path d="M100 50C100 38 104 30 110 26" stroke="#4aa86a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M110 26C122 18 134 24 132 34C122 38 112 34 110 26Z" fill="#6fd08f"/><path d="M104 34C94 24 82 28 84 38C92 42 100 40 104 34Z" fill="#5cbf7d"/>`,
    head: () => `<defs><linearGradient id="mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f1ff"/><stop offset="1" stop-color="#b8c7ff"/></linearGradient></defs><path d="M38 128C34 76 64 48 100 48S166 76 162 128C160 160 134 178 100 178S40 160 38 128Z" fill="url(#mg)"/><ellipse cx="78" cy="70" rx="18" ry="8" fill="#fff" opacity=".7" transform="rotate(-20 78 70)"/>`,
    base: () => ``, front: () => `` },

  { id: 'raja', name: 'Raja', line: 'A bold tiger cub. Brave, loyal, and a bit of a show-off.',
    eyeX: 21, eyeY: 92, eyeR: 6.5, eyeCol: '#201410', browCol: '#2a1a12', browW: 3.5, browY: 78, mouthY: 121, mouthCol: '#3a1e14', mouthW: 9,
    blush: '#ff9a7a', blushX: 38, blushY: 108,
    body: () => `<path d="M40 200C40 166 64 150 100 150S160 166 160 200Z" fill="#f08c2b"/><path d="M78 200C78 170 88 160 100 160S122 170 122 200Z" fill="#fff6ea"/><path d="M50 176l14 4M48 190l14 2M150 176l-14 4M152 190l-14 2" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>`,
    back: (e) => { const p = e.perk ? -4 : 0; return `<g transform="translate(0 ${p})"><circle cx="58" cy="56" r="17" fill="#f08c2b"/><circle cx="58" cy="56" r="9" fill="#2a1a12"/><circle cx="142" cy="56" r="17" fill="#f08c2b"/><circle cx="142" cy="56" r="9" fill="#2a1a12"/></g>`; },
    head: () => `<ellipse cx="100" cy="94" rx="56" ry="50" fill="#f39a3a"/><path d="M100 46v14M88 48l3 11M112 48l-3 11" stroke="#2a1a12" stroke-width="4.5" stroke-linecap="round"/><path d="M46 88l14 3M45 100l14 0M154 88l-14 3M155 100l-14 0" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>`,
    base: () => `<ellipse cx="100" cy="116" rx="27" ry="18" fill="#fff6ea"/><path d="M93 104h14l-7 7Z" fill="#d9566a" stroke="#d9566a" stroke-width="3" stroke-linejoin="round"/><circle cx="84" cy="118" r="1.6" fill="#b49a85"/><circle cx="80" cy="113" r="1.6" fill="#b49a85"/><circle cx="116" cy="118" r="1.6" fill="#b49a85"/><circle cx="120" cy="113" r="1.6" fill="#b49a85"/>`,
    front: () => `` }
];


const DEFS = '<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><clipPath id="badge"><circle cx="100" cy="100" r="92"/></clipPath></defs>';

// Draw one frame. mood: a key of EXPR. L/Y: where it looks, -1..1. open: eyelid 0..1. ring: rim colour.
function render(id, { mood = 'ready', L = 0, Y = 0, open = 1, t = 0, ring = '#59c8ff', ringOpacity = 0.8, extra = '' } = {}) {
  const c = CHARS.find(x => x.id === id) || CHARS[0];
  const e = { ...EXPR[mood] || EXPR.ready, open, px: L, py: Y };
  if (e.mouth === 'smile' && c.noMouthAtRest && mood !== 'speaking') e.mouth = 'none';
  const tilt = e.sleep ? 7 : L * 3, bob = e.sleep ? Math.sin(t * 1.4) * 1.5 : Math.sin(t * 2) * 0.8;
  const z = e.sleep ? [0, 1].map(k => { const p = ((t * .35 + k * .5) % 1); return `<text x="${138 + p * 20}" y="${58 - p * 30}" font-size="${17 + p * 6}" font-family="Segoe UI,sans-serif" font-weight="700" fill="#9fb6d8" opacity="${Math.sin(p * Math.PI)}">z</text>`; }).join('') : '';
  const owl = c.id === 'ollie';
  return DEFS +
    `<circle cx="100" cy="100" r="96" fill="${ring}" opacity="${ringOpacity * 0.35}"/>` +
    `<circle cx="100" cy="100" r="92" fill="#111b2e"/>` +
    `<g clip-path="url(#badge)"><circle cx="100" cy="82" r="80" fill="#1b2a45"/>` +
      `<g transform="translate(${L * 1.5} 0)">${c.body(e, t)}</g>` +
      `<g transform="translate(0 ${bob}) rotate(${tilt} 100 140)">` +
        `<g transform="translate(${L * 3} ${Y * 2.5})">${c.back(e, t)}</g>` +
        `<g transform="translate(${L * 5} ${Y * 3.5})">${c.head(e, t)}</g>` +
        `<g transform="translate(${L * 9} ${Y * 6})">${c.base(e, t)}${blush(c, e)}</g>` +
        `<g transform="translate(${L * 12} ${Y * 8})">${eyes(c, e, t)}${brows(c, e)}${e.mouth === 'none' ? '' : mouth(c, e, t)}</g>` +
        `<g transform="translate(${L * (owl ? 12 : 7)} ${Y * (owl ? 8 : 4.5)})">${c.front(e, t)}</g>` +
      `</g></g>` +
    `<circle cx="100" cy="100" r="92" fill="none" stroke="${ring}" stroke-width="4" opacity="${ringOpacity}"/>` + z + extra;
}
const api = { render, ids: CHARS.map(c => c.id), names: Object.fromEntries(CHARS.map(c => [c.id, c.name])), moods: Object.keys(EXPR) };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JarvisCharacter = api;
})(this);
