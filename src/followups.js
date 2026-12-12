// WhatsApp follow-ups (#15): leads and clients he wants to chase, kept in a file on this PC.
// "Follow up with Ravi on Friday about the quote" -> on the list. When it's due he hears about it (and in the
// morning briefing). "Send the follow-ups" writes each message and shows it for his OK; only then it goes:
// through Hermes's WhatsApp when Hermes runs, otherwise as a WhatsApp draft he sends himself.
// It comes back every few days until the person replies (a WhatsApp from them closes it) or he says done.
const fs = require('fs');
const path = require('path');
const { dayKey } = require('./calendar');

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const first = name => String(name || '').trim().split(/\s+/)[0] || '';
// "+91 98480 12345", "098480-12345", "9848012345" -> "919848012345" (India by default for 10 digits).
function phoneOf(text) {
  let d = String(text || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d.length >= 11 && d.length <= 15 ? d : '';
}
const aboutText = a => String(a || '').trim().replace(/^(about|regarding|re|on)\s+/i, '').replace(/[.!?]+$/, '');

// The message, short and polite, in his voice. Later ones say it's a nudge.
function draftText(item, { sender = '' } = {}) {
  const hi = `Hi ${first(item.name)}`;
  const about = aboutText(item.about);
  const sign = sender ? ` - ${sender}` : '';
  if (!item.times) return `${hi}, just following up${about ? ' on ' + about : ''}. Let me know if you have any questions or if there's anything I can help with.${sign}`;
  return `${hi}, checking in again${about ? ' about ' + about : ''}. Happy to help whenever you're ready.${sign}`;
}

function speakDue(due, open = []) {
  if (!due.length) {
    if (!open.length) return 'No follow-ups on your list. Say "follow up with Ravi on Friday about the quote" to add one.';
    const next = open.slice().sort((a, b) => a.due.localeCompare(b.due))[0];
    return `Nothing due today. ${open.length === 1 ? 'One follow-up' : open.length + ' follow-ups'} coming up; next is ${first(next.name)} on ${new Date(next.due + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}.`;
  }
  const who = due.slice(0, 4).map(f => `${first(f.name)}${f.about ? ' about ' + clip(aboutText(f.about), 40) : ''}`);
  return `${due.length === 1 ? 'One follow-up' : due.length + ' follow-ups'} due: ${joinAnd(who)}${due.length > 4 ? `, and ${due.length - 4} more` : ''}. Say "send the follow-ups" and I'll show you each message first.`;
}

// "send the follow-ups" (ref due / all / them): one send per due follow-up, each with its message, each asking first.
// Nothing due: tell him what's on the list instead.
function expand(actions, store, opts = {}) {
  const out = [];
  for (const a of actions || []) {
    if (a.type !== 'followup_send' || !/^(|due|all|them|everyone|the follow-?ups?|all of them|today)$/i.test(String(a.ref || '').trim())) { out.push(a); continue; }
    const due = store.due();
    if (!due.length) { out.push({ type: 'followup_list', risky: false }); continue; }
    for (const f of due) out.push({ ...a, type: 'followup_send', ref: f.id, name: f.name, text: draftText(f, opts), risky: true });
  }
  return out;
}

function createFollowups({ file, now = () => Date.now(), tz = null, settings = () => ({}) }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); };
  const today = () => dayKey('today', now(), tz);
  const every = () => Math.max(1, Math.min(30, Number(settings().followupEveryDays) || 3));
  const maxTimes = () => Math.max(1, Math.min(10, Number(settings().followupMaxTimes) || 3));
  const isOpen = f => f.status === 'open';
  const matches = (f, r) => { const n = f.name.toLowerCase(); return n === r || first(n) === r || n.includes(r) || (r.includes(n) && n.length > 2); };
  const find = (list, ref) => {
    const r = String(ref || '').trim().toLowerCase();
    const open = list.filter(isOpen);
    if (!r || /^(that|it|this|the last one|him|her|them)$/.test(r)) return open[open.length - 1] || null;
    return list.find(f => f.id.toLowerCase() === r) || open.find(f => matches(f, r)) || null;
  };
  return {
    list: load,
    key: w => dayKey(w, now(), tz),
    open: () => load().filter(isOpen).sort((a, b) => a.due.localeCompare(b.due)),
    due: () => load().filter(f => isOpen(f) && f.due <= today()).sort((a, b) => a.due.localeCompare(b.due)),
    find: ref => find(load(), ref),
    // Adding someone already on the list updates them instead of adding them twice.
    add({ name, phone = '', about = '', when = '', kind = '' } = {}) {
      name = clip(String(name || '').replace(/[^\p{L}\p{N} .'-]/gu, ''), 60);
      if (!name) throw new Error('Who should I follow up with?');
      const due = dayKey(when || 'tomorrow', now(), tz);
      if (!due) throw new Error(`I couldn't tell which day "${when}" is.`);
      const l = load();
      const ph = phoneOf(phone);
      let f = l.find(x => isOpen(x) && x.name.toLowerCase() === name.toLowerCase());
      if (f) { f.due = due; if (about) f.about = clip(about, 120); if (ph) f.phone = ph; if (kind) f.kind = kind; }
      else {
        const old = l.find(x => x.name.toLowerCase() === name.toLowerCase() && x.phone);
        f = { id: 'F' + (l.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1), name, phone: ph || (old ? old.phone : ''), about: clip(about, 120), kind: /client/i.test(kind) ? 'client' : 'lead', due, times: 0, status: 'open', created: today() };
        l.push(f);
      }
      save(l);
      return f;
    },
    // After a message went out: next nudge in a few days, or off the list after the last one.
    sent(id) {
      const l = load(), f = l.find(x => x.id === id);
      if (!f) return null;
      f.times = (f.times || 0) + 1; f.lastSent = today();
      if (f.times >= maxTimes()) f.status = 'no reply';
      else f.due = dayKey(`in ${every()} days`, now(), tz);
      save(l);
      return f;
    },
    done(ref, status = 'done') {
      const l = load(), f = find(l, ref);
      if (!f || !isOpen(f)) return null;
      f.status = status; f.closed = today();
      save(l);
      return f;
    },
    // A WhatsApp from someone on the list means they answered: off the list.
    replied(sender) {
      const s = String(sender || '').trim().toLowerCase().replace(/\s*\(\d+ messages?\)$/, '');
      if (!s) return null;
      const l = load();
      const f = l.find(x => isOpen(x) && (x.name.toLowerCase() === s || (s.split(/\s+/)[0] === x.name.toLowerCase().split(/\s+/)[0] && x.name.split(/\s+/).length === 1)) && x.times > 0);
      if (!f) return null;
      f.status = 'replied'; f.closed = today();
      save(l);
      return f;
    }
  };
}

// The followup_* actions. send runs only after his OK.
// deps: store, hermesReady() -> bool, hermes.ask, openExternal(url), sender (his name, for the message)
function createFollowupActions({ store, hermesReady = async () => false, hermes, openExternal = async () => {} }) {
  return {
    add(a) {
      const f = store.add(a);
      const day = f.due === store.key('today') ? 'today' : f.due === store.key('tomorrow') ? 'tomorrow' : 'on ' + new Date(f.due + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      return `I'll remind you to follow up with ${first(f.name)} ${day}${f.about ? ' about ' + aboutText(f.about) : ''}.${f.phone ? '' : ' Tell me the number, or I\'ll open WhatsApp for you to pick the chat.'}`;
    },
    list() { return speakDue(store.due(), store.open()); },
    done(a) {
      const f = store.done(a.ref || a.name);
      if (!f) throw new Error(`${a.ref || a.name || 'That person'} isn't on your follow-up list.`);
      return `${first(f.name)} is off your follow-up list.`;
    },
    async send(a) {
      const f = store.find(a.ref || a.name);
      if (!f || f.status !== 'open') throw new Error(`${a.name || a.ref || 'That person'} isn't on your follow-up list.`);
      const text = String(a.text || '').trim() || draftText(f);
      if (hermes && await Promise.resolve().then(hermesReady).catch(() => false)) {
        await hermes.ask(`Send a WhatsApp message to ${f.name}${f.phone ? ` (+${f.phone})` : ''}: "${text}"`);
        store.sent(f.id);
        return `Follow-up sent to ${first(f.name)} on WhatsApp.`;
      }
      if (f.phone) await openExternal(`https://wa.me/${f.phone}?text=${encodeURIComponent(text)}`);
      else await openExternal(`whatsapp://send?text=${encodeURIComponent(text)}`);
      store.sent(f.id);
      return f.phone ? `The follow-up to ${first(f.name)} is ready in WhatsApp; press send.` : `The follow-up is ready in WhatsApp. Pick ${first(f.name)} and press send.`;
    }
  };
}

module.exports = { createFollowups, createFollowupActions, draftText, speakDue, expand, phoneOf };
