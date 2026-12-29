// All your mailboxes over IMAP (read) and SMTP (send), with app passwords.
// Works the same for Gmail and Zoho, so 50 accounts need no per-account app registration.
const { ImapFlow } = require('imapflow');
const nodemailer = require('nodemailer');
const { simpleParser } = require('mailparser');

const quietLogger = { debug() {}, info() {}, warn() {}, error() {} };

function client(acc, password) {
  const c = new ImapFlow({ host: acc.meta.imap, port: 993, secure: true, auth: { user: acc.meta.email, pass: password }, logger: quietLogger, socketTimeout: 30000, greetingTimeout: 15000 });
  // A dropped or slow connection becomes an error on that one call, never a crash of the whole app.
  c.on('error', () => {});
  return c;
}

async function withBox(acc, password, fn) {
  const c = client(acc, password);
  await c.connect();
  const lock = await c.getMailboxLock('INBOX');
  try { return await fn(c); } finally { lock.release(); await c.logout().catch(() => {}); }
}

async function test(acc, password) {
  return withBox(acc, password, async c => ({ ok: true, messages: c.mailbox.exists }));
}

function snippetOf(text) { return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 280); }

async function readList(c, uids, acc, limit) {
  const out = [];
  const pick = uids.slice(-limit);
  if (!pick.length) return out;
  for await (const m of c.fetch(pick, { uid: true, envelope: true, flags: true, source: { start: 0, maxLength: 12000 } }, { uid: true })) {
    let snippet = '', text = '', bulk = false;
    try { const parsed = await simpleParser(m.source); snippet = snippetOf(parsed.text || ''); text = String(parsed.text || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000); bulk = parsed.headers.has('list-unsubscribe') || parsed.headers.has('list-id') || /bulk|list/i.test(String(parsed.headers.get('precedence') || '')); } catch { /* partial message: headers only */ }
    const e = m.envelope || {};
    out.push({
      accountId: acc.id, account: acc.label, mailbox: acc.meta.email, uid: m.uid,
      from: (e.from && e.from[0]) ? `${e.from[0].name || ''} <${e.from[0].address || ''}>`.trim() : '', fromAddress: e.from && e.from[0] ? e.from[0].address : '',
      subject: e.subject || '(no subject)', date: e.date ? new Date(e.date).toISOString() : '', messageId: e.messageId || '',
      unread: !(m.flags && m.flags.has('\\Seen')), snippet, text, bulk
    });
  }
  return out;
}

// Unread mail from the last `hours` hours (peeking only: nothing gets marked as read).
async function unread(acc, password, { hours = 24, limit = 15 } = {}) {
  return withBox(acc, password, async c => {
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const uids = await c.search({ seen: false, since }, { uid: true }) || [];
    const list = await readList(c, uids, acc, limit);
    return list.filter(m => !m.date || new Date(m.date) >= since);
  });
}

async function search(acc, password, query, { limit = 10 } = {}) {
  return withBox(acc, password, async c => {
    const uids = await c.search({ or: [{ subject: query }, { from: query }, { body: query }] }, { uid: true }) || [];
    return readList(c, uids, acc, limit);
  });
}

// His own sent mail (newest first), to learn how he writes (#84). Only the text he wrote; nothing is changed.
async function sent(acc, password, { limit = 25 } = {}) {
  const c = client(acc, password);
  await c.connect();
  try {
    const boxes = await c.list();
    const box = boxes.find(b => b.specialUse === '\\Sent') || boxes.find(b => /^(sent|sent mail|sent items|sent messages)$/i.test(b.name));
    if (!box) return [];
    const lock = await c.getMailboxLock(box.path);
    try {
      const uids = (await c.search({ all: true }, { uid: true }) || []).slice(-limit);
      const out = [];
      if (!uids.length) return out;
      for await (const m of c.fetch(uids, { uid: true, source: { start: 0, maxLength: 20000 } }, { uid: true })) {
        try { const parsed = await simpleParser(m.source); if (parsed.text) out.push(String(parsed.text).slice(0, 4000)); } catch {}
      }
      return out.reverse();
    } finally { lock.release(); }
  } finally { await c.logout().catch(() => {}); }
}

