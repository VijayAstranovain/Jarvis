// Project manager (#28): his tasks across clients, with deadlines, kept in a file on this PC.
// "Add a task for Acme: send the revised quote by Friday" -> T3. "What's due this week?", "what's open for Acme?",
// "T3 is done", "move T3 to Monday". Overdue and today's tasks are said once a day (or in the morning briefing).
// "Weekly status" writes a page per week (Documents\Jarvis\status) with, per client, what got done, what is open
// and what is late, and says it in two sentences. Friday afternoon it is written by itself. Nothing is sent.
const fs = require('fs');
const path = require('path');
const { dayKey } = require('./calendar');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = n => String(n).padStart(2, '0');
const addDays = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = key => new Date(key + 'T12:00:00Z').getUTCDay();   // 0 Sunday … 6 Saturday
const mondayOf = key => addDays(key, -((weekday(key) + 6) % 7));
// "Friday 18 December" (or "today", "tomorrow" near today).
function spokenDay(key, today) {
  if (!key) return '';
  if (key === today) return 'today';
  if (key === addDays(today, 1)) return 'tomorrow';
  if (key === addDays(today, -1)) return 'yesterday';
  const d = new Date(key + 'T12:00:00Z');
  const wd = d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  const far = Math.abs((d - new Date(today + 'T12:00:00Z')) / 864e5) > 6;
  return far || key < today ? `${wd} ${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}` : wd;
}

// A deadline in his words -> YYYY-MM-DD ('' for none). Day-first dates, like he writes them (20/12).
function dueKey(text, now = Date.now(), tz = null) {
  const t = String(text || '').toLowerCase().trim().replace(/^(by|on|before|for|due|until|till)\s+/, '').replace(/^(the )/, '').replace(/[.,]$/, '');
  if (!t || /^(none|no deadline|no date|someday|whenever|-)$/.test(t)) return '';
  const today = dayKey('today', now, tz);
  if (/^(end of (the )?week|this week|eow)$/.test(t)) { const w = weekday(today); return addDays(today, w <= 5 ? 5 - w : 6); }
  if (/^(end of (the )?month|this month|eom)$/.test(t)) { const d = new Date(today.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); }
  if (/^(next week)$/.test(t)) return addDays(mondayOf(today), 7 + 4);   // Friday next week
  const known = dayKey(t, now, tz);
  if (known) return known;
  let m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?(?: of)? ([a-z]{3,9})(?: (\d{4}))?$/) || null, day, mon, year;
  if (m) { day = +m[1]; mon = MONTHS.findIndex(x => x.startsWith(m[2].slice(0, 3))); year = m[3]; }
  else if ((m = t.match(/^([a-z]{3,9}) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/))) { mon = MONTHS.findIndex(x => x.startsWith(m[1].slice(0, 3))); day = +m[2]; year = m[3]; }
  else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) { day = +m[1]; mon = +m[2] - 1; year = m[3] && (m[3].length === 2 ? '20' + m[3] : m[3]); }
  if (m && mon >= 0 && mon < 12 && day >= 1 && day <= 31) {
    let y = Number(year) || Number(today.slice(0, 4));
    let key = `${y}-${pad(mon + 1)}-${pad(day)}`;
    if (!year && key < addDays(today, -60)) key = `${y + 1}-${pad(mon + 1)}-${pad(day)}`;   // "5 January" in December is next year
    return key;
  }
  return null;   // not a date he said
}

