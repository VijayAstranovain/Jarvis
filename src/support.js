// Customer support agent (#29): client questions on WhatsApp and email are answered from his own notes.
// - His notes (Settings › Support, or "Jarvis, for clients: we're closed on Sundays"): prices, hours, services,
//   addresses, policies. Answers come only from them; nothing is made up.
// - "Answer my client messages" (or, when he lets it, as each message comes in): every message that is a client
//   question gets a ticket (S1, S2 …). Ones the notes cover get a drafted answer in his style; the rest are handed
//   to him with what they want: money, refunds, discounts, complaints, promises, legal, anything not in the notes.
// - "Send S1" / "send the answers" always asks first (risky); the answer goes back the way the message came
//   (in WhatsApp itself, mail as a reply). "S2 I'll handle it" closes a ticket.
// Notes and tickets are kept in one file on this PC.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const MAX_TICKETS = 200, MAX_NOTES = 8000;

// Always for him, whatever the notes say: money, anger, promises and the law.
const HARD = [
  [/\b(refund|money back|chargeback|reimburse)/i, 'asks for a refund'],
  [/\b(discount|cheaper|best price|lower (the )?price|reduce (the )?(price|rate|cost)|negotiat|last price|final price|bargain)/i, 'wants a discount'],
  [/\b(complain|complaint|not happy|unhappy|disappointed|worst|terrible|useless|pathetic|cheat|fraud|scam|angry|frustrat|fed up)/i, 'has a complaint'],
  [/\b(lawyer|legal|court|police|consumer forum|notice|sue)\b/i, 'raises something legal'],
  [/\b(cancel|terminate|termination|end the contract)/i, 'wants to cancel'],
  [/\b(payment (failed|pending|not received|issue)|paid but|charged twice|double charged|deducted)/i, 'has a payment problem'],
  [/\b(contract|agreement|quotation|quote|proposal|invoice (is )?wrong|wrong invoice)\b/i, 'asks about a quote or contract'],
  [/\b(urgent|emergency|asap|immediately)\b/i, 'says it is urgent']
];
// Messages that are never client questions: codes, bank and shop notices, newsletters.
const NOISE = /\b(otp|one[- ]time password|verification code|do not share|is your code|unsubscribe|newsletter|no-?reply|noreply|delivered|out for delivery|credited|debited|a\/c|statement)\b/i;
const CHANNELS = /whatsapp|telegram|mail|outlook|gmail|thunderbird/i;

function hardReason(text, extra = '') {
  const t = String(text || '');
  for (const [re, why] of HARD) if (re.test(t)) return why;
  for (const w of String(extra || '').split(/[,\n;]+/).map(s => s.trim().toLowerCase()).filter(x => x.length >= 3)) {
    if (t.toLowerCase().includes(w)) return `mentions ${w}`;
  }
  return '';
}

// The brain's answer -> one entry per message. Anything unreadable is handed to him, never sent.
function parseDrafts(out, count) {
  let list = [];
  const s = String(out || '');
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a >= 0 && b > a) { try { list = JSON.parse(s.slice(a, b + 1)); } catch { list = []; } }
  if (!Array.isArray(list)) list = [];
  const byI = new Map(list.filter(x => x && typeof x === 'object').map((x, k) => [Number(x.i) || k + 1, x]));
  return Array.from({ length: count }, (_, k) => {
    const x = byI.get(k + 1);
    if (!x) return { client: true, hand: true, answer: '', why: 'I could not work out an answer' };
    const answer = String(x.answer || '').trim();
    return { client: x.client !== false, hand: Boolean(x.hand) || !answer, answer, why: clip(x.why || '', 120) };
  });
}

function prompt({ name = 'sir', company = '', notes = '', twin = '', messages = [] }) {
  return [
    `You answer customer messages for ${name}${company ? ` of ${company}` : ''}, as him, using ONLY his notes below.`,
    'Return only a JSON array, one object per message: {"i": message number, "client": true|false, "hand": true|false, "answer": "the full reply, or empty", "why": "what they want, in a few words"}.',
    '- client false: family, friends, his own team, promotions, codes, bank or delivery notices, anything that is not a customer or lead asking something.',
    '- hand true (answer empty) when the notes do not clearly cover it, or it is about money not in the notes (prices, discounts, refunds, payments), a complaint or anger, a promise of a date or delivery, anything legal, or you are not sure. Never invent prices, dates, availability, links or policies.',
    '- answer: short and polite, in the language the customer wrote in, in his style; never say you are an AI or an assistant; no markdown.',
    '',
    `His notes:\n${clip(notes, MAX_NOTES)}`,
    twin ? `\n${twin}` : '',
    '',
    'Messages:',
    ...messages.map((m, k) => `${k + 1}. ${m.channel} from ${m.from || 'unknown'}${m.subject ? ` (subject: ${clip(m.subject, 80)})` : ''}: ${clip(m.body, 1200)}`)
  ].join('\n');
}

const keyOf = m => `${String(m.channel || '').toLowerCase()}|${String(m.from || '').toLowerCase()}|${clip(m.body, 200).toLowerCase()}`;

