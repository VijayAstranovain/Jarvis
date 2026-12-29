// Calendar keeper (#13): reads his Google Calendar (or any calendar) through its private iCal address,
// pasted once in Settings › Calendar and kept on this PC. Says what's on, warns before meetings, gives a
// spoken morning briefing, and books by opening a filled-in Google Calendar event that he saves himself
// (Google then asks him whether to send the invites: Jarvis never sends them).
//
// Pure functions, tested without a network: parseICS → between → speakDay / dueSoon / bookUrl.

const WINDOWS_TZ = {
  'india standard time': 'Asia/Kolkata', 'utc': 'UTC', 'gmt standard time': 'Europe/London', 'greenwich standard time': 'UTC',
  'eastern standard time': 'America/New_York', 'central standard time': 'America/Chicago', 'mountain standard time': 'America/Denver',
  'pacific standard time': 'America/Los_Angeles', 'w. europe standard time': 'Europe/Berlin', 'romance standard time': 'Europe/Paris',
  'singapore standard time': 'Asia/Singapore', 'arabian standard time': 'Asia/Dubai', 'aus eastern standard time': 'Australia/Sydney',
  'tokyo standard time': 'Asia/Tokyo', 'china standard time': 'Asia/Shanghai'
};
const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
function tzName(id) {
  if (!id) return null;
  const t = String(id).replace(/^"|"$/g, '').replace(/^\/[^/]+\/[^/]+\//, '');   // "/mozilla.org/20050126_1/Asia/Kolkata"
  if (validTz(t)) return t;
  const w = WINDOWS_TZ[t.toLowerCase()];
  return w || null;
}

// Wall-clock time in a time zone -> the real moment (ms). tz null = this PC's time zone.
function offsetAt(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
function zoned(y, mo, d, h = 0, mi = 0, s = 0, tz = null) {
  if (!tz) return new Date(y, mo - 1, d, h, mi, s).getTime();
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz);   // across a clock change
  return t;
}
// The wall-clock parts of a moment, in a time zone (null = this PC's).
function partsIn(ms, tz) {
  if (!tz) { const d = new Date(ms); return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), wd: d.getDay() }; }
  const shifted = new Date(ms + offsetAt(ms, tz));
  return { y: shifted.getUTCFullYear(), mo: shifted.getUTCMonth() + 1, d: shifted.getUTCDate(), h: shifted.getUTCHours(), mi: shifted.getUTCMinutes(), s: shifted.getUTCSeconds(), wd: shifted.getUTCDay() };
}

// "20261211T100000Z", "20261211T100000" with TZID, or "20261211" (all day).
function parseTime(value, params = {}, localTz = null) {
  const v = String(value || '').trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined) return { ms: zoned(+y, +mo, +d, 0, 0, 0, localTz), allDay: true, tz: localTz, wall: { y: +y, mo: +mo, d: +d, h: 0, mi: 0, s: 0 } };
  const wall = { y: +y, mo: +mo, d: +d, h: +h, mi: +mi, s: +(s || 0) };
  if (z) return { ms: Date.UTC(wall.y, wall.mo - 1, wall.d, wall.h, wall.mi, wall.s), allDay: false, tz: 'UTC', wall };
  const tz = tzName(params.TZID) || localTz;
  return { ms: zoned(wall.y, wall.mo, wall.d, wall.h, wall.mi, wall.s, tz), allDay: false, tz, wall };
}