// Bills, invoices, receipts and GST mails in one month (#25), with their PDFs. Peeks only: nothing is marked read.
const BILL_WORDS = ['invoice', 'bill', 'receipt', 'GST', 'payment received', 'payment successful', 'order confirmation'];
async function invoices(acc, password, { since, before, limit = 80 } = {}) {
  return withBox(acc, password, async c => {
    const seen = new Set();
    for (const w of BILL_WORDS) for (const u of (await c.search({ since, before, subject: w }, { uid: true }) || [])) seen.add(u);
    for (const u of (await c.search({ since, before, from: 'gst.gov.in' }, { uid: true }) || [])) seen.add(u);
    const uids = [...seen].sort((a, b) => a - b).slice(-limit);
    const out = [];
    if (!uids.length) return out;
    for await (const m of c.fetch(uids, { uid: true, envelope: true, source: { start: 0, maxLength: 6 * 1024 * 1024 } }, { uid: true })) {
      const e = m.envelope || {};
      let text = '', attachments = [];
      try {
        const p = await simpleParser(m.source);
        text = String(p.text || (p.html ? String(p.html).replace(/<(br|\/p|\/tr|\/div)[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, '  ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8377;|&#x20b9;/gi, '₹') : '')).slice(0, 30000);
        attachments = (p.attachments || []).filter(a => /pdf/i.test(a.contentType || '') || /\.pdf$/i.test(a.filename || '')).slice(0, 3)
          .map(a => ({ filename: a.filename || 'invoice.pdf', contentType: a.contentType, content: a.size < 5 * 1024 * 1024 ? a.content : null }));
      } catch { /* too big or broken: headers only */ }
      out.push({ mailbox: acc.meta.email, subject: e.subject || '', from: e.from && e.from[0] ? `${e.from[0].name || ''} <${e.from[0].address || ''}>`.trim() : '', fromAddress: e.from && e.from[0] ? e.from[0].address : '',
        date: e.date ? new Date(e.date).toISOString() : '', messageId: e.messageId || '', text, attachments });
    }
    return out;
  });
}

async function send(acc, password, { to, subject, body, inReplyTo, references }) {
  const t = nodemailer.createTransport({ host: acc.meta.smtp, port: 465, secure: true, auth: { user: acc.meta.email, pass: password } });
  const info = await t.sendMail({ from: acc.meta.email, to, subject, text: body, inReplyTo, references });
  return info.messageId;
}

// Everything that came in since a moment, read or not (peeking only), for the morning report.
async function since(acc, password, { at, limit = 40 } = {}) {
  return withBox(acc, password, async c => {
    const uids = await c.search({ since: new Date(at - 24 * 3600000) }, { uid: true }) || [];   // IMAP knows days only; the hour is checked here
    return (await readList(c, uids, acc, limit)).filter(m => m.date && Date.parse(m.date) >= at && String(m.fromAddress).toLowerCase() !== String(acc.meta.email).toLowerCase());
  });
}

// A reply put in the mailbox's own Drafts folder, so he sees it on his phone too. Nothing is sent.
async function withDrafts(acc, password, fn) {
  const c = client(acc, password); await c.connect();
  try {
    const boxes = await c.list(), box = boxes.find(b => b.specialUse === '\\Drafts') || boxes.find(b => /^drafts?$/i.test(b.name));
    if (!box) throw new Error('this mailbox has no Drafts folder');
    return await fn(c, box.path);
  } finally { await c.logout().catch(() => {}); }
}
async function draft(acc, password, { to, subject, body, inReplyTo, references }) {
  const MailComposer = require('nodemailer/lib/mail-composer');
  const messageId = `<jarvis-${require('crypto').randomUUID()}@${String(acc.meta.email).split('@')[1] || 'local'}>`;
  const raw = await new MailComposer({ from: acc.meta.email, to, subject, text: body, inReplyTo, references, messageId }).compile().build();
  return withDrafts(acc, password, async (c, path) => { await c.append(path, raw, ['\\Draft', '\\Seen']); return { messageId }; });
}
// Only ever the draft Jarvis wrote himself, found by its own id.
const draftUids = async (c, id) => /^<jarvis-/.test(id || '') ? await c.search({ header: { 'message-id': id } }, { uid: true }) || [] : [];
async function draftThere(acc, password, { messageId }) { return withDrafts(acc, password, async (c, path) => { const l = await c.getMailboxLock(path); try { return (await draftUids(c, messageId)).length > 0; } finally { l.release(); } }); }
async function dropDraft(acc, password, { messageId }) { return withDrafts(acc, password, async (c, path) => { const l = await c.getMailboxLock(path); try { const u = await draftUids(c, messageId); if (u.length === 1) await c.messageDelete(u, { uid: true }); return u.length; } finally { l.release(); } }); }

// Run something across many mailboxes, a few at a time, so 50 accounts don't open 50 connections at once.
async function acrossAccounts(accounts, getPassword, fn, { concurrency = 6, timeoutMs = 30000 } = {}) {
  const results = [], failed = [];
  let next = 0;
  async function worker() {
    while (next < accounts.length) {
      const acc = accounts[next++];
      try {
        const r = await Promise.race([fn(acc, getPassword(acc.id)), new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), timeoutMs))]);
        results.push(...(Array.isArray(r) ? r : [r]));
      } catch (e) { failed.push({ account: acc.label, error: friendlyError(e) }); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, accounts.length) }, worker));
  return { results, failed };
}

function friendlyError(e) {
  const m = String(e && (e.responseText || e.message) || e);
  if (/AUTHENTICATIONFAILED|Invalid credentials|authentication failed|535|Username and Password not accepted/i.test(m)) return 'sign-in refused: check the app password, and that IMAP is turned on';
  if (/ENOTFOUND|EAI_AGAIN/i.test(m)) return 'mail server not found: check the provider';
  if (/timed out|ETIMEDOUT/i.test(m)) return 'the server did not answer';
  return m.slice(0, 160);
}

module.exports = { since, draft, draftThere, dropDraft, invoices, BILL_WORDS, sent, test, unread, search, send, acrossAccounts, friendlyError };
