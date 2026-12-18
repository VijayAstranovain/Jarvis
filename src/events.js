// The event stream (docs/ASSISTANT.md): everything that happens becomes one kind of event, so one brain can
// decide what to do with any of it. Kept in memory (the last few hundred), grouped by conversation.
//   { kind: 'message' | 'mail' | 'call' | 'meeting' | 'request' | 'presence' | …, app, chat, from, text, at }

function createEvents({ max = 300, now = () => Date.now() } = {}) {
  let list = [];
  const listeners = [];
  const keyOf = e => `${e.kind}|${e.app || ''}|${e.chat || ''}|${e.from || ''}|${String(e.text || '').slice(0, 200)}`;
  return {
    // Adds an event (the same one twice within 2 minutes is ignored) and tells every listener.
    emit(e) {
      if (!e || !e.kind) return null;
      const ev = { at: now(), ...e, text: String(e.text || '').slice(0, 2000) };
      const k = keyOf(ev);
      if (list.some(x => keyOf(x) === k && ev.at - x.at < 120000)) return null;
      list.push(ev);
      if (list.length > max) list = list.slice(-max);
      for (const fn of listeners) { try { fn(ev); } catch {} }
      return ev;
    },
    on(fn) { listeners.push(fn); },
    // The recent conversation in one chat, oldest first: what the brain reads before deciding.
    conversation(app, chat, { limit = 15, withinMs = 24 * 3600000 } = {}) {
      const t = now();
      return list.filter(e => (e.kind === 'message' || e.kind === 'mail' || e.kind === 'sent') && e.app === app && e.chat === chat && t - e.at < withinMs).slice(-limit);
    },
    recent(kind, { limit = 20 } = {}) { return list.filter(e => !kind || e.kind === kind).slice(-limit); }
  };
}

// A WhatsApp or Teams notification: in a group the title is the group and the text starts "Ravi: …".
function fromNotification(n) {
  const text = String(n.body || '');
  const m = text.match(/^([^:\n]{1,40}):\s+([\s\S]+)$/);
  const group = Boolean(m && n.title);
  return { kind: /mail|outlook|gmail/i.test(n.app) ? 'mail' : 'message', app: n.app, chat: n.title || n.app, from: group ? m[1].trim() : (n.title || ''), text: group ? m[2] : text, ref: n.ref || '' };
}

const fmt = (e, me = 'me') => `${new Date(e.at).toISOString().slice(11, 16)} ${e.kind === 'sent' ? me : e.from || '?'}: ${String(e.text).slice(0, 300)}`;

module.exports = { createEvents, fromNotification, fmt };
