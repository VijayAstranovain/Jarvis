// Sales lead finder (#26): leads from Astra Intelligence (RankPulse's Lead Finder), kept on this PC, chased and tracked.
// "Find 10 dentists in Hyderabad" asks Astra Intelligence through its leads link (Settings › Leads; JSON or CSV,
// with his key) and adds the new ones to his list (L1, L2 …), never twice. Without a link, a leads file he exported
// (CSV or JSON in Downloads) is read instead: "import the leads I downloaded".
// "Follow up with L2" puts the lead on the WhatsApp follow-up list (#15), where every message still waits for his OK.
// A reply on WhatsApp or by mail from a lead he contacted marks it "replied" and he hears about it.
const fs = require('fs');
const path = require('path');
const { phoneOf } = require('./followups');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const STATUSES = ['new', 'contacted', 'replied', 'won', 'lost'];

// ---- reading what Astra Intelligence (or an export) gives ------------------------------
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

// JSON (a list, or {leads|data|results|items: [...]}) or CSV -> plain objects.
function parseFeed(text) {
  const t = String(text || '').trim();
  if (/^[[{]/.test(t)) {
    const j = JSON.parse(t);
    const list = Array.isArray(j) ? j : j.leads || j.data || j.results || j.items || (j.data && j.data.leads) || [];
    if (!Array.isArray(list)) throw new Error('The leads link gave something that is not a list of leads.');
    return list;
  }
  return parseCsv(t);
}

const pickKey = (o, names) => { const keys = Object.keys(o); for (const n of names) { const k = keys.find(x => x.toLowerCase().replace(/[\s_-]+/g, '') === n); if (k && o[k] !== null && o[k] !== undefined && String(o[k]).trim()) return String(o[k]).trim(); } return ''; };
// Any shape of lead -> { company, person, role, phone, email, website, city, category, rating }.
function normalizeLead(o = {}) {
  if (!o || typeof o !== 'object') return null;
  const company = clip(pickKey(o, ['company', 'businessname', 'business', 'companyname', 'name', 'title', 'organisation', 'organization']), 80);
  const person = clip(pickKey(o, ['contactname', 'contact', 'person', 'decisionmaker', 'owner', 'contactperson', 'fullname']), 60);
  const email = (pickKey(o, ['email', 'emailaddress', 'mail', 'contactemail']).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) || [''])[0].toLowerCase();
  const phone = phoneOf(pickKey(o, ['phone', 'mobile', 'phonenumber', 'whatsapp', 'contactnumber', 'tel', 'telephone', 'internationalphonenumber']));
  if (!company && !person) return null;
  return {
    company: company || person, person: person && person !== company ? person : '',
    role: clip(pickKey(o, ['role', 'designation', 'jobtitle', 'position']), 50),
    phone, email,
    website: clip(pickKey(o, ['website', 'url', 'site', 'web', 'domain']), 120),
    city: clip(pickKey(o, ['city', 'location', 'area', 'locality', 'address']), 60),
    category: clip(pickKey(o, ['category', 'industry', 'type', 'niche', 'businesstype']), 50),
    rating: Number(pickKey(o, ['rating', 'stars', 'googlerating'])) || null,
    sourceId: pickKey(o, ['id', 'leadid', 'lead_id'])
  };
}

// ---- his list -------------------------------------------------------------------
const digits = s => String(s || '').replace(/\D/g, '');
const site = s => String(s || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
function sameLead(a, b) {
  if (a.sourceId && b.sourceId && a.sourceId === b.sourceId) return true;
  if (a.phone && b.phone && a.phone === b.phone) return true;
  if (a.email && b.email && a.email === b.email) return true;
  if (a.website && b.website && site(a.website) === site(b.website)) return true;
  return a.company.toLowerCase() === b.company.toLowerCase() && String(a.city).toLowerCase() === String(b.city).toLowerCase();
}

function createLeads({ file, now = () => Date.now() }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); };
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const find = (list, ref) => {
    const r = String(ref || '').trim().toLowerCase();
    if (!r) return null;
    if (/^(that|it|this|the last one|the first one|first)$/.test(r)) return /first/.test(r) ? list.filter(x => x.status === 'new')[0] || null : list[list.length - 1] || null;
    return list.find(x => x.id.toLowerCase() === r) || list.find(x => x.company.toLowerCase() === r || (x.person && x.person.toLowerCase() === r))
      || list.find(x => x.company.toLowerCase().includes(r) || (x.person && x.person.toLowerCase().includes(r))) || null;
  };
  return {
    list: load,
    find: ref => find(load(), ref),
    // Adds what isn't there yet (same phone, mail, website, or name in the same city = same lead). Returns the new ones.
    add(raw, { query = '', source = 'Astra Intelligence' } = {}) {
      const l = load();
      let n = l.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0);
      const fresh = [];
      for (const r of raw.map(normalizeLead).filter(Boolean)) {
        if (l.some(x => sameLead(x, r)) || fresh.some(x => sameLead(x, r))) continue;
        fresh.push({ id: 'L' + (++n), ...r, query: clip(query, 80), source, status: 'new', added: today() });
      }
      save(l.concat(fresh));
      return fresh;
    },
    mark(ref, status, note = '') {
      if (!STATUSES.includes(status)) throw new Error('Unknown status');
      const l = load(), x = find(l, ref);
      if (!x) return null;
      x.status = status; x[status] = today(); if (note) x.note = clip(note, 200);
      save(l);
      return x;
    },
    // A message from someone: is it a lead he contacted? (WhatsApp shows a name or number; mail an address.)
    replied(sender) {
      const s = String(sender || '').toLowerCase().replace(/\s*\(\d+ messages?\)$/, '').trim();
      if (!s) return null;
      const d = digits(s), mail = (s.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) || [''])[0];
      const l = load();
      const x = l.find(v => v.status === 'contacted' && (
        (mail && v.email && v.email === mail) || (mail && v.website && mail.endsWith('@' + site(v.website))) ||
        (d.length >= 10 && v.phone && v.phone.endsWith(d.slice(-10))) ||
        (!mail && d.length < 10 && ((v.person && s === v.person.toLowerCase()) || s === v.company.toLowerCase() || (v.person && s.split(/\s+/)[0] === v.person.toLowerCase().split(/\s+/)[0] && s.split(/\s+/).length === 1)))));
      if (!x) return null;
      x.status = 'replied'; x.replied = today();
      save(l);
      return x;
    },
    counts() { const c = Object.fromEntries(STATUSES.map(s => [s, 0])); for (const x of load()) c[x.status] = (c[x.status] || 0) + 1; return c; }
  };
}