function unescapeText(s) { return String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1'); }
function durationMs(v) {
  const m = String(v || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  return ((+m[2] || 0) * 7 * 864e5 + (+m[3] || 0) * 864e5 + (+m[4] || 0) * 36e5 + (+m[5] || 0) * 6e4 + (+m[6] || 0) * 1e3) * (m[1] === '-' ? -1 : 1);
}
const LINK = /https?:\/\/(?:meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}|[\w.-]*zoom\.us\/(?:j|my)\/[^\s"<>\\]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s"<>\\]+|teams\.live\.com\/meet\/[^\s"<>\\]+)/i;

function parseICS(text, { tz = null } = {}) {
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');   // unfold
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = { props: {} }; continue; }
    if (line === 'END:VEVENT') { if (ev) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    const colon = line.indexOf(':'); if (colon < 0) continue;
    const head = line.slice(0, colon), value = line.slice(colon + 1);
    const [name, ...ps] = head.split(';');
    const params = Object.fromEntries(ps.map(p => { const i = p.indexOf('='); return [p.slice(0, i).toUpperCase(), p.slice(i + 1)]; }));
    const key = name.toUpperCase();
    if (key === 'EXDATE') { (ev.exdates = ev.exdates || []).push(...value.split(',').map(v => parseTime(v, params, tz)).filter(Boolean).map(t => t.ms)); continue; }
    ev.props[key] = { value, params };
  }
  return events.map(e => {
    const P = e.props;
    const start = P.DTSTART && parseTime(P.DTSTART.value, P.DTSTART.params, tz);
    if (!start) return null;
    const end = P.DTEND && parseTime(P.DTEND.value, P.DTEND.params, tz);
    const dur = end ? end.ms - start.ms : P.DURATION ? durationMs(P.DURATION.value) : start.allDay ? 864e5 : 0;
    const desc = unescapeText(P.DESCRIPTION && P.DESCRIPTION.value);
    const location = unescapeText(P.LOCATION && P.LOCATION.value);
    const linkSrc = [location, desc, P.URL && P.URL.value, P['X-GOOGLE-CONFERENCE'] && P['X-GOOGLE-CONFERENCE'].value].join(' ');
    const rec = P['RECURRENCE-ID'] && parseTime(P['RECURRENCE-ID'].value, P['RECURRENCE-ID'].params, tz);
    return {
      uid: P.UID ? P.UID.value : '', title: unescapeText(P.SUMMARY && P.SUMMARY.value) || '(no title)', location, start, duration: Math.max(0, dur || 0),
      rrule: P.RRULE ? Object.fromEntries(P.RRULE.value.split(';').map(x => x.split('=')).map(([k, v]) => [k.toUpperCase(), v])) : null,
      exdates: e.exdates || [], recurrenceId: rec ? rec.ms : null, cancelled: /CANCELLED/i.test(P.STATUS ? P.STATUS.value : ''),
      link: (linkSrc.match(LINK) || [''])[0]
    };
  }).filter(Boolean);
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const dateAdd = (y, mo, d, n) => { const t = new Date(Date.UTC(y, mo - 1, d + n)); return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() }; };
const daysIn = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();

// Every start (ms) of a repeating event up to `to`, in its own time zone's wall clock (so 10 AM stays 10 AM).
function occurrences(e, to) {
  const r = e.rrule, w = e.start.wall, tz = e.start.allDay ? e.start.tz : e.start.tz;
  const at = dt => zoned(dt.y, dt.mo, dt.d, w.h, w.mi, w.s, tz === 'UTC' ? 'UTC' : tz);
  const freq = String(r.FREQ || '').toUpperCase(), every = Math.max(1, Number(r.INTERVAL) || 1);
  const until = r.UNTIL ? (parseTime(r.UNTIL, {}, tz) || {}).ms : Infinity;
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const byDay = (r.BYDAY || '').split(',').filter(Boolean).map(s => { const m = s.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? Number(m[1]) : 0, wd: DAYS.indexOf(m[2]) } : null; }).filter(Boolean);
  const byMonthDay = (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number);
  const out = []; let n = 0;
  const push = dt => { const ms = at(dt); if (ms < e.start.ms) return true; if (ms > until || n >= count) return false; n++; if (ms > to) return false; out.push(ms); return true; };
  const start = dateAdd(w.y, w.mo, w.d, 0);
  for (let i = 0; i < 4000; i++) {
    let batch = [];
    if (freq === 'DAILY') batch = [dateAdd(w.y, w.mo, w.d, i * every)];
    else if (freq === 'WEEKLY') {
      const monday = dateAdd(start.y, start.mo, start.d, -((start.wd + 6) % 7) + i * 7 * every);
      const want = byDay.length ? byDay.map(b => b.wd) : [start.wd];
      batch = [0, 1, 2, 3, 4, 5, 6].map(k => dateAdd(monday.y, monday.mo, monday.d, k)).filter(dt => want.includes(dt.wd));
    } else if (freq === 'MONTHLY') {
      const mIdx = (w.mo - 1) + i * every, y = w.y + Math.floor(mIdx / 12), mo = (mIdx % 12) + 1, last = daysIn(y, mo);
      if (byDay.length) {
        for (const b of byDay) {
          const days = []; for (let d = 1; d <= last; d++) if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === b.wd) days.push(d);
          const pick = b.n > 0 ? [days[b.n - 1]] : b.n < 0 ? [days[days.length + b.n]] : days;
          pick.filter(Boolean).forEach(d => batch.push(dateAdd(y, mo, d, 0)));
        }
      } else (byMonthDay.length ? byMonthDay : [w.d]).map(d => (d < 0 ? last + d + 1 : d)).filter(d => d >= 1 && d <= last).forEach(d => batch.push(dateAdd(y, mo, d, 0)));
      batch.sort((a, b) => a.d - b.d);
    } else if (freq === 'YEARLY') {
      const y = w.y + i * every;
      if (w.d <= daysIn(y, w.mo)) batch = [dateAdd(y, w.mo, w.d, 0)];
    } else { if (e.start.ms <= to) out.push(e.start.ms); return out; }
    for (const dt of batch) if (!push(dt)) return out;
  }
  return out;
}

