// HR and recruiter (#33): screens CVs, books interviews, drafts offer letters. Nothing is sent by itself.
// - Roles: "we're hiring an SEO executive: must know Ahrefs, Google Analytics and on-page SEO, 2 years" or Settings › Hiring.
// - "Screen the CVs for the SEO role": every PDF, Word or text CV in Documents\Jarvis\hiring\CVs (and CV/resume files in
//   Downloads) is read on this PC. Name, email, phone and years are picked out; the role's must-haves and nice-to-haves are
//   matched word for word, so the score (0–100) is the same every time and he can see why. The brain only writes one
//   line per candidate, from skills and work history. Age, gender, religion, caste, marital status, family, photo,
//   nationality and address are never used or mentioned. Candidates are H1, H2 … best first.
// - "Book an interview with H2 on Monday at 11": a filled-in Google Calendar event with the candidate as guest; he presses
//   Save (Google asks him before inviting anyone). "Offer letter for H2, 4.2 lakh a year, joining 5 January": a Word file in
//   Documents\Jarvis\hiring\offers, opened for him to check; a fact he didn't give is left as [joining date] to fill in.
const fs = require('fs');
const path = require('path');
const doctext = require('./doctext');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const list = v => (Array.isArray(v) ? v : String(v || '').split(/[,;\n]|\band\b/i)).map(s => String(s).trim().replace(/\.$/, '')).filter(Boolean).slice(0, 20);
const CV_NAME = /\b(cv|resume|résumé|biodata|bio-data|curriculum|vitae)\b/i;
const MAX_SCREEN = 40;

