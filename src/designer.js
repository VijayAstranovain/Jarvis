// Designer's helper (#31): social images, thumbnails and banners, drawn on this PC.
// - "Make an Instagram post image for our Diwali offer: 20% off website design", "a YouTube thumbnail for my SEO
//   tips video", "a LinkedIn banner for Astranova", "a WhatsApp status for the Sri Homes open house".
// - The brain only writes the words and picks colours (a small JSON spec); the picture is laid out here and drawn
//   by Electron into a PNG of the exact size each place wants. His brand colours and logo (Settings › Designer)
//   are used when set; his own photo can be the background ("with D2", a file the file clerk found).
// - Words come only from what he said and his support notes; a missing fact becomes [price]. Nothing is posted.
// - Each image is G1, G2 …, saved in Documents\Jarvis\designs and put on the clipboard. "Make G1 blue",
//   "G1 as a story", "bigger headline on G2" makes a new version.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_ITEMS = 120;

// Every place he might post, at the size that place asks for.
const SIZES = {
  instagram: { w: 1080, h: 1080, say: 'Instagram post' },
  portrait: { w: 1080, h: 1350, say: 'Instagram portrait post' },
  story: { w: 1080, h: 1920, say: 'story' },
  thumbnail: { w: 1280, h: 720, say: 'YouTube thumbnail' },
  facebook: { w: 1200, h: 630, say: 'Facebook post' },
  linkedin: { w: 1200, h: 627, say: 'LinkedIn post' },
  fbcover: { w: 1640, h: 624, say: 'Facebook cover' },
  libanner: { w: 1584, h: 396, say: 'LinkedIn banner' },
  ytbanner: { w: 2560, h: 1440, say: 'YouTube channel banner' },
  xheader: { w: 1500, h: 500, say: 'X header' },
  banner: { w: 1920, h: 600, say: 'website banner' },
  poster: { w: 1240, h: 1754, say: 'A4 poster' }
};

// His words -> a size. "youtube thumbnail" -> thumbnail; "linkedin banner" -> libanner; "whatsapp status" -> story.
function sizeOf(text = '') {
  const t = String(text).toLowerCase();
  if (SIZES[t.trim()]) return t.trim();
  if (/thumbnail|thumb\b/.test(t)) return 'thumbnail';
  if (/\b(story|stories|status|reel cover|vertical)\b/.test(t)) return 'story';
  if (/\b(poster|flyer|pamphlet|a4|print)\b/.test(t)) return 'poster';
  if (/\b(youtube|yt)\b/.test(t) && /\b(banner|channel art|cover|header)\b/.test(t)) return 'ytbanner';
  if (/\blinked ?in\b/.test(t) && /\b(banner|cover|header|background)\b/.test(t)) return 'libanner';
  if (/\b(facebook|fb)\b/.test(t) && /\b(cover|banner|header)\b/.test(t)) return 'fbcover';
  if (/\b(twitter|x)\b/.test(t) && /\b(header|banner|cover)\b/.test(t)) return 'xheader';
  if (/\b(website|web|site|hero|slider)\b/.test(t) && /\b(banner|header|hero|slider)\b/.test(t)) return 'banner';
  if (/\bbanner\b/.test(t)) return 'banner';
  if (/\bportrait\b/.test(t)) return 'portrait';
  if (/\blinked ?in\b/.test(t)) return 'linkedin';
  if (/\b(facebook|fb|ad|ads)\b/.test(t)) return 'facebook';
  if (/\byoutube\b/.test(t)) return 'thumbnail';
  return 'instagram';
}