// Everything on the calendar between two moments, sorted, with moved and cancelled meetings handled.
function between(events, from, to) {
  const moved = new Map();   // uid -> starts that were moved or cancelled
  for (const e of events) if (e.recurrenceId !== null) { if (!moved.has(e.uid)) moved.set(e.uid, new Set()); moved.get(e.uid).add(e.recurrenceId); }
  const out = [];
  for (const e of events) {
    const starts = e.rrule && e.recurrenceId === null ? occurrences(e, to) : [e.start.ms];
    for (const s of starts) {
      if (e.cancelled) continue;
      if (e.rrule && e.recurrenceId === null && (e.exdates.includes(s) || (moved.get(e.uid) || new Set()).has(s))) continue;
      const end = s + e.duration;
      if (end <= from && !(e.duration === 0 && s >= from) || s >= to) continue;
      out.push({ title: e.title, start: new Date(s), end: new Date(end), allDay: e.start.allDay, location: e.location, link: e.link, uid: e.uid });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}

// "today", "tomorrow", "week", a weekday or "2026-12-14" -> [from, to, how to say it].
function dayRange(day, now = Date.now(), tz = null) {
  const p = partsIn(now, tz);
  const midnight = k => { const dt = dateAdd(p.y, p.mo, p.d, k); return zoned(dt.y, dt.mo, dt.d, 0, 0, 0, tz); };
  const d = String(day || 'today').toLowerCase().trim();
  if (d === 'tomorrow') return [midnight(1), midnight(2), 'tomorrow'];
  if (/^(week|this week|next 7 days)$/.test(d)) return [now, midnight(7), 'this week'];
  const wd = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(d.replace(/^(on |next |this )/, ''));
  if (wd >= 0) { const k = ((wd - p.wd + 7) % 7) || 7; return [midnight(k), midnight(k + 1), 'on ' + d.replace(/^(on |next |this )/, '').replace(/^./, c => c.toUpperCase())]; }
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) { const s = zoned(+m[1], +m[2], +m[3], 0, 0, 0, tz); const dt = dateAdd(+m[1], +m[2], +m[3], 1); return [s, zoned(dt.y, dt.mo, dt.d, 0, 0, 0, tz), 'on ' + new Date(s).toLocaleDateString('en-IN', { timeZone: tz || undefined, weekday: 'long', day: 'numeric', month: 'long' })]; }
  return [midnight(0), midnight(1), 'today'];
}

const timeOf = (dt, tz) => dt.toLocaleTimeString('en-US', { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\s?([AP]M)$/, ' $1');
const joinAnd = list => list.length <= 1 ? (list[0] || '') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];

// One or two spoken sentences: "You have 3 things today: Standup at 10 AM, …".
function speakDay(list, label = 'today', { now = Date.now(), tz = null, max = 5, name = '' } = {}) {
  const live = label === 'today' ? list.filter(o => o.end.getTime() > now || o.allDay) : list;
  const to = name ? `, ${name}` : '';
  if (!live.length) return label === 'today' && list.length ? `Nothing more on your calendar today${to}.` : `Nothing on your calendar ${label}${to}.`;
  const week = label === 'this week';
  const say = o => o.allDay ? `${o.title}${week ? ' on ' + o.start.toLocaleDateString('en-US', { timeZone: tz || undefined, weekday: 'long' }) : ''} all day`
    : `${o.title} at ${timeOf(o.start, tz)}${week ? ' on ' + o.start.toLocaleDateString('en-US', { timeZone: tz || undefined, weekday: 'long' }) : ''}`;
  const shown = live.slice(0, max).map(say);
  const more = live.length > max ? `, and ${live.length - max} more` : '';
  const head = live.length === 1 ? `One thing ${label}: ` : `${live.length} things ${label}${label === 'today' && live.length < list.length ? ' still to come' : ''}: `;
  return head + (more ? shown.join(', ') + more : joinAnd(shown)) + '.';
}

// Meetings starting within the next `minutes` that he hasn't been warned about yet.
function dueSoon(list, now, minutes, warned) {
  return list.filter(o => !o.allDay && o.start.getTime() > now && o.start.getTime() - now <= minutes * 60000 && !warned.has(o.uid + '@' + o.start.getTime()));
}
function warningLine(o, now, tz = null) {
  const mins = Math.max(1, Math.round((o.start.getTime() - now) / 60000));
  return `In ${mins} minute${mins === 1 ? '' : 's'}: ${o.title}${o.link ? '. Say "join the call" to join.' : '.'}`;
}

// A filled-in Google Calendar event; he presses Save (and Google asks him before sending any invites).
const gcalTime = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function bookUrl({ title, start, minutes = 30, details = '', location = '', guests = '' }) {
  const s = start instanceof Date ? start.getTime() : Number(start);
  if (!Number.isFinite(s)) throw new Error('When should it be?');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: String(title || 'Meeting').slice(0, 200), dates: `${gcalTime(s)}/${gcalTime(s + Math.max(5, Number(minutes) || 30) * 60000)}` });
  if (details) q.set('details', String(details).slice(0, 1500));
  if (location) q.set('location', String(location).slice(0, 200));
  const emails = String(guests || '').split(/[\s,;]+/).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  if (emails.length) q.set('add', emails.join(','));
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
// "2026-12-12T15:00" (his own clock) -> ms.
function parseWhen(when, tz = null) {
  const m = String(when || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/);
  if (!m) return NaN;
  return zoned(+m[1], +m[2], +m[3], +m[4], +m[5], 0, tz);
}