// --- reading a CV ------------------------------------------------------------------------------------
const NOT_NAME = /\b(resume|résumé|curriculum|vitae|cv|biodata|profile|email|e-mail|phone|mobile|address|objective|summary|contact|linkedin|www|http|career|experience|education|skills|page)\b/i;
function parseCV(text, file = '') {
  const t = String(text || '');
  const email = (t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [''])[0];
  const phoneM = t.match(/(?:\+?91[\s-]?)?(?<![\d])[6-9]\d{4}[\s-]?\d{5}(?![\d])/) || t.match(/\+\d{1,3}[\s-]?\d[\d\s-]{7,13}\d/);
  const phone = phoneM ? phoneM[0].replace(/[^\d+]/g, '') : '';
  // The name: one of the first lines with 2–4 words of letters only (not a heading).
  let name = '';
  for (const raw of t.split('\n').slice(0, 8)) {
    const l = raw.replace(/^(name\s*[:\-]\s*)/i, '').trim();
    if (/^[\p{L}][\p{L}.'-]*(?:\s+[\p{L}][\p{L}.'-]*){1,3}$/u.test(l) && !NOT_NAME.test(l) && l.length <= 40) { name = l; break; }
  }
  if (!name) name = path.basename(file).replace(/\.[^.]+$/, '').replace(CV_NAME, ' ').replace(/[_\-.()0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name === name.toUpperCase()) name = name.toLowerCase().replace(/(^|\s)\p{L}/gu, m => m.toUpperCase());
  // Years of experience: the largest "N years … experience" (or "experience: N years"); null when not said.
  let years = null;
  const yr = /(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b(?:[^.\n]{0,40}?\bexp(?:erience)?\b)|\bexp(?:erience)?\b[^.\n\d]{0,20}(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b/gi;
  for (const m of t.matchAll(yr)) { const n = Number(m[1] || m[2]); if (n <= 45 && (years === null || n > years)) years = n; }
  const linkedin = (t.match(/linkedin\.com\/in\/[\w-]+/i) || [''])[0];
  return { name: name || 'Unknown', email, phone, years, linkedin };
}

// Word-for-word skill matching, ignoring case, dots, dashes and spaces ("Node.js" = "nodejs", "on-page SEO" = "on page seo").
const squash = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, '');
const spaced = s => ' ' + String(s).toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
function hasSkill(text, skill) {
  const sp = spaced(skill).trim();
  if (!sp) return false;
  if (text.spaced.includes(' ' + sp + ' ')) return true;
  const sq = squash(skill);
  return sq.length >= 4 && text.squashed.includes(sq);
}
function matchSkills(text, skills) {
  const t = { spaced: spaced(text), squashed: squash(text) };
  const found = [], missing = [];
  for (const s of skills) (hasSkill(t, s) ? found : missing).push(s);
  return { found, missing };
}

// 0–100: must-haves 70, nice-to-haves 20, experience 10. The same CV and role always give the same score.
function score(cv, role, text) {
  const must = matchSkills(text, role.must || []);
  const nice = matchSkills(text, role.nice || []);
  const part = (m, l) => l.length ? m.found.length / l.length : 1;
  const yrs = role.years ? (cv.years === null ? 0 : Math.min(1, cv.years / role.years)) : 1;
  return { score: Math.round(70 * part(must, role.must || []) + 20 * part(nice, role.nice || []) + 10 * yrs), must, nice };
}

const FAIR = 'Judge only skills, experience and work history. Never use or mention age, gender, religion, caste, marital status, family, photo, nationality, health or where they live.';
function summaryPrompt(role, people) {
  return [
    `You help screen CVs for the role "${role.title}"${role.must && role.must.length ? `; must-haves: ${role.must.join(', ')}` : ''}${role.nice && role.nice.length ? `; nice to have: ${role.nice.join(', ')}` : ''}${role.years ? `; at least ${role.years} years` : ''}.`,
    `For each candidate write ONE plain sentence (at most 25 words) on their fit: strongest points and the main gap. ${FAIR} Use only what the CV says.`,
    'Answer with JSON only, like {"H1": "…", "H2": "…"}.',
    ...people.map(p => `\n${p.id}:\n${clip(p.text, 1800)}`)
  ].join('\n');
}

// --- offer letter ------------------------------------------------------------------------------------
const money = v => { const s = String(v || '').trim(); if (!s) return ''; const n = Number(s.replace(/[₹,\s]|rs\.?|inr/gi, '')); return Number.isFinite(n) && n > 0 ? '₹' + n.toLocaleString('en-IN') : s; };
function longDate(iso) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return ''; const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); }
function offerLetter({ candidate = '', role = '', salary = '', joining = '', place = '', probation = '', notice = '', company = '', signer = '', title = '', date = '', extra = '' } = {}) {
  const ph = (v, p) => String(v || '').trim() || `[${p}]`;
  const first = String(candidate || '').trim().split(/\s+/)[0] || '[name]';
  return [
    { text: ph(company, 'company name'), bold: true, size: 16 },
    { text: longDate(date) || ph('', 'date'), gap: 320 },
    { text: `To\n${ph(candidate, 'candidate name')}`, gap: 240 },
    { text: `Offer of employment: ${ph(role, 'role')}`, bold: true, gap: 240 },
    `Dear ${first},`,
    `We are pleased to offer you the position of ${ph(role, 'role')} at ${ph(company, 'company name')}. After our conversations we are confident you will be a valuable part of the team.`,
    { text: [
      `Role: ${ph(role, 'role')}`,
      `Joining date: ${ph(longDate(joining) || joining, 'joining date')}`,
      `Annual salary (CTC): ${ph(money(salary), 'salary')}`,
      `Place of work: ${ph(place, 'place of work')}`,
      `Probation: ${ph(probation, 'probation period')}`,
      `Notice period: ${ph(notice, 'notice period')}`
    ].join('\n') },
    ...(extra ? [String(extra)] : []),
    'This offer depends on the documents you share being correct. Your detailed terms of employment will be shared with your appointment letter on joining.',
    'Please sign and return a copy of this letter to accept the offer. We look forward to working with you.',
    { text: `Warm regards,\n\n\n${ph(signer, 'your name')}\n${ph(title, 'your title')}, ${ph(company, 'company name')}`, gap: 480 },
    { text: `Accepted by: ____________________    Date: ____________\n${ph(candidate, 'candidate name')}` }
  ];
}