// Colours: "#0b1f3a, #f5b700" from Settings, or what the brain picked.
const hexOk = s => /^#[0-9a-f]{6}$/i.test(String(s || '').trim());
const toHex = s => { s = String(s || '').trim(); if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s.slice(1).split('').map(c => c + c).join(''); return hexOk(s) ? s.toLowerCase() : ''; };
const brandColors = text => String(text || '').split(/[\s,;]+/).map(toHex).filter(Boolean).slice(0, 4);
function lum(hex) {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
// Text that can always be read on the background: his text colour if it stands out enough, else white or near-black.
const readable = (fg, bg) => (hexOk(fg) && contrast(fg, bg) >= 4.5) ? fg : (contrast('#ffffff', bg) >= contrast('#111111', bg) ? '#ffffff' : '#111111');

function prompt({ size = 'instagram', topic = '', style = '', name = 'sir', company = '', facts = '', brand = [], base = null, how = '', photo = false }) {
  const s = SIZES[size] || SIZES.instagram;
  const short = s.w / s.h >= 2.2 || size === 'thumbnail';
  return [
    `You are ${name}'s graphic designer${company ? ` at ${company}` : ''}. Plan the words and colours for a ${s.say} image (${s.w}×${s.h})${topic ? ` about: ${topic}` : ''}.`,
    style ? `Look and feel: ${style}.` : '',
    `Answer with JSON only, no other text: {"headline": "…", "sub": "…", "points": ["…"], "cta": "…", "badge": "…", "palette": ["#background", "#second background", "#text", "#accent"], "layout": "center | left | bold"}`,
    `Rules: headline at most ${short ? 6 : 9} words and punchy${size === 'thumbnail' ? ' (a thumbnail: 2 to 5 big words that make people click)' : ''}; sub one short line or empty; ${short ? 'points empty' : 'points at most 3, each under 6 words, or empty'}; cta a short next step like "Call [phone]" or "Book now", or empty; badge a tiny sticker like "20% OFF" or "NEW" only if the facts give it, else empty.`,
    'Use only the facts given here: never invent prices, numbers, dates, awards or client names; where one is needed and not given, write a placeholder like [price] or [phone]. Keep the language he used.',
    brand.length ? `His brand colours: ${brand.join(', ')}. Build the palette from them.` : 'Pick a palette that fits the topic (festive, professional, calm …) with strong contrast between text and background.',
    photo ? 'His own photo will be the background, darkened at the bottom: keep the words few.' : '',
    facts ? `\nFacts about his business you may use:\n${clip(facts, 2500)}` : '',
    base ? `\nThis is the earlier version. Change it: ${how || 'make it better'}. Keep what he didn't ask to change.\n${JSON.stringify(base)}` : ''
  ].filter(Boolean).join('\n');
}

// The brain's JSON -> a safe, complete spec. Anything missing or odd gets a sensible default.
function cleanSpec(raw, { brand = [], topic = '' } = {}) {
  let o = raw;
  if (typeof raw === 'string') { try { o = require('./brain').extractJSON(raw); } catch { o = null; } }
  o = o && typeof o === 'object' ? o : {};
  const str = (v, n) => clip(String(v ?? '').replace(/\*\*/g, '').replace(/^#+\s*/, ''), n);
  const pal = (Array.isArray(o.palette) ? o.palette : String(o.palette || '').split(/[\s,]+/)).map(toHex).filter(Boolean);
  const b = brand.length ? brand : [];
  const bg = b[0] || pal[0] || '#0f172a';
  const bg2 = (b.length ? b[2] || shade(b[0], -0.35) : pal[1]) || shade(bg, -0.35);
  const accent = (b.length ? b[1] : pal[3] || pal[2]) || '#f59e0b';
  const spec = {
    headline: str(o.headline || o.title || topic, 90) || 'Your headline',
    sub: str(o.sub || o.subheadline || o.subtitle, 120),
    points: (Array.isArray(o.points) ? o.points : []).map(p => str(p, 60)).filter(Boolean).slice(0, 3),
    cta: str(o.cta, 40),
    badge: str(o.badge, 18),
    layout: ['center', 'left', 'bold'].includes(String(o.layout || '').toLowerCase()) ? String(o.layout).toLowerCase() : 'center',
    palette: [bg, bg2, '', accent]
  };
  spec.palette[2] = readable(b.length ? '' : pal[2], bg);
  return spec;
}
function shade(hex, f) {
  if (!hexOk(hex)) return '';
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

// The picture itself: one page the size of the image. Sizes are in "u" (1/100 of the short side), so the same
// layout works from a 1584×396 banner to a 1080×1920 story. Text shrinks until it fits; the page sets its title to
// "ready" when it is done, and Electron then takes the picture.
function html(spec, size = 'instagram', { logo = '', photo = '' } = {}) {
  const s = SIZES[size] || SIZES.instagram;
  const ratio = s.w / s.h;
  const shape = ratio >= 2.2 ? 'wide' : ratio > 1.15 ? 'land' : ratio < 0.85 ? 'tall' : 'square';
  const [bg, bg2, fg, accent] = spec.palette;
  const onAccent = readable('', accent);
  const u = Math.min(s.w, s.h) / 100;
  const thumb = size === 'thumbnail' || spec.layout === 'bold';
  const left = spec.layout === 'left' || shape === 'wide' || shape === 'land';
  const pts = shape === 'wide' ? [] : spec.points;
  const hMax = { wide: 22, land: thumb ? 20 : 13, square: thumb ? 16 : 11, tall: thumb ? 15 : 10.5 }[shape];
  const textFg = photo ? '#ffffff' : fg;
  return `<!doctype html><html><head><meta charset="utf-8"><title>drawing</title><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${s.w}px;height:${s.h}px;overflow:hidden}
body{font-family:"Segoe UI Variable Display","Segoe UI","Nirmala UI",Arial,sans-serif;color:${textFg};position:relative;
 background:${photo ? '#000' : `linear-gradient(${shape === 'wide' ? '100deg' : '150deg'},${bg} 0%,${bg} 45%,${bg2} 100%)`}}
.photo{position:absolute;inset:0;background:url("${esc(photo)}") center/cover no-repeat}
.shade{position:absolute;inset:0;background:linear-gradient(${left ? '90deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.55) 50%,rgba(0,0,0,.1) 100%' : '180deg,rgba(0,0,0,.15) 0%,rgba(0,0,0,.35) 45%,rgba(0,0,0,.82) 100%'})}
.deco{position:absolute;border-radius:50%;background:${accent};opacity:.16}
.d1{width:${70 * u}px;height:${70 * u}px;right:${-22 * u}px;top:${-24 * u}px}
.d2{width:${36 * u}px;height:${36 * u}px;left:${-12 * u}px;bottom:${-14 * u}px;opacity:.1}
.bar{position:absolute;left:0;right:0;bottom:0;height:${1.6 * u}px;background:${accent}}
.wrap{position:absolute;inset:${(shape === 'wide' ? 9 : 7) * u}px ${(shape === 'wide' ? 10 : 7) * u}px;display:flex;flex-direction:column;
 justify-content:${shape === 'tall' ? 'center' : photo && !left ? 'flex-end' : 'center'};align-items:${left ? 'flex-start' : 'center'};text-align:${left ? 'left' : 'center'};gap:${2.4 * u}px;
 ${shape === 'wide' ? `right:${spec.badge && logo ? 40 : spec.badge || logo ? 32 : 20}%;` : ''}}
.logo{position:absolute;${shape === 'wide' ? `right:${6 * u}px;top:50%;transform:translateY(-50%);max-height:${44 * u}px;max-width:${30 * u}px` : `left:${6 * u}px;top:${5 * u}px;max-height:${9 * u}px;max-width:${30 * u}px`};object-fit:contain}
h1{font-weight:${thumb ? 900 : 800};line-height:1.05;letter-spacing:-.01em;max-width:100%;
 ${thumb ? `text-transform:uppercase;text-shadow:0 ${0.5 * u}px ${1.2 * u}px rgba(0,0,0,.45);-webkit-text-stroke:${0.12 * u}px rgba(0,0,0,.35)` : ''}}
h1 em{font-style:normal;color:${accent}}
.sub{font-weight:500;opacity:.92;max-width:${left ? '92%' : '100%'};line-height:1.25}
ul{list-style:none;display:flex;flex-direction:column;gap:${1.4 * u}px;align-items:${left ? 'flex-start' : 'center'}}
li{font-weight:600;display:flex;align-items:center;gap:${1.6 * u}px;line-height:1.2}
li::before{content:"";flex:none;width:${2.2 * u}px;height:${2.2 * u}px;border-radius:50%;background:${accent}}
.cta{display:inline-block;background:${accent};color:${onAccent};font-weight:800;border-radius:${10 * u}px;padding:${1.6 * u}px ${4.4 * u}px;margin-top:${1.2 * u}px;white-space:nowrap}
.badge{position:absolute;right:${6 * u}px;top:${5 * u}px;background:${accent};color:${onAccent};font-weight:900;border-radius:${3 * u}px;
 padding:${1.4 * u}px ${2.8 * u}px;transform:rotate(4deg);font-size:${(shape === 'wide' ? 9 : 5) * u}px;box-shadow:0 ${0.6 * u}px ${2 * u}px rgba(0,0,0,.3);white-space:nowrap}
${shape === 'wide' && spec.badge ? `.badge{right:${(logo ? 40 : 8) * u}px;top:50%;transform:translateY(-50%) rotate(4deg);font-size:${10 * u}px}` : ''}
${shape === 'land' && spec.badge ? `.badge{top:auto;bottom:${6 * u}px}` : ''}
</style></head><body>
${photo ? '<div class="photo"></div><div class="shade"></div>' : '<div class="deco d1"></div><div class="deco d2"></div>'}
${logo ? `<img class="logo" src="${esc(logo)}" alt="">` : ''}
${spec.badge ? `<div class="badge">${esc(spec.badge)}</div>` : ''}
<div class="wrap" id="wrap">
 <h1 data-fit="${hMax}" data-min="4">${highlight(spec.headline)}</h1>
 ${spec.sub ? `<div class="sub" data-fit="${shape === 'wide' ? 9 : 4.6}" data-min="2.4">${esc(spec.sub)}</div>` : ''}
 ${pts.length ? `<ul data-fit="3.8" data-min="2.2">${pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
 ${spec.cta ? `<div class="cta" data-fit="${shape === 'wide' ? 7 : 4}" data-min="2.2">${esc(spec.cta)}</div>` : ''}
</div>
${photo ? '' : '<div class="bar"></div>'}
<script>
(async () => {
  const U = ${shape === 'tall' ? u * 1.3 : u};
  const wrap = document.getElementById('wrap');
  const items = [...document.querySelectorAll('[data-fit]')];
  items.forEach(el => el.style.fontSize = (+el.dataset.fit * U) + 'px');
  try { await document.fonts.ready; } catch {}
  await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  const over = () => wrap.scrollHeight > wrap.clientHeight + 1 || wrap.scrollWidth > wrap.clientWidth + 1 || items.some(el => el.scrollWidth > el.clientWidth + 1);
  for (let i = 0; i < 80 && over(); i++) {
    let shrunk = false;
    for (const el of items) { const now = parseFloat(el.style.fontSize), min = +el.dataset.min * U; if (now > min) { el.style.fontSize = Math.max(min, now * 0.94) + 'px'; shrunk = true; } }
    if (!shrunk) break;
  }
  document.body.dataset.fits = over() ? 'no' : 'yes';
  document.title = 'ready';
})();
</script></body></html>`;
}
// "Diwali offer *20% off*": words between stars are drawn in the accent colour.
const highlight = t => esc(t).replace(/\*([^*]{1,40})\*/g, '<em>$1</em>');

const safeName = s => String(s || '').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).trim() || 'design';

function createDesigns({ file, now = () => Date.now() }) {
  const empty = () => ({ n: 0, items: [] });
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { ...empty(), ...d, items: Array.isArray(d.items) ? d.items : [] }; } catch { return empty(); } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  return {
    list: () => load().items.slice(),
    add(g) {
      const d = load();
      const item = { id: 'G' + (++d.n), size: g.size, topic: clip(g.topic, 160), style: clip(g.style, 120), spec: g.spec, photo: g.photo || '', file: g.file || '', from: g.from || '', at: now() };
      d.items.push(item);
      d.items = d.items.slice(-MAX_ITEMS);
      save(d);
      return item;
    },
    find(ref) {
      const l = load().items;
      const r = String(ref || '').trim().toLowerCase().replace(/^the /, '');
      if (!l.length) return null;
      if (!r || /^(that|it|this|last|the last one|latest|the image|the design|the picture|the banner|the thumbnail|the poster)$/.test(r)) return l[l.length - 1];
      return l.find(g => g.id.toLowerCase() === r) || l.slice().reverse().find(g => g.topic.toLowerCase().includes(r)) || null;
    },
    remove(id) { const d = load(); const n = d.items.length; d.items = d.items.filter(g => g.id !== id); save(d); return d.items.length < n; }
  };
}

// The design_* actions. deps: store, think(prompt) → text, render(html, w, h, file) → draws the PNG,
//   dir (Documents\Jarvis\designs), copyImage(file) to the clipboard, openPath(file), photoOf(ref) → a picture file
//   of his (D2 from the file clerk, or a path), brand() → { colors: ['#…'], logo: 'file' }, facts(), name(), company(), today().
const PHOTO = /\.(jpe?g|png|webp|gif|bmp)$/i;
function createDesignActions({ store, think, render, dir, copyImage = () => {}, openPath = async () => {}, photoOf = () => { throw new Error('Ask me to find the photo first.'); }, brand = () => ({}), facts = () => '', name = () => 'sir', company = () => '', today = () => new Date().toISOString().slice(0, 10) }) {
  const fileUrl = f => f ? require('url').pathToFileURL(f).href : '';
  const brandNow = () => { const b = brand() || {}; return { colors: brandColors(Array.isArray(b.colors) ? b.colors.join(',') : b.colors), logo: b.logo && PHOTO.test(b.logo) && fs.existsSync(b.logo) ? b.logo : '' }; };
  const photoFile = ref => {
    if (!ref) return '';
    const f = photoOf(ref);
    const p = typeof f === 'string' ? f : f && f.path;
    if (!p || !PHOTO.test(p)) throw new Error(`${path.basename(p || String(ref))} isn't a photo I can use. A JPG or PNG works.`);
    return p;
  };
  async function draw({ size, topic, style = '', spec, photo = '', from = '' }) {
    const s = SIZES[size];
    fs.mkdirSync(dir, { recursive: true });
    let f = path.join(dir, `${today()} ${s.say} - ${safeName(topic)}.png`);
    for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( v\d+)?\.png$/, ` v${i}.png`);
    const b = brandNow();
    await render(html(spec, size, { logo: fileUrl(b.logo), photo: fileUrl(photo) }), s.w, s.h, f);
    if (!fs.existsSync(f)) throw new Error("I couldn't draw that just now.");
    const item = store.add({ size, topic, style, spec, photo, file: f, from });
    try { copyImage(f); } catch {}
    return item;
  }
  const words = sp => [sp.headline, sp.sub].filter(Boolean).join(' — ').replace(/\*/g, '');

  return {
    async make({ size = '', topic = '', style = '', photo = '' } = {}) {
      topic = String(topic || '').trim();
      if (!topic) throw new Error('What should the image be about?');
      const k = SIZES[size] ? size : sizeOf(`${size} ${topic}`);
      const pic = photoFile(photo);
      const b = brandNow();
      const spec = cleanSpec(await think(prompt({ size: k, topic, style, name: name(), company: company(), facts: facts(), brand: b.colors, photo: !!pic })), { brand: b.colors, topic });
      const g = await draw({ size: k, topic, style, spec, photo: pic });
      return `The ${SIZES[k].say} is ready as ${g.id}, ${SIZES[k].w} by ${SIZES[k].h}, and on your clipboard: “${clip(words(spec), 100)}”.${/\[[a-z ]{2,20}\]/i.test(JSON.stringify(spec)) ? ' Say what goes in the square brackets and I’ll redo it.' : ''}`;
    },
    async change({ ref = '', how = '', size = '', photo = '' } = {}) {
      const base = store.find(ref);
      if (!base) throw new Error(`${ref || 'That'} isn't an image I made for you.`);
      const k = SIZES[size] ? size : size ? sizeOf(size) : (how && /\b(story|status|thumbnail|banner|cover|poster|header|portrait|square|instagram|linkedin|facebook)\b/i.test(how) ? sizeOf(how) : base.size);
      const pic = photo ? photoFile(photo) : /\b(no|without|remove) (the )?photo\b/i.test(how) ? '' : base.photo;
      const b = brandNow();
      const onlySize = !how || /^(as |make it |same (thing |one )?(as |for )?(a |an )?)?(an? )?(instagram|story|status|whatsapp status|youtube thumbnail|thumbnail|banner|cover|poster|header|portrait|square)( size| version)?$/i.test(how.trim());
      const spec = onlySize ? base.spec : cleanSpec(await think(prompt({ size: k, topic: base.topic, style: base.style, how, base: base.spec, name: name(), company: company(), facts: facts(), brand: b.colors, photo: !!pic })), { brand: b.colors, topic: base.topic });
      const g = await draw({ size: k, topic: base.topic, style: base.style, spec, photo: pic, from: base.id });
      return `New version ${g.id} is ready${k !== base.size ? ` as a ${SIZES[k].say}` : ''} and on your clipboard.`;
    },
    async open({ ref = '' } = {}) {
      const g = store.find(ref);
      if (!g) throw new Error(`${ref || 'That'} isn't an image I made for you.`);
      if (!g.file || !fs.existsSync(g.file)) throw new Error(`${g.id}'s picture isn't there any more.`);
      try { copyImage(g.file); } catch {}
      await openPath(g.file);
      return `${g.id} is open and on your clipboard.`;
    },
    list() {
      const l = store.list().slice(-5).reverse();
      if (!l.length) return 'No images yet. Say "make an Instagram post image for our Diwali offer".';
      return 'Lately: ' + l.map(g => `${g.id}, ${(SIZES[g.size] || {}).say || g.size} about ${clip(g.topic, 50)}`).join('; ') + '.';
    },
    context: () => store.list().slice(-6).map(g => `${g.id} · ${(SIZES[g.size] || {}).say || g.size} · ${clip(g.topic, 60)} · "${clip(words(g.spec || {}), 80)}"`).join('\n')
  };
}

module.exports = { SIZES, sizeOf, prompt, cleanSpec, html, contrast, readable, brandColors, shade, createDesigns, createDesignActions };
