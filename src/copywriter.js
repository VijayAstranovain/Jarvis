// Copywriter (#30): posts, ad copy, brochures, website text and more, written in Vijay's own style.
// - "Write an Instagram post about our Diwali offer", "ad copy for RankPulse for clinics", "brochure text for Sri Homes
//   villas", "home page text for astranova.in", "five taglines for Astra Connect".
// - Written with his style profile and what he wrote in Like me (#84), and the facts in his support notes (#29):
//   prices, services, hours. Nothing is invented: a fact he hasn't given becomes a [placeholder] to fill in.
// - Each piece gets a number (P1, P2 …), is saved in Documents\Jarvis\copy as a text file and put on the clipboard.
//   "Make P1 shorter", "in Telugu", "more formal" writes a new version. "Post P1 on Facebook" goes through the social
//   media manager (#14), so it still asks first. Nothing is posted or sent by itself.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const MAX_PIECES = 120;

// What each kind of copy is, and how it should come out.
const KINDS = {
  post: { say: 'post', how: 'One social media post ready to paste: a hook in the first line, 2 to 5 short lines, a clear next step, then at most 5 relevant hashtags. Fit the platform (LinkedIn: professional, no emoji walls; Instagram: warm, a few emoji; Facebook: friendly; X: under 270 characters).' },
  ad: { say: 'ad copy', how: 'Ad copy in plain text sections: "Headlines:" 5 options of at most 30 characters each; "Descriptions:" 3 options of at most 90 characters each; "Primary text:" 2 options of 2 to 3 sentences; "Call to action:" one button label.' },
  brochure: { say: 'brochure text', how: 'Brochure text in sections: a headline and a one-line promise, a short intro, 3 to 5 benefit blocks (a bold-style title line and 1 to 2 sentences each), "Why us", a call to action, and a contact block using [phone], [email], [address] placeholders unless the facts give them.' },
  website: { say: 'website text', how: 'Website page text in sections: "Hero:" a headline under 10 words and a subline; "Sections:" 3 to 4 sections with a heading and 2 to 3 sentences each; "Call to action:" button text; "SEO title:" under 60 characters; "Meta description:" under 155 characters.' },
  caption: { say: 'captions', how: '5 short caption options, one per line, each under 150 characters, with a few fitting hashtags after the last one.' },
  tagline: { say: 'taglines', how: '8 tagline options, one per line, each under 8 words, no hashtags.' },
  email: { say: 'email', how: 'A marketing email: "Subject:" 3 options under 50 characters, "Preview:" one line, then the body: greeting, 3 short paragraphs, one clear call to action, his sign-off.' },
  script: { say: 'video script', how: 'A short video script for a 30 to 60 second reel: a hook in the first 3 seconds, then numbered scenes with what is said and what is shown, and an ending call to action.' }
};

// His words -> a kind and a platform. "linkedin post" -> post / linkedin; "google ad" -> ad / google.
function kindOf(text = '') {
  const t = String(text).toLowerCase();
  const platform = (t.match(/\b(instagram|insta|facebook|fb|linkedin|twitter|x|youtube|whatsapp|google|meta)\b/) || [])[1] || '';
  const p = { insta: 'instagram', fb: 'facebook', meta: 'facebook', x: 'x', twitter: 'x' }[platform] || platform;
  let kind = 'post';
  if (/\b(ad|ads|advert|advertisement|ad copy|campaign)\b/.test(t)) kind = 'ad';
  else if (/\b(brochure|flyer|pamphlet|leaflet|catalogue|catalog)\b/.test(t)) kind = 'brochure';
  else if (/\b(website|web ?site|landing page|home ?page|about (us )?page|web page|page text|site text)\b/.test(t)) kind = 'website';
  else if (/\b(tagline|taglines|slogan|slogans|punch ?line)\b/.test(t)) kind = 'tagline';
  else if (/\b(caption|captions)\b/.test(t)) kind = 'caption';
  else if (/\b(email|e-mail|mail|newsletter|mailer)\b/.test(t) && !/\bpost\b/.test(t)) kind = 'email';
  else if (/\b(script|reel|short|video)\b/.test(t) && !/\bpost\b/.test(t)) kind = 'script';
  return { kind, platform: p };
}

