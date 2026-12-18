// Document and contract reader (#34): reads an agreement, NDA, quote, lease or terms and flags the clauses worth a
// second look. Not legal advice: it says so every time, and big things go to a lawyer.
// - "Check the contract D2", "read the Acme agreement", "what's risky in the rental agreement in my downloads".
//   PDF, Word or text, read on this PC (src/doctext.js). Scanned pictures can't be read; he is told so.
// - The clause flags come from fixed rules (renews by itself, long notice, you pay their losses, unlimited liability,
//   penalties and interest, non-compete, exclusivity, giving away your work's rights, they can change terms, lock-in,
//   non-refundable money, slow payment, price rises, personal guarantee, where disputes go), so the same document
//   always gets the same flags, each with the exact words, the clause number, why it matters and what to ask for.
// - The brain adds a one-line "what this is" and the key facts; anything extra it flags must quote the document word
//   for word, or it is dropped. A report (R1, R2 …) is saved in Documents\Jarvis\contracts and opened.
// - "What's the notice period in R1?" is answered from the document's own words. Reads only; nothing is signed or sent.
const fs = require('fs');
const path = require('path');
const doctext = require('./doctext');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NOT_ADVICE = 'This is not legal advice. For anything big, ask a lawyer before you sign.';

// --- clauses -----------------------------------------------------------------------------------------
// Numbered headings ("12.", "12.3", "Clause 7", "Section 4", "Article 2") start a clause; otherwise paragraphs.
const HEAD = /^\s*(?:(?:clause|section|article)\s+)?(\d{1,2}(?:\.\d{1,2}){0,2})[.):]?\s+(?=\S)/i;
function clauses(text) {
  const lines = String(text || '').split('\n');
  const out = [];
  let cur = null, para = 0;
  for (const l of lines) {
    const m = l.match(HEAD);
    if (m && !/^\s*\d{1,2}(\.\d+)?\s*(%|days?|months?|years?|lakhs?|crores?|rs|inr|₹)/i.test(l)) {
      // "1. Term" is a heading; "2.1 The Client shall pay …" is the clause itself.
      const rest = l.slice(m[0].length).trim();
      const head = rest.split(/\s+/).length <= 6 && !/[.;:]$/.test(rest) && !/\b(shall|will|may|must|is|are)\b/i.test(rest);
      cur = { ref: m[1], head: head ? rest : '', text: head ? '' : rest }; out.push(cur); continue;
    }
    if (!l.trim()) { if (cur && !cur.ref) cur = null; continue; }
    if (!cur) { cur = { ref: '', n: ++para, text: l.trim() }; out.push(cur); } else cur.text = (cur.text + ' ' + l.trim()).trim();
  }
  return out.filter(c => c.text.replace(/\s/g, '').length > 3);
}
const where = c => c.ref ? `clause ${c.ref}${c.head ? `, ${clip(c.head, 30)}` : ''}` : `paragraph ${c.n}`;