// "tomorrow at 3 pm", "on Monday at 10:30", "today at 4" -> "2026-12-12T15:00" (his clock). '' when unclear.
function spokenWhen(text, now = Date.now(), tz = null) {
  const t = String(text || '').toLowerCase();
  const tm = t.match(/\bat (\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|in the morning|in the evening|in the afternoon)?\b/);
  if (!tm) return '';
  let h = Number(tm[1]); const mi = Number(tm[2] || 0); const ap = tm[3] || '';
  if (h > 23 || mi > 59) return '';
  if (/^p|evening|afternoon/.test(ap) && h < 12) h += 12;
  else if (/^a|morning/.test(ap) && h === 12) h = 0;
  else if (!ap && h >= 1 && h <= 7) h += 12;   // "at 3" means the afternoon
  const dm = t.match(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  const [from] = dayRange(dm ? dm[1] : 'today', now, tz);
  const p = partsIn(from + 12 * 36e5, tz);
  const pad = n => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(h)}:${pad(mi)}`;
}

// "today", "tomorrow", "friday", "in 3 days", "next week", "2026-12-14" -> "2026-12-14" (his own date). '' when unclear.
function dayKey(text, now = Date.now(), tz = null) {
  const t = String(text || '').toLowerCase().trim().replace(/^(on|by|for)\s+/, '');
  const pad = n => String(n).padStart(2, '0');
  const key = ms => { const p = partsIn(ms, tz); return `${p.y}-${pad(p.mo)}-${pad(p.d)}`; };
  if (!t || t === 'today' || t === 'now') return key(now);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  let m = t.match(/^in (\d{1,3}|a|one|two|three|four|five|six|seven) (day|days|week|weeks)$/);
  if (m) {
    const n = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }[m[1]] || Number(m[1]);
    const p = partsIn(now, tz), d = dateAdd(p.y, p.mo, p.d, n * (/week/.test(m[2]) ? 7 : 1));
    return `${d.y}-${pad(d.mo)}-${pad(d.d)}`;
  }
  if (/^next week$/.test(t)) { const p = partsIn(now, tz), d = dateAdd(p.y, p.mo, p.d, 7); return `${d.y}-${pad(d.mo)}-${pad(d.d)}`; }
  if (t === 'tomorrow' || /^(next |this )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/.test(t)) return key(dayRange(t, now, tz)[0] + 12 * 36e5);
  return '';
}

const NOT_CONNECTED = "Your calendar isn't connected yet; say \"connect my calendar\" and I'll open it.";
// The brain said it's checking his calendar but planned nothing that does: add the check, so he always hears an answer.
function ensureCheck(say, list) {
  const acts = Array.isArray(list) ? list : [];
  if (!/\b(check|checking|look|looking|see|seeing)\b[^.?!]*\b(calendar|schedule|agenda)\b/i.test(String(say || ''))) return acts;
  if (acts.some(a => a && /^(calendar_check|briefing|content_calendar|calendar_book)$/.test(a.type))) return acts;
  const day = (String(say).match(/\b(today|tomorrow|this week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i) || ['today'])[0].toLowerCase();
  return [...acts, { type: 'calendar_check', day: day === 'this week' ? 'week' : day }];
}

// Fetches and caches the calendar. getUrl() returns the private address (or '').
function createCalendar({ getUrl, fetchImpl = (...a) => fetch(...a), ttlMs = 10 * 60000, now = () => Date.now(), tz = null }) {
  let cache = null, cachedUrl = '', at = 0;
  const ready = () => Boolean(getUrl());
  async function events(force = false) {
    let url = String(getUrl() || '').trim().replace(/^webcal:\/\//i, 'https://');
    if (!url) throw new Error('Your calendar is not connected. Paste its private address in Settings › Calendar.');
    if (!/^https:\/\//i.test(url)) throw new Error('The calendar address should start with https://');
    if (!force && cache && cachedUrl === url && now() - at < ttlMs) return cache;
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetchImpl(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Jarvis' } });
      if (res.status === 404 || res.status === 401 || res.status === 403) throw new Error('Google refused the calendar address. Copy the private address again in Settings › Calendar.');
      if (!res.ok) throw new Error(`The calendar answered ${res.status}`);
      const text = await res.text();
      if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("That address isn't a calendar. Use the Secret address in iCal format.");
      cache = parseICS(text, { tz }); cachedUrl = url; at = now();
      return cache;
    } catch (e) {
      if (cache && cachedUrl === url) return cache;   // offline for a moment: the last copy will do
      if (e.name === 'AbortError') throw new Error('The calendar took too long to answer.');
      throw e;
    } finally { clearTimeout(t); }
  }
  async function day(which = 'today') {
    const [from, to, label] = dayRange(which, now(), tz);
    const list = between(await events(), from, to);
    return { list, label, text: speakDay(list, label, { now: now(), tz }) };
  }
  // What he hears when he asks: never silence. Not connected yet, nothing on it, or what's on it.
  async function check(which = 'today', name = 'sir') {
    if (!ready()) return { list: [], label: which, text: NOT_CONNECTED };
    const r = await day(which);
    return { ...r, text: speakDay(r.list, r.label, { now: now(), tz, name }) };
  }
  async function upcoming(minutes) { const n = now(); return between(await events(), n, n + (minutes + 1) * 60000); }
  return { ready, events, day, check, upcoming };
}

module.exports = { NOT_CONNECTED, ensureCheck, dayKey, spokenWhen, parseICS, between, dayRange, speakDay, dueSoon, warningLine, bookUrl, parseWhen, createCalendar, zoned, tzName, LINK };