function createTasks({ file, now = () => Date.now(), tz = null }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); };
  const today = () => dayKey('today', now(), tz);
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.n - b.n;
  const find = (list, ref) => {
    const r = String(ref || '').trim().toLowerCase().replace(/^(the )?(task )?/, '');
    if (!r) return null;
    const open = list.filter(x => x.status === 'open');
    if (/^(that|it|this|the last one|last)$/.test(r)) return open[open.length - 1] || null;
    return list.find(x => x.id.toLowerCase() === r) || open.find(x => x.title.toLowerCase() === r)
      || open.find(x => x.title.toLowerCase().includes(r)) || open.find(x => r.includes(x.title.toLowerCase())) || null;
  };
  const clientName = (list, c) => { c = clip(String(c || '').replace(/^(for |the client )/i, ''), 40); if (!c || /^(me|myself|personal|none|no client)$/i.test(c)) return ''; const k = list.find(x => x.client && x.client.toLowerCase() === c.toLowerCase()); return k ? k.client : c.replace(/^\p{Ll}/u, x => x.toUpperCase()); };
  return {
    list: load, today,
    clients: () => [...new Set(load().filter(x => x.status === 'open' && x.client).map(x => x.client))].sort(),
    find: ref => find(load(), ref),
    open: (client = '') => load().filter(x => x.status === 'open' && (!client || (x.client || '').toLowerCase() === String(client).toLowerCase())).sort(byDue),
    late: () => load().filter(x => x.status === 'open' && x.due && x.due < today()).sort(byDue),
    dueToday: () => load().filter(x => x.status === 'open' && x.due === today()),
    add({ title = '', client = '', due = '' } = {}) {
      title = clip(String(title).replace(/^(to |that i |i need to |i have to )/i, ''), 140);
      if (!title) throw new Error('What is the task, sir?');
      const l = load();
      const d = dueKey(due, now(), tz);
      if (d === null) throw new Error(`I didn't get the deadline "${clip(due, 30)}". Say a day like Friday, 20 December or end of the month.`);
      const n = l.reduce((m, x) => Math.max(m, x.n || 0), 0) + 1;
      const t = { id: 'T' + n, n, title, client: clientName(l, client), due: d, status: 'open', added: today() };
      save(l.concat(t));
      return t;
    },
    done(ref) { const l = load(), x = find(l, ref); if (!x) return null; x.status = 'done'; x.done = today(); save(l); return x; },
    reopen(ref) { const l = load(), x = find(l, ref); if (!x) return null; x.status = 'open'; delete x.done; save(l); return x; },
    move(ref, due) { const l = load(), x = find(l, ref); if (!x) return null; const d = dueKey(due, now(), tz); if (d === null) throw new Error(`I didn't get the deadline "${clip(due, 30)}".`); x.due = d; save(l); return x; },
    remove(ref) { const l = load(), x = find(l, ref); if (!x) return null; save(l.filter(y => y !== x)); return x; }
  };
}

const label = (t, today, { client = true } = {}) => `${t.id} ${t.title}${client && t.client ? ' for ' + t.client : ''}${t.due ? (t.due < today ? ` (was due ${spokenDay(t.due, today)})` : ` (${spokenDay(t.due, today)})`) : ''}`;

