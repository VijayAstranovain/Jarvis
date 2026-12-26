// He remembers everything (24 Dec: "he is like a brother to me, he should remember everything"). Every conversation is
// kept on this PC, encrypted with Vijay's Windows sign-in, and never trimmed. When he speaks, what they said about it
// before comes back by itself, whether that was yesterday or last year; each day also gets a short diary line.
// Passwords, codes and card numbers are left out. Pure file and text work: the brain and the lock (enc/dec) are given.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const hideSecrets = s => String(s ?? '')
  .replace(/\b(?:\d[ -]?){13,19}\b/g, '[number left out]')
  .replace(/\b(password|passcode|pass ?word|pin|otp|cvv|secret key|api key|token|(?:login|verification|security) code)\b(\s+(?:for|of|to)\s+(?:my\s+|the\s+)?[\w.]+)?(\s*(?:is|was|:|=|to)\s*)\S+/gi, '$1$2$3[left out]')
  .replace(/\b(?:sk|gsk|ghp|gho|github_pat|xox[a-z]|AIza)[-_A-Za-z0-9]{12,}/g, '[key left out]');

const STOP = new Set(('the and for are was were you your his her him she they them that this these those with from have has had what when where which who whom why how did does do done not but can could would should will shall may might must about into over then than there here some any all out our its it is me my mine we us i a an of in on at to so if or as be been by no yes ok okay sir jarvis please tell say said told talk talked discuss discussed remember conversation earlier before again last time thing things just now today yesterday week month year ago day morning evening night let get got go going want need like know').split(' '));
const stem = w => w.length > 4 ? w.replace(/(?:ings?|ies|ied|ed|es|s)$/, '').replace(/(.)\1$/, '$1') || w : w;
const tokens = s => (String(s || '').toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu) || []).filter(w => !STOP.has(w)).map(stem);

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, couple: 2 };
// "yesterday", "last week", "on Monday", "in October", "3 days ago", "on 12 December" → { from, to, words } or null.
function when(text, nowMs) {
  const t = String(text || '').toLowerCase(), n = new Date(nowMs), at = d => new Date(n.getFullYear(), n.getMonth(), n.getDate() + d).getTime();
  const span = (from, to, m) => ({ from, to, words: m });
  let m;
  if ((m = t.match(/\bday before yesterday\b/))) return span(at(-2), at(-1), m[0]);
  if ((m = t.match(/\b(yesterday|last night)\b/))) return span(at(-1), at(0) + (m[1] === 'last night' ? 5 * 3600000 : 0), m[0]);
  if ((m = t.match(/\b(\d+|an?|one|two|three|four|five|six|seven|couple of) (day|week|month|year)s? (?:ago|back)\b/))) {
    const k = Number(m[1]) || NUM[m[1].split(' ')[0]] || 1, u = m[2];
    if (u === 'day') return span(at(-k), at(-k + 1), m[0]);
    if (u === 'week') return span(at(-7 * k - 3), at(-7 * k + 4), m[0]);
    if (u === 'month') return span(at(-30 * k - 15), at(-30 * k + 15), m[0]);
    return span(at(-365 * k - 90), at(-365 * k + 90), m[0]);
  }
  if ((m = t.match(/\b(?:last|past|previous) week\b/))) return span(at(-n.getDay() - 7), at(-n.getDay() + 1), m[0]);
  if ((m = t.match(/\bthis week\b/))) return span(at(-n.getDay()), at(1), m[0]);
  if ((m = t.match(/\b(?:last|previous) month\b/))) return span(new Date(n.getFullYear(), n.getMonth() - 1, 1).getTime(), new Date(n.getFullYear(), n.getMonth(), 1).getTime(), m[0]);
  if ((m = t.match(/\blast year\b/))) return span(new Date(n.getFullYear() - 1, 0, 1).getTime(), new Date(n.getFullYear(), 0, 1).getTime(), m[0]);
  const mon = `(${MONTHS.map(x => x.slice(0, 3) + '(?:' + x.slice(3) + ')?').join('|')})`;
  const mi = s => MONTHS.findIndex(x => x.startsWith(s.slice(0, 3)));
  const past = (mo, d) => { let y = n.getFullYear(); if (new Date(y, mo, d).getTime() > nowMs) y--; return y; };
  if ((m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${mon}\\b`))) || (m = t.match(new RegExp(`\\b${mon} (\\d{1,2})(?:st|nd|rd|th)?\\b`)))) {
    const day = Number(/^\d/.test(m[1]) ? m[1] : m[2]), mo = mi(/^\d/.test(m[1]) ? m[2] : m[1]), y = past(mo, day);
    return span(new Date(y, mo, day).getTime(), new Date(y, mo, day + 1).getTime(), m[0]);
  }
  if ((m = t.match(new RegExp(`\\b(?:in|during|back in|last) ${mon}\\b`)))) { const mo = mi(m[1]), y = past(mo, 1); return span(new Date(y, mo, 1).getTime(), new Date(y, mo + 1, 1).getTime(), m[0]); }
  if ((m = t.match(new RegExp(`\\b(?:on|last) (${DAYS.join('|')})\\b`)))) { const back = ((n.getDay() - DAYS.indexOf(m[1]) + 6) % 7) + 1; return span(at(-back), at(-back + 1), m[0]); }
  if ((m = t.match(/\b(?:earlier today|this morning|this afternoon|today)\b/))) return span(at(0), nowMs + 1, m[0]);
  return null;
}
const ASKS = /\b(remember|recall|remind me what|what did (?:i|we|you)|did (?:i|we|you) (?:ever |already )?(?:tell|say|talk|discuss|decide|mention)|(?:i|we|you) (?:told|said|talked|discussed|decided|mentioned|spoke|promised)|last time|the other day|earlier|before|previous(?:ly)?)\b/i;
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayName = (t, nowMs) => {
  const gap = Math.round((new Date(dayKey(nowMs) + 'T12:00').getTime() - new Date(dayKey(t) + 'T12:00').getTime()) / 86400000);
  const d = new Date(t);
  return gap === 0 ? 'today' : gap === 1 ? 'yesterday' : `${gap < 7 ? DAYS[d.getDay()].replace(/^./, c => c.toUpperCase()) + ' ' : ''}${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3).replace(/^./, c => c.toUpperCase())}${d.getFullYear() === new Date(nowMs).getFullYear() ? '' : ' ' + d.getFullYear()}`;
};
const clock = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function createLife({ dir, enc = s => s, dec = s => s, now = () => Date.now(), log = () => {}, name = () => 'sir' }) {
  const file = path.join(dir, 'life.log'), dayFile = path.join(dir, 'life-days.log');
  const read = f => { let raw = ''; try { raw = fs.readFileSync(f, 'utf8'); } catch { return []; } let bad = 0; const l = raw.split('\n').filter(Boolean).map(x => { try { return JSON.parse(dec(x)); } catch { bad++; return null; } }).filter(Boolean); if (bad) log(`memory: ${bad} line(s) could not be read`); return l; };
  const line = o => enc(JSON.stringify(o)) + '\n';
  const rewrite = (f, l) => { const tmp = f + '.tmp'; fs.writeFileSync(tmp, l.map(line).join('')); fs.renameSync(tmp, f); };
  let all = null, days = null;   // { t, r: 'user' | 'jarvis', x: text, w: who, when not Vijay }
    let idx = new Map();   // word → the lines it is in, so twenty years of talk is searched in a blink
  const index = (e, i) => { for (const w of new Set(tokens(e.x))) { const p = idx.get(w); if (p) p.push(i); else idx.set(w, [i]); } };
  const reindex = () => { idx = new Map(); all.forEach(index); return all; };
  const load = () => all || (all = read(file), reindex());
  const loadDays = () => days || (days = read(dayFile));

  // Lines of the running conversation that are not kept yet are written down; each is marked, so never twice.
  function keep(history) {
    const fresh = (history || []).filter(h => h && !h.t && h.text);
    if (!fresh.length) return 0;
    load();
    const l = fresh.map(h => ({ t: h.t = now(), r: h.role === 'user' ? 'user' : 'jarvis', x: clip(hideSecrets(h.text), 1500), ...(h.who ? { w: h.who } : {}) }));
    try { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(file, l.map(line).join('')); } catch (e) { fresh.forEach(h => { delete h.t; }); log('memory: could not write: ' + e.message); return 0; }
    for (const e of l) { index(e, all.length); all.push(e); }
    return l.length;
  }

  const say = e => `${e.r === 'user' ? (e.w || name()) : 'You'}: ${clip(e.x, 320)}`;
  // The pieces of earlier talk that fit, oldest first. before: leave out what is still in the running conversation.
  function find(about, { max = 6, before = Infinity, span = when(about, now()) } = {}) {
    const l = load(), q = [...new Set(tokens(span ? String(about).toLowerCase().replace(span.words, ' ') : about))];
    const inside = e => e.t < before && (!span || (e.t >= span.from && e.t < span.to));
    let picked;
    if (!q.length) {
      if (!span) return [];
      const mine = []; l.forEach((e, i) => { if (e.r === 'user' && inside(e)) mine.push(i); });
      const step = Math.max(1, mine.length / (max * 2));   // a whole day: spread over it
      picked = []; for (let k = 0; k < mine.length && picked.length < max * 2; k += step) picked.push(mine[Math.floor(k)]);
    } else {
      const idf = w => Math.log(1 + l.length / (1 + (idx.get(w) || []).length));
      const total = q.reduce((a, w) => a + idf(w), 0) || 1, hits = new Map();
      // The line and the one answering it count together: he asks, Jarvis answers with the words.
      for (const w of q) {
        const v = idf(w), own = idx.get(w) || [], got = new Map(own.map(i => [i, v]));
        for (const i of own) if (i > 0 && !got.has(i - 1)) got.set(i - 1, v * 0.6);
        for (const [i, x] of got) hits.set(i, (hits.get(i) || 0) + x);
      }
      const least = span || ASKS.test(about) ? 0.2 : 0.34, scored = [];
      for (const [i, x] of hits) if (x / total >= least && inside(l[i])) scored.push({ i, s: x / total * (l[i].r === 'user' ? 1.15 : 1) + 0.12 * Math.exp(-(now() - l[i].t) / (30 * 86400000)) });
      scored.sort((a, b) => b.s - a.s);
      picked = [];
      for (const x of scored) { if (picked.length >= max) break; if (!picked.some(p => Math.abs(p - x.i) <= 1)) picked.push(x.i); }
    }
    const out = new Set();
    for (const i of picked) { out.add(i); const n = l[i].r === 'user' ? i + 1 : i - 1; if (l[n] && inside(l[n]) && Math.abs(l[n].t - l[i].t) < 10 * 60000) out.add(n); }
    return [...out].sort((a, b) => a - b).map(i => l[i]);
  }
  function write(entries, limit = 5000) {
    let last = '', out = [];
    for (const e of entries) { const d = dayName(e.t, now()); if (d !== last) { out.push(`[${d}, ${clock(e.t)}]`); last = d; } out.push(say(e)); }
    return clip2(out.join('\n'), limit);
  }
  const clip2 = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;

  // What goes to the brain with every sentence: the last days in a line each, and earlier talk about this subject.
  function context(text, { history = [] } = {}) {
    const first = history.slice(-24).find(h => h && h.t), before = first ? first.t : Infinity;
    const span = when(text, now()), found = find(text, { before, span }), t = now(), parts = [];
    const recent = loadDays().filter(d => span ? d.t >= span.from && d.t < span.to : t - d.t < 8 * 86400000).slice(-10);
    if (recent.length) parts.push(`Your diary:\n${recent.map(d => `- ${dayName(d.t, t)}: ${d.x}`).join('\n')}`);
    if (found.length) parts.push(`Earlier conversations that may matter here:\n${write(found)}`);
    if (!parts.length && (span || ASKS.test(text)) && !(history.length > 2)) parts.push('(nothing found about this in your earlier conversations: say so honestly, never make a memory up)');
    return parts.join('\n');
  }

  return {
    keep, find, context,
    // For a direct "what did we say about …", or a step in a longer task.
    recall(about, { max = 14 } = {}) {
      const span = when(about, now()), l = find(about, { max, span }), d = loadDays().filter(x => span ? x.t >= span.from && x.t < span.to : tokens(about).some(w => tokens(x.x).includes(w))).slice(-12);
      return [d.map(x => `${dayName(x.t, now())}: ${x.x}`).join('\n'), write(l, 9000)].filter(Boolean).join('\n\n');
    },
    // Days that are over and have no diary line yet, oldest first.
    undigested(max = 3) {
      const have = new Set(loadDays().map(d => d.d)), today = dayKey(now()), by = new Map();
      for (const e of load()) { const d = dayKey(e.t); if (d !== today && !have.has(d)) by.set(d, (by.get(d) || []).concat(e)); }
      return [...by].slice(0, max).map(([d, l]) => ({ d, t: l[0].t, text: clip2(l.map(e => `${clock(e.t)} ${say(e)}`).join('\n'), 24000) }));
    },
    addDay({ d, t }, text) { loadDays(); const e = { d, t, x: clip(hideSecrets(text), 700) }; fs.appendFileSync(dayFile, line(e)); days.push(e); days.sort((a, b) => a.t - b.t); },
    // "Forget what I said about …": gone from the conversations and the diary of those days. Returns how many lines.
    forget(about) {
      const span = when(about, now()), q = [...new Set(tokens(span ? String(about).toLowerCase().replace(span.words, ' ') : about))];
      if (!q.length && !span) return 0;
      const hit = e => (!span || (e.t >= span.from && e.t < span.to)) && q.every(w => tokens(e.x).includes(w));
      const l = load(), gone = l.filter(hit); if (!gone.length && !loadDays().some(hit)) return 0;
      all = l.filter(e => !hit(e)); days = loadDays().filter(e => !hit(e)); reindex();
      rewrite(file, all); rewrite(dayFile, days);
      return gone.length || 1;
    },
    dump: () => ({ lines: load(), days: loadDays() }),
    // A copy from another PC comes back: what is not here yet is added, in its place in time.
    merge(o) {
      const id = e => `${e.t}|${e.r}|${e.x}`, have = new Set(load().map(id)), add = (o.lines || []).filter(e => e && e.t && e.x && !have.has(id(e)));
      all = load().concat(add).sort((a, b) => a.t - b.t);
      reindex(); const hd = new Set(loadDays().map(d => d.d)); days = loadDays().concat((o.days || []).filter(d => d && d.d && !hd.has(d.d))).sort((a, b) => a.t - b.t);
      rewrite(file, all); rewrite(dayFile, days); return add.length;
    },
    clear() { all = []; days = []; reindex(); for (const f of [file, dayFile]) try { fs.rmSync(f, { force: true }); } catch {} },
    stats: () => { const l = load(); return { lines: l.length, days: new Set(l.map(e => dayKey(e.t))).size, since: l.length ? l[0].t : 0 }; }
  };
}

// The facts he knows, the ones that fit what was said first in line; all of them are kept, not all are sent each time.
function pickFacts(facts, text, max = 45) {
  if (facts.length <= max) return facts;
  const q = new Set(tokens(text)), keep = new Set();
  facts.map((f, i) => ({ i, n: tokens(f).filter(w => q.has(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n || b.i - a.i).slice(0, 20).forEach(x => keep.add(x.i));
  for (let i = 0; i < 10; i++) keep.add(i);   // who he is: told first
  for (let i = facts.length - 1; i >= 0 && keep.size < max; i--) keep.add(i);
  return [...keep].sort((a, b) => a - b).map(i => facts[i]);
}

// A finished day in a few lines, and the lasting things he said that were not written down at the time.
const digestPrompt = (name, day, facts) => `You are Jarvis, ${name}'s assistant and friend, writing your private diary about ${day.d}.
Below is everything the two of you said that day. Reply with JSON only:
{"diary": "two to four short sentences: what he worked on, what was decided, what was promised or left open, people named, how he seemed if he said so", "facts": ["a lasting fact HE stated about himself, his people, his work or what he likes, in a few words"]}
Only what is in the text. No passwords, codes or numbers of cards and accounts. At most 5 facts, none that you already know:
${facts.slice(-60).map(f => '- ' + f).join('\n') || '- (nothing yet)'}

${day.text}`;

module.exports = { createLife, when, tokens, hideSecrets, pickFacts, digestPrompt, dayName };