function prompt({ kind = 'post', topic = '', platform = '', audience = '', language = '', length = '', name = 'sir', company = '', twin = '', facts = '', base = '', how = '' }) {
  const k = KINDS[kind] || KINDS.post;
  return [
    `You are ${name}'s copywriter${company ? ` at ${company}` : ''}. Write ${k.say}${platform ? ` for ${platform}` : ''}${topic ? ` about: ${topic}` : ''}.`,
    audience ? `For: ${audience}.` : '',
    k.how,
    length ? `Length: ${length}.` : '',
    language ? `Write it in ${language}.` : 'Write it in English unless the topic says otherwise.',
    'Rules: write as him, in his voice and style below; use only the facts given here, never invent prices, numbers, awards, client names, dates or guarantees; where a fact is needed and not given, write a placeholder in square brackets like [price] or [phone]. Plain text, no markdown symbols like ** or #, no notes to me before or after the copy.',
    twin ? `\n${twin}` : '',
    facts ? `\nFacts about his business you may use:\n${clip(facts, 3000)}` : '',
    base ? `\nRewrite this earlier version${how ? `: ${how}` : ''}. Keep what works.\n---\n${clip(base, 4000)}\n---` : ''
  ].filter(Boolean).join('\n');
}

// The brain's text -> clean copy: fences, "Here is …" openers and markdown bold dropped.
function clean(text) {
  let t = String(text || '').replace(/\r/g, '').trim();
  t = t.replace(/^```[a-z]*\n?|\n?```$/g, '').trim();
  t = t.replace(/^(sure|certainly|of course|okay|ok)[,!.]?\s*/i, '');
  t = t.replace(/^here(?:'s| is| are)\b[^\n]*:\s*\n+/i, '');
  t = t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');
  return t.trim();
}

const safeName = s => String(s || '').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'copy';

function createCopy({ file, now = () => Date.now() }) {
  const empty = () => ({ n: 0, pieces: [] });
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { ...empty(), ...d, pieces: Array.isArray(d.pieces) ? d.pieces : [] }; } catch { return empty(); } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  return {
    list: () => load().pieces.slice(),
    add(p) {
      const d = load();
      const piece = { id: 'P' + (++d.n), kind: p.kind, platform: p.platform || '', topic: clip(p.topic, 160), text: p.text, file: p.file || '', from: p.from || '', at: now() };
      d.pieces.push(piece);
      d.pieces = d.pieces.slice(-MAX_PIECES);
      save(d);
      return piece;
    },
    find(ref) {
      const l = load().pieces;
      const r = String(ref || '').trim().toLowerCase().replace(/^(the )?/, '');
      if (!l.length) return null;
      if (!r || /^(that|it|this|last|the last one|latest|the post|the copy|the ad)$/.test(r)) return l[l.length - 1];
      return l.find(p => p.id.toLowerCase() === r) || l.slice().reverse().find(p => p.topic.toLowerCase().includes(r)) || null;
    },
    remove(id) { const d = load(); const n = d.pieces.length; d.pieces = d.pieces.filter(p => p.id !== id); save(d); return d.pieces.length < n; }
  };
}

// The copy_* actions. deps: store, think(prompt) → text, dir (Documents\Jarvis\copy), copy(text) to the clipboard,
//   openPath(file), twin() his style and about, facts() his support notes, name(), company(), today() 'YYYY-MM-DD'.
function createCopyActions({ store, think, dir, copy = () => {}, openPath = async () => {}, twin = () => '', facts = () => '', name = () => 'sir', company = () => '', today = () => new Date().toISOString().slice(0, 10) }) {
  function keep({ kind, platform, topic, text, from = '' }) {
    fs.mkdirSync(dir, { recursive: true });
    let f = path.join(dir, `${today()} ${KINDS[kind] ? KINDS[kind].say : kind} - ${safeName(topic)}.txt`);
    for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( v\d+)?\.txt$/, ` v${i}.txt`);
    fs.writeFileSync(f, text.replace(/\n/g, '\r\n') + '\r\n');
    const piece = store.add({ kind, platform, topic, text, file: f, from });
    try { copy(text); } catch {}
    return piece;
  }
  const first = t => clip(String(t).split('\n').find(l => l.trim() && !/^(headlines?|subject|hero|caption|taglines?)\s*:?\s*$/i.test(l.trim())) || '', 110);
  const label = p => `${p.platform ? p.platform.charAt(0).toUpperCase() + p.platform.slice(1) + ' ' : ''}${KINDS[p.kind] ? KINDS[p.kind].say : p.kind}`;

  return {
    async write({ kind = '', topic = '', platform = '', audience = '', language = '', length = '' } = {}) {
      topic = String(topic || '').trim();
      if (!topic) throw new Error('What should it be about?');
      const guess = kindOf(`${kind} ${platform}`);
      const k = KINDS[kind] ? kind : guess.kind;
      const p = String(platform || guess.platform || '').toLowerCase();
      const text = clean(await think(prompt({ kind: k, topic, platform: p, audience, language, length, name: name(), company: company(), twin: twin(), facts: facts() })));
      if (!text) throw new Error("I couldn't write that just now. Try again in a moment.");
      const piece = keep({ kind: k, platform: p, topic, text });
      return `The ${label(piece)} is on your clipboard and saved as ${piece.id}. It starts: “${first(text)}”${/\[[a-z ]{2,20}\]/i.test(text) ? ' Fill in the bits in square brackets.' : ''}`;
    },
    async revise({ ref = '', how = '' } = {}) {
      const base = store.find(ref);
      if (!base) throw new Error(`${ref || 'That'} isn't something I wrote for you.`);
      const text = clean(await think(prompt({ kind: base.kind, topic: base.topic, platform: base.platform, how: how || 'make it better', base: base.text, name: name(), company: company(), twin: twin(), facts: facts() })));
      if (!text) throw new Error("I couldn't rewrite that just now.");
      const piece = keep({ kind: base.kind, platform: base.platform, topic: base.topic, text, from: base.id });
      return `New version ${piece.id} is on your clipboard. It starts: “${first(text)}”`;
    },
    async open({ ref = '' } = {}) {
      const p = store.find(ref);
      if (!p) throw new Error(`${ref || 'That'} isn't something I wrote for you.`);
      try { copy(p.text); } catch {}
      if (p.file && fs.existsSync(p.file)) await openPath(p.file);
      return `${p.id} is open and on your clipboard.`;
    },
    list() {
      const l = store.list().slice(-5).reverse();
      if (!l.length) return 'Nothing written yet. Say "write an Instagram post about our Diwali offer".';
      return 'Lately: ' + l.map(p => `${p.id}, ${label(p)} about ${clip(p.topic, 50)}`).join('; ') + '.';
    },
    // For the brain: what he has, by ref.
    context: () => store.list().slice(-6).map(p => `${p.id} · ${label(p)} · ${clip(p.topic, 60)} · "${clip(p.text, 90)}"`).join('\n')
  };
}

// "Post P1 on Facebook" -> the social media manager's own post action (which always asks first), with the full text.
function expand(list, store) {
  return (list || []).map(a => {
    if (!a || a.type !== 'copy_post' || !store) return a;
    const p = store.find(a.ref);
    return p ? { type: 'social_post', platform: a.platform || 'facebook', text: p.text, when: a.when || 'now' } : a;
  });
}

module.exports = { createCopy, createCopyActions, kindOf, prompt, clean, expand, KINDS };