const label = x => `${x.id} ${x.company}${x.city ? ' (' + x.city + ')' : ''}`;
function spokenFound(fresh, { query = '', total = 0 } = {}) {
  if (!total) return `Astra Intelligence had no leads${query ? ' for ' + query : ''}.`;
  if (!fresh.length) return `All ${total} leads${query ? ' for ' + query : ''} are already on your list.`;
  const names = fresh.slice(0, 3).map(label);
  return `${fresh.length === 1 ? 'One new lead' : fresh.length + ' new leads'}${query ? ' for ' + query : ''}: ${joinAnd(names)}${fresh.length > 3 ? `, and ${fresh.length - 3} more` : ''}. Say "follow up with ${fresh[0].id}" to chase one on WhatsApp.`;
}
function spokenPipeline(store) {
  const l = store.list();
  if (!l.length) return 'No leads yet. Say "find 10 dentists in Hyderabad", or connect Astra Intelligence in Settings › Leads.';
  const c = store.counts();
  const parts = [`${c.new} new`, `${c.contacted} contacted`, `${c.replied} replied`].concat(c.won ? [`${c.won} won`] : []);
  const replied = l.filter(x => x.status === 'replied').slice(-3).map(x => x.person || x.company);
  return `Leads: ${joinAnd(parts)}.${replied.length ? ` Waiting for you: ${joinAnd(replied)} replied.` : ''}`;
}

// The lead_* actions. deps: store, fetchFeed(query, count) -> text (or null when no link is set),
// latestExport() -> file path of the newest leads file in Downloads, followups (the follow-up store), openAstra()
function createLeadActions({ store, fetchFeed = async () => null, latestExport = () => '', followups = null, openAstra = async () => false }) {
  return {
    async find({ query = '', count = 10 } = {}) {
      const q = clip(query, 80);
      const text = await fetchFeed(q, Math.max(1, Math.min(50, Number(count) || 10)));
      if (text === null) {
        const opened = await openAstra();
        return `Astra Intelligence isn't connected to me yet. Add its leads link in Settings › Leads${opened ? '; I\'ve opened the Lead Finder so you can export them, then say "import the leads I downloaded"' : ''}.`;
      }
      const raw = parseFeed(text).slice(0, 50);
      return spokenFound(store.add(raw, { query: q }), { query: q, total: raw.length });
    },
    importFile({ path: p = '' } = {}) {
      const file = p || latestExport();
      if (!file || !fs.existsSync(file)) throw new Error('I couldn\'t find a leads file. Export the leads from Astra Intelligence as CSV into Downloads, then ask me again.');
      const raw = parseFeed(fs.readFileSync(file, 'utf8'));
      const fresh = store.add(raw, { source: path.basename(file) });
      return spokenFound(fresh, { total: raw.length }).replace(/^(\d+|One) new leads?/, m => `${m} from ${path.basename(file)}`);
    },
    list() { return spokenPipeline(store); },
    contact({ ref = '', when = 'today', about = '' } = {}) {
      const x = store.find(ref);
      if (!x) throw new Error(`${ref || 'That lead'} isn't on your leads list.`);
      if (!x.phone) throw new Error(`${x.company} has no phone number${x.email ? `; the mail is ${x.email}` : ''}.`);
      if (!followups) throw new Error('Follow-ups are not available here.');
      followups.add({ name: x.person || x.company, phone: x.phone, about: about || (x.category ? `your ${x.category.toLowerCase()} business` : 'working together'), when, kind: 'lead' });
      store.mark(x.id, 'contacted');
      return `${x.person || x.company} is on your follow-ups for ${when}. Say "send the follow-ups" and I'll show you the message first.`;
    },
    mark({ ref = '', status = 'won' } = {}) {
      const s = /won|closed|deal|customer|signed/i.test(status) ? 'won' : /lost|not interested|no|dead/i.test(status) ? 'lost' : /repl/i.test(status) ? 'replied' : /contact/i.test(status) ? 'contacted' : 'new';
      const x = store.mark(ref, s);
      if (!x) throw new Error(`${ref || 'That lead'} isn't on your leads list.`);
      return `${x.company} marked ${s}.`;
    }
  };
}

// The leads link: "{query}" and "{count}" in it are filled in; otherwise q= and limit= are added.
function feedUrl(base, query, count) {
  const u = String(base || '').trim();
  if (!/^https:\/\//i.test(u) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u)) throw new Error('The leads link must start with https://');
  if (/\{query\}|\{count\}/.test(u)) return u.replace(/\{query\}/g, encodeURIComponent(query)).replace(/\{count\}/g, String(count));
  const url = new URL(u);
  if (query) url.searchParams.set('q', query);
  url.searchParams.set('limit', String(count));
  return url.toString();
}

module.exports = { parseCsv, parseFeed, normalizeLead, createLeads, createLeadActions, spokenFound, spokenPipeline, feedUrl, sameLead };