function createSupport({ file, now = () => Date.now() }) {
  const empty = () => ({ notes: '', n: 0, tickets: [], skipped: [] });
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { ...empty(), ...d, tickets: Array.isArray(d.tickets) ? d.tickets : [], skipped: Array.isArray(d.skipped) ? d.skipped : [] }; } catch { return empty(); } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  const edit = fn => { const d = load(); const r = fn(d); save(d); return r; };
  const find = (list, ref) => {
    const r = String(ref || '').trim().toLowerCase().replace(/^(the )?(ticket |answer |message )?/, '');
    if (!r) return null;
    const live = list.filter(t => t.status === 'draft' || t.status === 'handed');
    return list.find(t => t.id.toLowerCase() === r)
      || (/^(that|it|this|last|the last one|latest)$/.test(r) ? live[live.length - 1] : null)
      || live.slice().reverse().find(t => String(t.from).toLowerCase().includes(r) || r.includes(String(t.from).toLowerCase().split(/\s+/)[0] || '\0'))
      || null;
  };
  return {
    notes: () => load().notes,
    setNotes: text => edit(d => { d.notes = String(text || '').slice(0, MAX_NOTES).trim(); return d.notes; }),
    // "For clients: we're closed on Sundays" -> one more line.
    addNote: line => edit(d => { const l = clip(line, 400); if (l && !d.notes.includes(l)) d.notes = (d.notes ? d.notes + '\n' : '') + '- ' + l; d.notes = d.notes.slice(-MAX_NOTES); return d.notes; }),
    list: () => load().tickets.slice(),
    open: () => load().tickets.filter(t => t.status === 'draft' || t.status === 'handed'),
    seen: m => { const d = load(), k = keyOf(m); return d.tickets.some(t => t.key === k) || d.skipped.includes(k); },
    // Not a client (family, friends, his team): remembered so it isn't looked at again.
    skip: m => edit(d => { const k = keyOf(m); if (!d.skipped.includes(k)) d.skipped.push(k); d.skipped = d.skipped.slice(-300); }),
    add(m, r) {
      return edit(d => {
        if (d.tickets.some(t => t.key === keyOf(m))) return null;
        const t = { id: 'S' + (++d.n), key: keyOf(m), channel: m.channel, from: m.from || '', subject: m.subject || '', body: clip(m.body, 2000), route: m.route || {},
          status: r.hand ? 'handed' : 'draft', answer: r.hand ? '' : r.answer, why: r.why || '', at: now() };
        d.tickets.push(t);
        d.tickets = d.tickets.slice(-MAX_TICKETS);
        return t;
      });
    },
    find: ref => find(load().tickets, ref),
    set(id, patch) { return edit(d => { const t = d.tickets.find(x => x.id === id); if (t) Object.assign(t, patch, { updated: now() }); return t || null; }); },
    remove(id) { return edit(d => { const n = d.tickets.length; d.tickets = d.tickets.filter(t => t.id !== id); return d.tickets.length < n; }); }
  };
}

// The messages worth looking at: chats and mail from his inbox and the mail Jarvis last read, not codes or notices.
function gather({ inbox = [], mail = [] } = {}) {
  const out = [];
  for (const n of inbox) {
    if (!CHANNELS.test(n.app || '') || !String(n.body || '').trim() || NOISE.test(n.body) || NOISE.test(n.title || '')) continue;
    const isMail = /mail|outlook|thunderbird/i.test(n.app);
    out.push({ channel: isMail ? 'email' : (/telegram/i.test(n.app) ? 'Telegram' : 'WhatsApp'), from: n.title || '', body: n.body, route: { via: 'notify', ref: n.ref, name: n.title || '' } });
  }
  for (const m of mail) {
    if (m.unread === false || NOISE.test(`${m.from} ${m.fromAddress} ${m.subject}`)) continue;
    out.push({ channel: 'email', from: m.from || m.fromAddress || '', subject: m.subject || '', body: `${m.subject || ''}\n${m.snippet || m.text || ''}`.trim(), route: { via: 'mail', accountId: m.accountId, fromAddress: m.fromAddress, subject: m.subject || '', messageId: m.messageId || '' } });
  }
  return out;
}

