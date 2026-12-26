// Notifications and messages (#59): what came in on the PC, told briefly, and replies that only go after your OK.
// scripts/notifications.ps1 reads the Windows notifications; this decides which ones matter and how a reply is sent.
// Phone Link mirrors the phone's notifications onto the PC, so phone messages come in too.
const DEFAULT_APPS = 'WhatsApp, Teams, Outlook, Mail, Gmail, Telegram, Phone Link';
// Never announced: Jarvis himself, and Windows' own system notices.
const IGNORE = /^(jarvis|electron|windows|settings|microsoft store|security|windows security|onedrive|focus assist|notification)$/i;
const MAIL_APPS = /outlook|mail|gmail|zoho/i;

// One line from the script: { note } or { error } or { ready }.
function parseLine(line) {
  const s = String(line || '').trim();
  if (s === 'READY') return { ready: true };
  if (s.startsWith('ERROR')) {
    const rest = s.slice(5).trim();
    const denied = /^access\b/i.test(rest);
    return { error: denied ? "Windows isn't letting me read notifications. Turn on notification access for Jarvis in Settings › Privacy & security › Notifications." : 'Reading notifications failed: ' + rest, denied };
  }
  if (!s.startsWith('NOTE ')) return {};
  try {
    const n = JSON.parse(s.slice(5));
    return { note: { id: n.id, app: String(n.app || '').trim(), title: String(n.title || '').trim(), body: String(n.body || '').trim() } };
  } catch { return {}; }
}

// The apps you picked, as a list. "all" or "*" watches everything except Windows' own notices.
function watchedApps(cfg) {
  const raw = cfg && typeof cfg.notifyApps === 'string' ? cfg.notifyApps : DEFAULT_APPS;
  return raw.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
}
function isWatched(app, cfg) {
  if (!app || IGNORE.test(app)) return false;
  const list = watchedApps(cfg);
  if (list.some(a => a === '*' || /^all$/i.test(a))) return true;
  const low = app.toLowerCase();
  return list.some(a => low.includes(a.toLowerCase()));
}

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// What he says when one comes in: short, and only the first line of a long message.
function announce(n) {
  const who = n.title && n.title.toLowerCase() !== n.app.toLowerCase() ? ` from ${clip(n.title, 40)}` : '';
  const what = clip(n.body.split('\n')[0] || (who ? '' : n.title), 120);
  return `${n.app}${who}${what ? ': ' + what : ''}`;
}

// The fallback when no brain is free: who, never the message itself.
function whoSays(n) {
  const who = n.title && n.title.toLowerCase() !== n.app.toLowerCase() ? clip(n.title, 40) : 'Someone';
  return `${who} messaged you on ${n.app}.`;
}

// How a person triages messages: noise stays quiet, urgent things now, long ones in two lines at most.
const TRIAGE = `Sort these like a good personal assistant would, then brief him.
- Nothing needs him (promotions, OTPs, delivery spam, routine group chatter, "ok", stickers): answer exactly QUIET.
- Urgent (money or bank alerts, emergencies, family needing him, someone waiting for him right now, servers or sites down): start with URGENT:
- Otherwise start with NOTE:
Then say who and what about, one short sentence per person, like "Chaitanya messaged you on WhatsApp about tomorrow's meeting." A long message gets its point in at most two short sentences. Several from one group: just the main point. A link or file: say what it is. If they are waiting for an answer, end with "They're waiting for your reply." Never read messages word for word. Under 40 words.`;
function triage(out, items) {
  const t = String(out || '').trim();
  if (/^QUIET\b/i.test(t)) return { level: 'quiet', text: '' };
  const m = t.match(/^(URGENT|NOTE)\s*:\s*([\s\S]+)/i);
  if (m) return { level: m[1].toLowerCase() === 'urgent' ? 'urgent' : 'normal', text: m[2].trim() };
  if (t) return { level: 'normal', text: t };
  return { level: 'normal', text: items.length === 1 ? whoSays(items[0]) : `${items.length} new messages, from ${[...new Set(items.map(n => n.title || n.app))].slice(0, 3).join(', ')}.` };
}