// --- the store and the hire_* actions ----------------------------------------------------------------
// deps: file (hiring.json), think(prompt) → text, cvDir (Documents\Jarvis\hiring\CVs), downloads, offersDir, locate(ref) →
//   a path for D2 / a path, book({ title, when, minutes, guests, details }) → start ms (opens the calendar event),
//   openPath(file), company(), signer(), today() 'YYYY-MM-DD', defaults() { place, probation, notice, title }.
function createHiring({ file, think = async () => '', cvDir, downloads = '', offersDir, locate = () => '', book = async () => { throw new Error('The calendar is not available here.'); }, openPath = async () => {}, company = () => '', signer = () => '', defaults = () => ({}), today = () => new Date().toISOString().slice(0, 10), now = () => Date.now(), read = doctext.read }) {
  const empty = () => ({ n: 0, roles: [], candidates: [] });
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { ...empty(), ...d }; } catch { return empty(); } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };

  function findRole(d, title) {
    const t = String(title || '').toLowerCase().replace(/\b(the|role|position|job|opening|for|an?)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!d.roles.length) throw new Error('Tell me the role first: say "we\'re hiring an SEO executive, must know Ahrefs and Google Analytics, 2 years", or add it in Settings › Hiring.');
    if (!t) { if (d.roles.length === 1) return d.roles[0]; throw new Error(`For which role? ${d.roles.map(r => r.title).join(', ')}.`); }
    return d.roles.find(r => r.title.toLowerCase() === t) || d.roles.find(r => r.title.toLowerCase().includes(t) || t.includes(r.title.toLowerCase()))
      || d.roles.find(r => t.split(' ').some(w => w.length > 2 && r.title.toLowerCase().split(/\s+/).includes(w)))
      || (() => { throw new Error(`I don't have a "${title}" role. Roles: ${d.roles.map(r => r.title).join(', ')}.`); })();
  }
  function findCand(d, ref) {
    const r = String(ref || '').trim().toLowerCase().replace(/^the /, '');
    const l = d.candidates;
    if (!l.length) return null;
    if (!r || /^(that|him|her|them|it|this|the (best|top) (one|candidate))$/.test(r)) return /best|top/.test(r) ? ranked(l)[0] : l[l.length - 1];
    return l.find(c => c.id.toLowerCase() === r) || l.slice().reverse().find(c => c.name.toLowerCase() === r) || l.slice().reverse().find(c => c.name.toLowerCase().split(/\s+/).includes(r)) || null;
  }
  const ranked = l => l.slice().sort((a, b) => b.score - a.score || a.at - b.at);
  const need = (d, ref) => { const c = findCand(d, ref); if (!c) throw new Error(`${ref || 'That'} isn't a candidate I screened. Say "screen the CVs" first.`); return c; };

  // CV files waiting: everything readable in the CVs folder, and CV/resume files in Downloads.
  function cvFiles() {
    const out = [];
    const walk = (dir, all, depth = 0) => {
      let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of names) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (all && depth < 2 && !e.name.startsWith('.')) walk(p, all, depth + 1); continue; }
        if (doctext.READABLE.test(e.name) && (all || CV_NAME.test(e.name)) && !e.name.startsWith('~$')) out.push(p);
      }
    };
    fs.mkdirSync(cvDir, { recursive: true });
    walk(cvDir, true);
    if (downloads) walk(downloads, false);
    return out;
  }

  async function screen({ role: roleName = '', ref = '', again = false } = {}) {
    const d = load();
    const role = findRole(d, roleName);
    let files;
    if (ref) { const p = locate(ref); if (!p) throw new Error(`I couldn't find ${ref}.`); files = [p]; }
    else files = cvFiles();
    const key = f => { try { return `${f}|${Math.round(fs.statSync(f).mtimeMs)}`; } catch { return f; } };
    const done = new Set([...d.candidates.filter(c => c.role === role.title).map(c => c.key), ...(d.unreadable || [])]);
    const todo = files.filter(f => again || ref || !done.has(key(f))).slice(0, MAX_SCREEN);
    if (!todo.length) {
      if (!files.length) return `No CVs yet. Put them in Documents › Jarvis › hiring › CVs (PDF or Word), or download them with CV or resume in the name.`;
      return `No new CVs for ${role.title}. ` + shortlist(d, role.title);
    }
    const fresh = [], skipped = [];
    for (const f of todo) {
      let doc;
      try { doc = await read(f); } catch (e) { skipped.push(clip(e.message, 110)); d.unreadable = [...(d.unreadable || []), key(f)].slice(-200); continue; }
      const cv = parseCV(doc.text, f);
      const s = score(cv, role, doc.text);
      // The same file screened again for this role replaces its old entry (keeps the H number).
      const old = d.candidates.find(c => c.role === role.title && c.file === f);
      const c = { id: old ? old.id : 'H' + (++d.n), role: role.title, ...cv, file: f, key: key(f), score: s.score, has: s.must.found, missing: s.must.missing, extras: s.nice.found, summary: '', status: old ? old.status : 'new', at: old ? old.at : now() };
      if (old) Object.assign(old, c); else d.candidates.push(c);
      fresh.push({ c, text: doc.text });
    }
    // One short line per candidate from the brain (best 10 only); the score and skills above never depend on it.
    const top = fresh.slice().sort((a, b) => b.c.score - a.c.score).slice(0, 10);
    if (top.length) {
      let lines = null;
      try { lines = require('./brain').extractJSON(String(await think(summaryPrompt(role, top.map(x => ({ id: x.c.id, text: x.text })))))); } catch {}
      for (const { c } of fresh) {
        const s = lines && typeof lines[c.id] === 'string' ? clip(lines[c.id], 220) : '';
        c.summary = s && !/\b(age|aged|married|unmarried|single|religion|caste|gender|male|female|husband|wife)\b/i.test(s) ? s : fallbackLine(c);
      }
    }
    d.candidates = d.candidates.slice(-300);
    save(d);
    const best = ranked(fresh.map(x => x.c));
    if (!best.length) return `I couldn't read the new CV${skipped.length === 1 ? '' : 's'}: ${skipped.slice(0, 2).join(' ')}`;
    const say = [`Screened ${fresh.length} CV${fresh.length === 1 ? '' : 's'} for ${role.title}.`];
    const good = best.filter(c => !c.missing.length);
    say.push(best.slice(0, 3).map(c => `${c.id} ${c.name}, ${c.score}${c.missing.length ? `, missing ${c.missing.slice(0, 2).join(' and ')}` : ', has every must-have'}`).join('; ') + '.');
    if (role.must && role.must.length && best.length > 1) say.push(good.length ? `${good.length} of ${best.length} have every must-have.` : 'Nobody has every must-have.');
    if (skipped.length) say.push(`I couldn't read ${skipped.length}: ${skipped.slice(0, 2).join(' ')}`);
    return say.join(' ');
  }
  const fallbackLine = c => `${c.years !== null ? `${c.years} year${c.years === 1 ? '' : 's'}. ` : ''}${c.has.length ? `Has ${c.has.slice(0, 4).join(', ')}.` : 'None of the must-haves found.'}${c.missing.length ? ` Missing ${c.missing.slice(0, 3).join(', ')}.` : ''}`;

  function shortlist(d, roleTitle) {
    const l = ranked(d.candidates.filter(c => (!roleTitle || c.role === roleTitle) && c.status !== 'rejected'));
    if (!l.length) return 'Nobody on the list yet.';
    return 'Best so far: ' + l.slice(0, 3).map(c => `${c.id} ${c.name} (${c.score}${c.status !== 'new' ? `, ${c.status}` : ''})`).join(', ') + '.';
  }

  return {
    screen,
    setRole({ title = '', must = '', nice = '', years = '' } = {}) {
      title = clip(String(title || '').replace(/^(an?|the)\s+/i, ''), 60);
      if (!title) throw new Error('Which role are you hiring for?');
      const d = load();
      const r = { title: title.charAt(0).toUpperCase() + title.slice(1), must: list(must), nice: list(nice), years: Math.max(0, Math.min(40, Number(years) || 0)) };
      const i = d.roles.findIndex(x => x.title.toLowerCase() === r.title.toLowerCase());
      if (i >= 0) d.roles[i] = r; else d.roles.push(r);
      save(d);
      return `${r.title} saved${r.must.length ? `: must have ${r.must.join(', ')}` : ''}${r.years ? `, ${r.years}+ years` : ''}. Put the CVs in Documents › Jarvis › hiring › CVs and say "screen the CVs".`;
    },
    removeRole(title) { const d = load(); d.roles = d.roles.filter(r => r.title !== title); save(d); },
    list({ role = '' } = {}) {
      const d = load();
      const r = role ? findRole(d, role).title : '';
      return shortlist(d, r);
    },
    async interview({ ref = '', when = '', minutes = 30, mode = '' } = {}) {
      const d = load();
      const c = need(d, ref);
      if (!when) throw new Error(`When should the interview with ${c.name} be? Say a day and a time, like Monday at 11.`);
      const online = /online|meet|video|zoom|call/i.test(mode);
      const start = await book({ title: `Interview: ${c.name} for ${c.role}`, when, minutes: Number(minutes) || 30, guests: c.email, details: `${c.role} interview with ${c.name}.${c.phone ? ` Phone: ${c.phone}.` : ''}${online ? ' Online: add Google Meet video conferencing before saving.' : ''}\nScore ${c.score}. ${c.summary}` });
      c.status = 'interview'; c.interview = start; save(d);
      return `The interview with ${c.name} is filled in on your calendar${start ? ` for ${new Date(start).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}. Press Save${c.email ? '; Google asks you before inviting them' : '; I had no email for them, so tell them yourself'}.`;
    },
    async offer({ ref = '', name = '', role = '', salary = '', joining = '', extra = '' } = {}) {
      const d = load();
      const c = ref || !name ? findCand(d, ref) : findCand(d, name);
      if (!c && !name) throw new Error('Who is the offer for? Say "offer letter for H2" or give the name.');
      const df = defaults() || {};
      const who = c ? c.name : clip(name, 60);
      const job = String(role || (c && c.role) || '').trim();
      const paras = offerLetter({ candidate: who, role: job, salary, joining, place: df.place, probation: df.probation, notice: df.notice, company: company(), signer: signer(), title: df.title, date: today(), extra });
      fs.mkdirSync(offersDir, { recursive: true });
      let f = path.join(offersDir, `${today()} Offer letter - ${who.replace(/[^\p{L}\p{N} _.-]+/gu, ' ').trim().slice(0, 50)}.docx`);
      for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( v\d+)?\.docx$/, ` v${i}.docx`);
      fs.writeFileSync(f, doctext.writeDocx(paras));
      if (c) { c.status = 'offer'; c.offer = f; save(d); }
      await openPath(f);
      const gaps = [...new Set(JSON.stringify(paras).match(/\[[a-z ]{3,25}\]/g) || [])];
      return `The offer letter for ${who} is open in Word${gaps.length ? `. Fill in ${gaps.slice(0, 4).join(', ')}` : ''}. Nothing is sent: check it and send it yourself.`;
    },
    setStatus({ ref = '', status = '' } = {}) {
      const d = load();
      const c = need(d, ref);
      const s = /reject|no|drop/i.test(status) ? 'rejected' : /short|yes|keep/i.test(status) ? 'shortlisted' : /hire|join/i.test(status) ? 'hired' : 'new';
      c.status = s; save(d);
      return `${c.id} ${c.name} is ${s === 'new' ? 'back on the list' : s}. Nothing is sent to them.`;
    },
    async open({ ref = '' } = {}) {
      const c = need(load(), ref);
      if (!fs.existsSync(c.file)) throw new Error(`${c.name}'s CV isn't there any more.`);
      await openPath(c.file);
      return `${c.name}'s CV is open.`;
    },
    remove(id) { const d = load(); d.candidates = d.candidates.filter(c => c.id !== id); save(d); },
    state() {
      const d = load();
      return { roles: d.roles, cvDir, candidates: ranked(d.candidates).slice(0, 40).map(c => ({ id: c.id, name: c.name, role: c.role, score: c.score, years: c.years, email: c.email, phone: c.phone, has: c.has, missing: c.missing, summary: c.summary, status: c.status, file: path.basename(c.file) })) };
    },
    // For the brain: roles and the best candidates by ref.
    context() {
      const d = load();
      if (!d.roles.length && !d.candidates.length) return '';
      return [d.roles.length ? `Roles: ${d.roles.map(r => r.title).join(', ')}` : '', ...ranked(d.candidates.filter(c => c.status !== 'rejected')).slice(0, 8).map(c => `${c.id} · ${c.name} · ${c.role} · score ${c.score} · ${c.status}`)].filter(Boolean).join('\n');
    }
  };
}

module.exports = { parseCV, matchSkills, score, summaryPrompt, offerLetter, money, createHiring, FAIR };