// --- the rules ---------------------------------------------------------------------------------------
// level: high = look at this first, medium = worth asking about, low = good to know.
const days = (n, unit) => Number(n) * (/month/i.test(unit) ? 30 : /year/i.test(unit) ? 365 : /week/i.test(unit) ? 7 : 1);
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, thirty: 30, sixty: 60, ninety: 90 };
const numOf = s => /^\d+$/.test(s) ? Number(s) : NUM_WORDS[String(s).toLowerCase()] || NaN;
const RULES = [
  { id: 'renew', level: 'high', title: 'Renews by itself', re: /\b(auto(?:matic(?:ally)?)?[- ]?renew\w*|renew\w*\s+automatically|shall\s+(?:be\s+)?(?:deemed\s+)?(?:to\s+be\s+)?renewed|deemed\s+(?:to\s+be\s+)?renewed)\b/i,
    why: 'It carries on, and you keep paying, unless you cancel in time.', ask: 'Renewal only when both sides agree in writing, or a reminder 30 days before it renews.' },
  { id: 'notice', level: 'medium', title: 'Long notice to leave', test: t => { for (const m of t.matchAll(/\b(\d{1,3}|one|two|three|four|six|twelve|thirty|sixty|ninety)\s*(?:\(\s*\w+\s*\)\s*)?(days?|weeks?|months?|years?)['’]?\s+(?:prior\s+|advance\s+)?(?:written\s+)?notice\b/gi)) { if (days(numOf(m[1]), m[2]) >= 60) return m[0]; } return ''; },
    why: 'You are tied in for a long time after you decide to stop.', ask: 'A 30-day notice period, the same for both sides.' },
  { id: 'terminate', level: 'high', title: 'They can end it any time', re: /\b(?:may|can|shall be entitled to|reserves? the right to)\s+(?:immediately\s+)?(?:terminate|cancel|end|suspend)\b[^.;]{0,90}\b(?:at any time|without (?:any )?(?:cause|reason|notice|liability)|(?:at|in) (?:its|their|his) (?:sole|absolute) discretion|for convenience|forthwith)\b/i,
    why: 'The other side can walk away or stop the work whenever they like.', ask: 'The same right for you, with notice, and payment for work already done.' },
  { id: 'indemnity', level: 'high', title: 'You pay their losses', re: /\b(?:shall|will|agrees? to|must)\s+(?:fully\s+)?(?:indemnify|hold\s+harmless|defend\s+and\s+indemnify)\b[^.;]{0,140}/i,
    why: 'If something goes wrong you may have to cover their costs, claims and legal fees.', ask: 'Only for losses you directly cause, with a cap, and the same promise from them.' },
  { id: 'unlimited', level: 'high', title: 'No limit on what you could owe', re: /\b(unlimited liability|liability\s+(?:shall|will)\s+(?:not|in no event)\s+be\s+limited|without\s+(?:any\s+)?limit(?:ation)?\s+(?:of|on|to)\s+(?:your|its|the\s+\w+'?s?)\s+liability)\b/i,
    why: 'A mistake could cost far more than the contract is worth.', ask: 'A cap, usually the fees paid in the last 12 months.' },
  { id: 'penalty', level: 'medium', title: 'Penalties or interest', re: /\b(liquidated damages|penalt(?:y|ies)\b[^.;]{0,60}|late (?:payment )?(?:fee|charge|interest)s?|interest\s+(?:at|@|of)\s+(?:the\s+rate\s+of\s+)?\d+(?:\.\d+)?\s*%[^.;]{0,30})/i,
    why: 'Delays or mistakes cost extra money.', ask: 'Lower amounts, a grace period, and the same terms if they pay you late.' },
  { id: 'noncompete', level: 'high', title: 'Limits who you can work with', re: /\b(non[- ]?compete|non[- ]?solicit\w*|shall\s+not,?\s+(?:directly\s+or\s+indirectly,?\s+)?(?:engage|compete|work\s+(?:for|with)|solicit|provide\s+(?:similar\s+)?services\s+to))\b[^.;]{0,120}/i,
    why: 'It can stop you taking other clients or work for a time.', ask: 'Only their direct competitors, in a named area, for at most 6 to 12 months.' },
  { id: 'exclusive', level: 'medium', title: 'Exclusive', re: /\b(exclusivity|on an exclusive basis|exclusive\s+(?:right|rights|licen[cs]e|supplier|provider|agreement|partner|dealer|distributor|agency))\b/i,
    why: 'You may not be allowed to do the same for anyone else.', ask: 'A short exclusive period tied to a minimum order, or no exclusivity.' },
  { id: 'ip', level: 'high', title: 'You give away the rights to your work', re: /\b(work\s+(?:made\s+)?for\s+hire|assigns?\s+(?:all|any|its)\s+(?:right|rights|intellectual)|all\s+(?:right,?\s+title\s+and\s+interest|intellectual\s+property(?:\s+rights)?)[^.;]{0,120}\b(?:vest|belong|assign\w*|transfer\w*|be\s+the\s+(?:sole\s+)?property)\b)/i,
    why: 'What you make (code, designs, content, tools you already had) may become theirs.', ask: 'Rights pass only after full payment, and your own tools and earlier work stay yours.' },
  { id: 'change', level: 'medium', title: 'They can change the terms', re: /\b((?:may|can|reserves?\s+the\s+right\s+to)\s+(?:amend|change|modify|vary|revise|update)\b[^.;]{0,80}\b(?:at any time|from time to time|without (?:prior )?notice|(?:sole|absolute) discretion|unilaterally))/i,
    why: 'What you agreed to today might not be what applies later.', ask: 'Changes only in writing signed by both sides.' },
  { id: 'lockin', level: 'medium', title: 'Lock-in period', re: /\block[- ]?in(?:\s+period)?\b[^.;]{0,80}/i,
    why: 'You may have to pay for the whole period even if you leave early.', ask: 'A shorter lock-in, or a way out if they don\'t deliver.' },
  { id: 'nonrefund', level: 'medium', title: 'Money you won\'t get back', re: /\b(non[- ]?refundable|shall\s+be\s+forfeited|forfeit\w*)\b[^.;]{0,80}/i,
    why: 'Advances or deposits may be kept even if the work doesn\'t happen.', ask: 'A refund of anything not yet used if they cancel or don\'t deliver.' },
  { id: 'slowpay', level: 'medium', title: 'Slow payment', test: t => { for (const m of t.matchAll(/\b(?:within|in|after)\s+(\d{2,3})\s*(?:\(\s*\w+\s*\)\s*)?days?\b[^.;]{0,60}/gi)) { if (Number(m[1]) >= 45 && /\b(pay|payment|invoice|paid|remit)/i.test(m[0] + t.slice(Math.max(0, m.index - 60), m.index))) return m[0]; } return ''; },
    why: 'You wait a long time for your money.', ask: 'Payment within 15 to 30 days of the invoice, or an advance.' },
  { id: 'priceup', level: 'low', title: 'Price goes up', re: /\b(?:(?:increase\w*|escalat\w*|revis\w*)\b[^.;]{0,50}\b(?:price|fees?|rent|charges?|rates?)|(?:price|fees?|rent|charges?|rates?)\b[^.;]{0,30}\b(?:increase\w*|escalat\w*|revis\w*))\b[^.;]{0,50}(?:\d+(?:\.\d+)?\s*%|every year|each year|annually|per annum)/i,
    why: 'What you pay rises over time.', ask: 'A fixed price for the term, or a smaller, capped increase.' },
  { id: 'guarantee', level: 'high', title: 'You are personally liable', re: /\b(personal(?:ly)?\s+(?:guarantee|guarantor|liable)|jointly\s+and\s+severally)\b/i,
    why: 'Your own money, not just the company\'s, could be at stake.', ask: 'Liability limited to the company only.' },
  { id: 'disputes', level: 'low', title: 'Where disputes go', re: /\b((?:exclusive\s+)?jurisdiction\s+of\s+(?:the\s+)?courts?\s+(?:at|in|of)\s+[A-Z][\w ]{2,30}|subject\s+to\s+(?:the\s+)?(?:exclusive\s+)?jurisdiction[^.;]{0,60}|arbitration\b[^.;]{0,80}|governed\s+by\s+the\s+laws?\s+of\s+[^.;]{3,40})/i,
    why: 'If there is a dispute, this decides where and how it is settled. Far away means more cost for you.', ask: 'Your own city\'s courts, or arbitration in your city.' }
];

// The rules over the clauses -> findings, one per rule (the first clause that matches), most serious first.
const ORDER = { high: 0, medium: 1, low: 2 };
function flag(text) {
  const cs = clauses(text);
  const out = [];
  for (const r of RULES) {
    for (const c of cs) {
      const hit = r.test ? r.test(c.text) : ((c.text.match(r.re) || [])[0] || '');
      if (hit) { out.push({ id: r.id, level: r.level, title: r.title, where: where(c), quote: clip(quoteAround(c.text, hit), 260), why: r.why, ask: r.ask }); break; }
    }
  }
  // Things that are missing matter too.
  const all = String(text);
  if (/\b(liable|liability|damages|indemn)/i.test(all) && !/\b(limitation of liability|limit(?:ed)? (?:of|to|on) (?:its|their|your|the)?\s*(?:total|aggregate)?\s*liability|aggregate liability|liabilit\w*[^.;]{0,60}\b(?:shall|will)\s+not\s+exceed|liabilit\w*[^.;]{0,60}\blimited\s+to|in no event shall)/i.test(all))
    out.push({ id: 'nocap', level: 'medium', title: 'No cap on liability', where: 'whole document', quote: '', why: 'Nothing limits how much either side can claim.', ask: 'A cap, usually the fees paid in the last 12 months.' });
  if (cs.length > 4 && !/\bterminat\w*|\bcancel\w*/i.test(all))
    out.push({ id: 'noexit', level: 'medium', title: 'No way out', where: 'whole document', quote: '', why: 'It doesn\'t say how either side can end it.', ask: 'A clause to end it with 30 days\' notice.' });
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}
// The sentence around the matched words, so the quote reads naturally.
function quoteAround(text, hit) {
  const i = text.indexOf(hit);
  if (i < 0) return hit;
  const dot = text.lastIndexOf('. ', i);
  const start = Math.max(dot < 0 ? 0 : dot + 2, i - 140, 0);
  let end = text.indexOf('. ', i + hit.length); end = end < 0 ? text.length : end + 1;
  return text.slice(start, Math.min(end, i + hit.length + 140)).trim();
}

// The brain's part: what it is, key facts, and extra points that must quote the document exactly.
function reviewPrompt(text, { name = '', findings = [] } = {}) {
  return [
    `Read this document (${name}). Answer with JSON only:`,
    '{"what": "one plain sentence: what kind of document, between whom, for what", "facts": ["up to 6 short key facts: parties, start and end dates or term, money and payment terms, notice period"], "extra": [{"quote": "exact words copied from the document", "why": "why it matters to the person signing, in plain words", "ask": "what to ask for instead"}]}',
    'Rules: use only what the document says; copy quotes exactly; at most 3 extra points and only important ones that are not already in this list: ' + (findings.map(f => f.title).join(', ') || 'none') + '. Plain English, no legal jargon. This is not legal advice.',
    '---', clip(text, 14000), '---'
  ].join('\n');
}
const norm = s => String(s || '').toLowerCase().replace(/[“”"’‘']/g, "'").replace(/\s+/g, ' ').trim();
function checkExtras(extra, text) {
  const body = norm(text);
  return (Array.isArray(extra) ? extra : []).filter(e => e && typeof e.quote === 'string' && norm(e.quote).length >= 12 && body.includes(norm(e.quote))).slice(0, 3)
    .map(e => ({ id: 'brain', level: 'medium', title: clip(e.why || 'Worth a look', 60), where: whereOf(text, e.quote), quote: clip(e.quote, 260), why: clip(e.why, 200), ask: clip(e.ask, 200) }));
}
function whereOf(text, quote) { const q = norm(quote); const c = clauses(text).find(x => norm(x.text).includes(q.slice(0, 60))); return c ? where(c) : 'in the document'; }

function askPrompt(text, question, name = '') {
  return [
    `Answer this question about the document "${name}": ${question}`,
    'Answer in 1 to 3 short plain sentences using only what the document says. Then on a new line write Quote: followed by the exact words from the document that answer it. If the document does not say, answer exactly: The document doesn\'t say.',
    '---', clip(text, 14000), '---'
  ].join('\n');
}

const LABEL = { high: 'Look at first', medium: 'Worth asking', low: 'Good to know' };
const COLOR = { high: '#b03a2e', medium: '#b9770e', low: '#2471a3' };
function reportHtml({ id, name, what = '', facts = [], findings = [], date = '', pages = 0 }) {
  const rows = findings.map(f => `<tr><td><span style="color:${COLOR[f.level]};font-weight:600">${LABEL[f.level]}</span><br><span style="color:#777;font-size:13px">${esc(f.where)}</span></td><td><b>${esc(f.title)}</b>${f.quote ? `<blockquote>“${esc(f.quote)}”</blockquote>` : '<br>'}<span>${esc(f.why)}</span><br><i>Ask for:</i> ${esc(f.ask)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(id)} · ${esc(name)}</title>
<style>body{font:15px/1.55 Segoe UI,Arial,sans-serif;max-width:780px;margin:32px auto;padding:0 16px;color:#222}h1{font-size:23px;margin-bottom:2px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:12px 8px;vertical-align:top}td:first-child{width:130px}blockquote{margin:6px 0;padding:4px 10px;border-left:3px solid #ccc;color:#444;font-style:italic}.note{background:#fff7e0;border:1px solid #f0d58a;padding:10px 12px;border-radius:6px}</style></head><body>
<h1>${esc(name)}</h1><p style="color:#666">${esc(id)} · checked ${esc(date)}${pages ? ` · ${pages} page${pages === 1 ? '' : 's'}` : ''}</p>
${what ? `<p><b>${esc(what)}</b></p>` : ''}${facts.length ? `<ul>${facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
<h2 style="font-size:18px">${findings.length ? `${findings.length} thing${findings.length === 1 ? '' : 's'} to look at` : 'Nothing unusual found by the checks'}</h2>
${findings.length ? `<table>${rows}</table>` : '<p>The usual risky clauses (automatic renewal, long notice, paying their losses, penalties, non-compete, giving away rights, one-sided changes) were not found. Still read it fully before signing.</p>'}
<p class="note">${esc(NOT_ADVICE)} Jarvis looked for common risky clauses; he can miss things, and wording can matter more than it seems.</p></body></html>`;
}

// --- the store and the doc_* actions -----------------------------------------------------------------
// deps: file (contracts.json), think(prompt) → text, dir (Documents\Jarvis\contracts), locate(ref) → path for D2 / a
//   path, search(words) → newest matching document path, openPath(file), today() 'YYYY-MM-DD'.
function createContracts({ file, think = async () => '', dir, locate = () => '', search = () => '', openPath = async () => {}, today = () => new Date().toISOString().slice(0, 10), now = () => Date.now(), read = doctext.read }) {
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { n: 0, reviews: [], ...d }; } catch { return { n: 0, reviews: [] }; } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  const find = (d, ref) => {
    const r = String(ref || '').trim().toLowerCase().replace(/^the /, '');
    const l = d.reviews;
    if (!l.length) return null;
    if (!r || /^(that|it|this|last|the (contract|agreement|document)|contract|agreement|document)$/.test(r)) return l[l.length - 1];
    return l.find(x => x.id.toLowerCase() === r) || l.slice().reverse().find(x => x.name.toLowerCase().includes(r)) || null;
  };
  const brainJSON = async p => { try { return require('./brain').extractJSON(String(await think(p))); } catch { return null; } };

  async function review({ file: ref = '' } = {}) {
    const r = String(ref || '').trim();
    if (!r) throw new Error('Which document? Say "check the contract D2", or the name of the file.');
    const p = locate(r) || search(r);
    if (!p) throw new Error(`I couldn't find a document like "${r}". Say "find the ${r}" first, or choose the file in Settings › Contracts.`);
    const doc = await read(p);
    const findings = flag(doc.text);
    const b = await brainJSON(reviewPrompt(doc.text, { name: doc.name, findings }));
    const what = b && typeof b.what === 'string' ? clip(b.what, 220) : '';
    const facts = b && Array.isArray(b.facts) ? b.facts.filter(x => typeof x === 'string').map(x => clip(x, 160)).slice(0, 6) : [];
    const all = [...findings, ...checkExtras(b && b.extra, doc.text)].sort((x, y) => ORDER[x.level] - ORDER[y.level]);
    const d = load();
    const id = 'R' + (++d.n);
    fs.mkdirSync(dir, { recursive: true });
    let f = path.join(dir, `${today()} ${doc.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)} - check.html`);
    for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( v\d+)?\.html$/, ` v${i}.html`);
    fs.writeFileSync(f, reportHtml({ id, name: doc.name, what, facts, findings: all, date: today(), pages: doc.pages }));
    d.reviews = [...d.reviews, { id, name: doc.name, source: p, report: f, what, flags: all.map(x => ({ level: x.level, title: x.title, where: x.where })), at: now() }].slice(-100);
    save(d);
    await openPath(f);
    const high = all.filter(x => x.level === 'high');
    const top = (high.length ? high : all).slice(0, 3);
    const lead = `${id}: ${what ? what.replace(/\.$/, '') + '. ' : `${doc.name}. `}`;
    if (!all.length) return `${lead}None of the usual risky clauses are in it. The report is open. Not legal advice; read it fully before signing.`;
    return `${lead}${all.length} thing${all.length === 1 ? '' : 's'} to look at${high.length ? `, ${high.length} first` : ''}: ${top.map(x => `${x.title.toLowerCase()} (${x.where})`).join('; ')}. The report is open with what to ask for. Not legal advice; for anything big, ask a lawyer.`;
  }

  async function ask({ question = '', ref = '' } = {}) {
    question = String(question || '').trim();
    if (!question) throw new Error('What would you like to know about it?');
    const d = load();
    const rv = find(d, ref);
    if (!rv) throw new Error('Which document? Say "check the contract D2" first.');
    const doc = await read(rv.source);
    const raw = String(await think(askPrompt(doc.text, question, rv.name)) || '').trim();
    if (!raw) throw new Error("I couldn't read that just now. Try again in a moment.");
    const [ans, quote = ''] = raw.split(/\n\s*quote:\s*/i);
    const q = quote.trim().replace(/^["“]|["”]$/g, '');
    const found = q && norm(doc.text).includes(norm(q));
    const answer = clip(ans.replace(/^answer:\s*/i, ''), 400);
    if (/doesn'?t say/i.test(answer)) return `${rv.name} doesn't say.`;
    return `${answer}${found ? ` It says: “${clip(q, 200)}” (${whereOf(doc.text, q)}).` : ''} Not legal advice.`;
  }

  return {
    review, ask,
    async open({ ref = '' } = {}) {
      const rv = find(load(), ref);
      if (!rv || !fs.existsSync(rv.report)) throw new Error(`${ref || 'That'} isn't a document I checked.`);
      await openPath(rv.report);
      return `${rv.id} is open.`;
    },
    list() {
      const l = load().reviews.slice(-5).reverse();
      if (!l.length) return 'No documents checked yet. Say "check the contract D2".';
      return 'Checked lately: ' + l.map(x => `${x.id}, ${x.name}, ${x.flags.length} thing${x.flags.length === 1 ? '' : 's'} to look at`).join('; ') + '.';
    },
    remove(id) { const d = load(); d.reviews = d.reviews.filter(x => x.id !== id); save(d); },
    state() { return { reviews: load().reviews.slice(-12).reverse().map(x => ({ id: x.id, name: x.name, what: x.what, flags: x.flags, report: path.basename(x.report) })) }; },
    // For the brain: documents checked lately, by ref.
    context: () => load().reviews.slice(-5).map(x => `${x.id} · ${x.name} · ${x.flags.length} flagged`).join('\n')
  };
}

module.exports = { clauses, flag, RULES, reviewPrompt, checkExtras, askPrompt, reportHtml, createContracts, NOT_ADVICE };