// What's late and due today, in one line; '' when nothing is.
function dueLine(store) {
  const today = store.today(), late = store.late(), now = store.dueToday();
  if (!late.length && !now.length) return '';
  const parts = [];
  if (late.length) parts.push(`${late.length === 1 ? 'One task is' : late.length + ' tasks are'} late: ${joinAnd(late.slice(0, 3).map(t => label(t, today)))}${late.length > 3 ? `, and ${late.length - 3} more` : ''}`);
  if (now.length) parts.push(`due today: ${joinAnd(now.slice(0, 3).map(t => `${t.id} ${t.title}${t.client ? ' for ' + t.client : ''}`))}${now.length > 3 ? `, and ${now.length - 3} more` : ''}`);
  const s = parts.join('; ');
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

// The week's page: per client, done this week, open (late first), due next week. Returns { file, text, said }.
function weeklyReport(store, { dir, owner = '', company = '' }) {
  const today = store.today(), mon = mondayOf(today), sun = addDays(mon, 6), nextSun = addDays(mon, 13);
  const all = store.list();
  const done = all.filter(t => t.status === 'done' && t.done >= mon && t.done <= sun).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const open = all.filter(t => t.status === 'open').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const late = open.filter(t => t.due && t.due < today);
  const clients = [...new Set(done.concat(open).map(t => t.client || ''))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const fmt = k => new Date(k + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const line = t => `- ${t.title}${t.due ? ` (due ${fmt(t.due)}${t.status === 'open' && t.due < today ? ', **late**' : ''})` : ''}`;
  const out = [`# Weekly status: ${fmt(mon)} – ${fmt(sun)} ${sun.slice(0, 4)}`, '', `${owner ? owner + (company ? ', ' + company : '') + ' · ' : ''}${done.length} done, ${open.length} open${late.length ? `, ${late.length} late` : ''}.`, ''];
  for (const c of clients) {
    const d = done.filter(t => (t.client || '') === c), o = open.filter(t => (t.client || '') === c && (!t.due || t.due <= sun)), next = open.filter(t => (t.client || '') === c && t.due > sun && t.due <= nextSun);
    const later = open.filter(t => (t.client || '') === c && t.due > nextSun);
    out.push(`## ${c || 'Own work'}`, '');
    if (d.length) out.push('**Done this week**', ...d.map(line), '');
    if (o.length) out.push('**Open**', ...o.map(line), '');
    if (next.length) out.push('**Next week**', ...next.map(line), '');
    if (later.length) out.push('**Later**', ...later.map(line), '');
  }
  if (!clients.length) out.push('No tasks this week.');
  const text = out.join('\n') + '\n';
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `Week of ${fmt(mon)} ${mon.slice(0, 4)}.md`);
  fs.writeFileSync(file, text);
  const busiest = clients.filter(Boolean).map(c => [c, open.filter(t => t.client === c).length]).sort((a, b) => b[1] - a[1])[0];
  const said = !done.length && !open.length ? 'No tasks this week, so the status page is empty.'
    : `This week: ${done.length} done and ${open.length} open${clients.filter(Boolean).length > 1 ? ` across ${clients.filter(Boolean).length} clients` : ''}${late.length ? `, ${late.length} late (${joinAnd(late.slice(0, 2).map(t => t.title + (t.client ? ' for ' + t.client : '')))})` : ''}.${busiest && busiest[1] > 1 ? ` ${busiest[0]} has the most open, ${busiest[1]}.` : ''} The status page is in Documents, Jarvis, status.`;
  return { file, text, said };
}

// The task_* actions. deps: store, reportDir, openPath(file), owner(), company()
function createTaskActions({ store, reportDir, openPath = async () => {}, owner = () => '', company = () => '' }) {
  const today = () => store.today();
  return {
    add({ title = '', client = '', due = '' } = {}) {
      const t = store.add({ title, client, due });
      return `Added ${t.id}${t.client ? ' for ' + t.client : ''}: ${t.title}${t.due ? `, due ${spokenDay(t.due, today())}` : ''}.`;
    },
    list({ client = '', range = '' } = {}) {
      const r = String(range || '').toLowerCase();
      let l = store.open(client === 'all' ? '' : client);
      if (client && client !== 'all' && !l.length) {
        const known = store.clients();
        return known.some(c => c.toLowerCase() === String(client).toLowerCase()) ? `Nothing open for ${client}.` : `No tasks for ${client}.${known.length ? ` Your clients: ${joinAnd(known.slice(0, 6))}.` : ''}`;
      }
      const t0 = today(), mon = mondayOf(t0), sun = addDays(mon, 6);
      if (/late|overdue|behind/.test(r)) l = l.filter(t => t.due && t.due < t0);
      else if (/today/.test(r)) l = l.filter(t => t.due && t.due <= t0);
      else if (/tomorrow/.test(r)) l = l.filter(t => t.due && t.due <= addDays(t0, 1));
      else if (/next week/.test(r)) l = l.filter(t => t.due && t.due > sun && t.due <= addDays(sun, 7));
      else if (/week/.test(r)) l = l.filter(t => t.due && t.due <= sun);
      const what = /late|overdue|behind/.test(r) ? 'late' : /today/.test(r) ? 'due by today' : /tomorrow/.test(r) ? 'due by tomorrow' : /next week/.test(r) ? 'due next week' : /week/.test(r) ? 'due this week' : 'open';
      const who = client && client !== 'all' ? ` for ${store.open(client)[0] ? store.open(client)[0].client : client}` : '';
      if (!l.length) return store.open().length ? `Nothing ${what}${who}.` : 'No tasks yet. Say "add a task for Acme: send the quote by Friday".';
      return `${l.length === 1 ? 'One task' : l.length + ' tasks'} ${what}${who}: ${joinAnd(l.slice(0, 5).map(t => label(t, t0, { client: !who })))}${l.length > 5 ? `, and ${l.length - 5} more` : ''}.`;
    },
    done({ ref = '' } = {}) {
      const t = store.done(ref);
      if (!t) throw new Error(`${ref || 'That'} isn't on your task list.`);
      const left = t.client ? store.open(t.client).length : 0;
      return `Done: ${t.title}${t.client ? ' for ' + t.client : ''}.${t.client ? left ? ` ${left} left for ${t.client}.` : ` Nothing left for ${t.client}.` : ''}`;
    },
    move({ ref = '', due = '' } = {}) {
      const t = store.move(ref, due);
      if (!t) throw new Error(`${ref || 'That'} isn't on your task list.`);
      return t.due ? `${t.id} ${t.title} is now due ${spokenDay(t.due, today())}.` : `${t.id} ${t.title} has no deadline now.`;
    },
    async status() {
      const r = weeklyReport(store, { dir: reportDir, owner: owner(), company: company() });
      await openPath(r.file);
      return r.said;
    }
  };
}

module.exports = { createTasks, createTaskActions, dueKey, dueLine, weeklyReport, spokenDay, mondayOf };