// Keeps the last few, gives each a ref (N1, N2, …) so "reply to that" or "reply to Janu" can find it.
function createInbox({ max = 12, now = () => Date.now() } = {}) {
  let items = [], next = 1;
  return {
    // Returns the stored item, or null for a repeat (same app, sender and text within two minutes).
    add(n) {
      const t = now();
      if (items.some(i => i.app === n.app && i.title === n.title && i.body === n.body && t - i.at < 120000)) return null;
      const item = { ...n, ref: 'N' + next++, at: t };
      items.push(item);
      if (items.length > max) items = items.slice(-max);
      return item;
    },
    list: () => items.slice(),
    // "N3", a sender's name, an app's name, or "that / it / the last one" (the newest).
    find(ref) {
      const r = String(ref || '').trim().toLowerCase();
      const byRef = items.find(i => i.ref.toLowerCase() === r);
      if (byRef) return byRef;
      const newest = items.slice().reverse();
      if (!r || /^(that|it|this|last|the last one|latest|the latest|him|her|them)$/.test(r)) return newest[0] || null;
      return newest.find(i => i.title.toLowerCase().includes(r) || r.includes(i.title.toLowerCase()) && i.title) || newest.find(i => i.app.toLowerCase().includes(r)) || null;
    },
    // For the brain: what came in lately, newest last.
    context() {
      const t = now();
      return items.slice(-8).map(i => `${i.ref} · ${i.app} · ${i.title || '(no sender)'}: ${clip(i.body, 160)} (${Math.max(0, Math.round((t - i.at) / 60000))} min ago)`).join('\n');
    }
  };
}

// How a reply goes out. WhatsApp through Hermes when it's running (a real send, after your OK);
// otherwise a draft opens and you press send. Other apps: the reply is put on the clipboard and the app opened.
function replyRoute(item, { hermesReady = false } = {}) {
  const app = item.app || '';
  if (/whatsapp/i.test(app)) return hermesReady ? { via: 'hermes', request: `Send a WhatsApp message to ${item.title}` } : { via: 'whatsapp_draft' };
  if (/telegram/i.test(app) && hermesReady) return { via: 'hermes', request: `Send a Telegram message to ${item.title}` };
  if (MAIL_APPS.test(app)) return { via: 'email_reply' };
  return { via: 'clipboard' };
}

// The notify_check and notify_reply actions. Runs only after the approval card was answered yes.
// deps: inbox, hermesReady() → bool, hermes.ask, hub.reply, openExternal, copy(text), openApp(name)
function createNotifications({ inbox, hermesReady = async () => false, hermes, hub, openExternal, copy, openApp, sendInApp, summarize }) {
  return {
    check() {
      const items = inbox.list().slice(-5);
      if (!items.length) return 'Nothing new has come in.';
      if (!summarize) return items.map(i => announce(i)).join('. ') + '.';
      // A summary, not a read-out: who, what about, what's waiting on him.
      const data = items.map(n => `${n.app} | from: ${n.title || 'unknown'} | ${String(n.body).slice(0, 1200)}`).join('\n');
      return summarize(data, 'Say who messaged and what about, most important first, one short sentence each; skip promotions and OTPs unless nothing else came in. Say who is waiting for a reply. Never read messages word for word. Under 50 words.').catch(() => items.map(whoSays).join(' '));
    },
    async reply({ ref, text } = {}) {
      text = String(text || '').trim();
      if (!text) throw new Error('What should the reply say?');
      const item = inbox.find(ref);
      if (!item) throw new Error(`I don't have a message ${ref ? 'from ' + ref + ' ' : ''}in front of me.`);
      const route = replyRoute(item, { hermesReady: await hermesReady().catch(() => false) });
      const who = item.title || item.app;
      if (route.via === 'hermes') { await hermes.ask(`${route.request}: "${text}"`); return `Sent to ${who} on ${item.app}.`; }
      if (route.via === 'whatsapp_draft' && sendInApp && item.title) return sendInApp('whatsapp', item.title, text);
      if (route.via === 'whatsapp_draft') { await openExternal(`whatsapp://send?text=${encodeURIComponent(text)}`); return `The reply is ready in WhatsApp. Pick ${who} and press send.`; }
      if (route.via === 'email_reply') { if (!hub) throw new Error('Add the mailbox in Accounts first.'); return hub.reply({ ref: `latest mail from ${String(who).split(/\s+/)[0]}`, body: text }); }
      copy(text);
      if (openApp) await openApp(item.app).catch(() => {});
      return `I opened ${item.app} and put the reply on the clipboard. Paste it to ${who} and press send.`;
    }
  };
}

module.exports = { whoSays, TRIAGE, triage, DEFAULT_APPS, createNotifications, parseLine, watchedApps, isWatched, announce, createInbox, replyRoute };