// The support_* actions. deps: store, think(prompt) → text, messages() → gathered list, sendReply(ticket, text),
//   notes() for the brain's style context, name(), company(), handoff() his own "always ask me" topics.
function createSupportActions({ store, think, messages = async () => [], sendReply, twin = () => '', name = () => 'sir', company = () => '', handoff = () => '' }) {
  // New client messages -> tickets. Hard ones never reach the brain for an answer.
  async function triage(list) {
    const notes = store.notes();
    const fresh = list.filter(m => !store.seen(m)).slice(0, 12);
    if (!fresh.length || !notes) return [];   // no notes: nothing to answer from, and he hasn't asked for this
    let drafts;
    try { drafts = parseDrafts(await think(prompt({ name: name(), company: company(), notes, twin: twin(), messages: fresh })), fresh.length); }
    catch { drafts = fresh.map(m => ({ client: true, hand: true, answer: '', why: 'I could not reach my brain to draft an answer', unsure: true })); }
    const made = [];
    fresh.forEach((m, i) => {
      const d = drafts[i];
      const why = hardReason(`${m.subject || ''} ${m.body}`, handoff());
      if (!d.client) { store.skip(m); return; }
      // Money, anger, promises and the law are always his, whatever was drafted.
      if (d.unsure && !why) return;   // brain down: plain chats stay with the notifications, not tickets
      const t = store.add(m, why ? { hand: true, why } : d);
      if (t) made.push(t);
    });
    return made;
  }

  const who = t => `${t.from || 'someone'}${t.channel === 'email' ? ' (mail)' : ''}`;
  function spoken(made) {
    const drafts = made.filter(t => t.status === 'draft'), hand = made.filter(t => t.status === 'handed');
    const parts = [];
    if (drafts.length) parts.push(`I've drafted ${drafts.length === 1 ? 'an answer' : drafts.length + ' answers'} for ${joinAnd(drafts.slice(0, 4).map(t => `${t.from || 'someone'} (${t.id})`))}; say "send ${drafts.length === 1 ? drafts[0].id : 'the answers'}" and I'll check with you first.`);
    if (hand.length) parts.push(`${hand.length === 1 ? 'This one needs you' : 'These need you'}: ${joinAnd(hand.slice(0, 4).map(t => `${who(t)} ${t.why || 'asked something not in your notes'} (${t.id})`))}.`);
    return parts.join(' ');
  }

  return {
    triage,
    spoken,
    async check() {
      const made = await triage(await messages());
      if (!made.length) {
        const waiting = store.open();
        if (waiting.length) return `No new client questions. Still waiting: ${joinAnd(waiting.slice(0, 4).map(t => `${t.id} ${t.from || 'someone'}${t.status === 'handed' ? ' (needs you)' : ' (answer ready)'}`))}.`;
        return store.notes() ? 'No new client questions.' : 'No new client questions. Tell me your prices, hours and services, like "for clients: we are closed on Sundays", and I can answer them for you.';
      }
      return (store.notes() ? '' : 'You have no support notes yet, so I can\'t answer anything myself. ') + spoken(made);
    },
    // What the OK card shows before anything is sent.
    preview({ ref = '', text = '' } = {}) {
      const l = /^(all|due|the answers|answers|them|all of them|everything)$/i.test(String(ref).trim()) ? store.open().filter(t => t.status === 'draft') : [store.find(ref)].filter(Boolean);
      return l.map(t => `${t.id} to ${who(t)}:\n${String(text && l.length === 1 ? text : t.answer || '').slice(0, 400)}`).join('\n\n');
    },
    async send({ ref = '', text = '' } = {}) {
      const all = /^(all|due|the answers|answers|them|all of them|everything)$/i.test(String(ref).trim());
      const list = all ? store.open().filter(t => t.status === 'draft') : [store.find(ref)].filter(Boolean);
      if (!list.length) throw new Error(all ? 'No answers are waiting to go out.' : `${ref || 'That'} isn't one of the client messages I have.`);
      const sent = [], failed = [], how = [];
      for (const t of list) {
        const body = String((!all && text) || t.answer || '').trim();
        if (!body) { failed.push(`${t.id} needs you to say what to answer`); continue; }
        try { how.push(await sendReply(t, body)); store.set(t.id, { status: 'sent', answer: body, sentAt: Date.now() }); sent.push(t); }
        catch (e) { failed.push(`${t.id} to ${t.from || 'them'}: ${String(e.message || e).replace(/\.$/, '')}`); }
      }
      if (!sent.length) throw new Error(failed.join('; ') + '.');
      const one = sent.length === 1 && typeof how[0] === 'string' && how[0] ? how[0].replace(/\.?$/, '.') : `Answered ${joinAnd(sent.map(t => t.from || t.id))}.`;
      return `${one}${failed.length ? ` Not sent: ${failed.join('; ')}.` : ''}`;
    },
    done({ ref = '' } = {}) {
      const t = store.find(ref);
      if (!t) throw new Error(`${ref || 'That'} isn't one of the client messages I have.`);
      store.set(t.id, { status: 'closed' });
      return `OK, ${t.id} from ${t.from || 'them'} is off my list.`;
    },
    note({ text = '' } = {}) {
      const l = String(text || '').trim();
      if (!l) throw new Error('What should I tell clients?');
      store.addNote(l);
      return 'Noted. I\'ll use that when I answer clients.';
    },
    // For the brain: what is waiting, by ref.
    context: () => store.open().slice(-8).map(t => `${t.id} · ${t.channel} · ${t.from || 'unknown'} · ${t.status === 'handed' ? 'needs him: ' + t.why : 'answer ready'} · "${clip(t.body, 100)}"`).join('\n')
  };
}

module.exports = { createSupport, createSupportActions, hardReason, parseDrafts, prompt, gather, keyOf };

// Before the OK card: "send the answers" shows exactly what will go to whom.
function expand(list, actions) {
  return (list || []).map(a => a && a.type === 'support_send' && actions ? { ...a, preview: actions.preview(a) || '' } : a);
}
module.exports.expand = expand;
