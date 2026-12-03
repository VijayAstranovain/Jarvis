// All your mailboxes over IMAP (read) and SMTP (send), with app passwords.
// Works the same for Gmail and Zoho, so 50 accounts need no per-account app registration.
const { ImapFlow } = require('imapflow');
const nodemailer = require('nodemailer');
const { simpleParser } = require('mailparser');

const quietLogger = { debug() {}, info() {}, warn() {}, error() {} };

function client(acc, password) {
  return new ImapFlow({ host: acc.meta.imap, port: 993, secure: true, auth: { user: acc.meta.email, pass: password }, logger: quietLogger, socketTimeout: 30000, greetingTimeout: 15000 });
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
    let snippet = '';
    try { const parsed = await simpleParser(m.source); snippet = snippetOf(parsed.text || ''); } catch { /* partial message: headers only */ }
    const e = m.envelope || {};
    out.push({
      accountId: acc.id, account: acc.label, mailbox: acc.meta.email, uid: m.uid,
      from: (e.from && e.from[0]) ? `${e.from[0].name || ''} <${e.from[0].address || ''}>`.trim() : '', fromAddress: e.from && e.from[0] ? e.from[0].address : '',
      subject: e.subject || '(no subject)', date: e.date ? new Date(e.date).toISOString() : '', messageId: e.messageId || '',
      unread: !(m.flags && m.flags.has('\\Seen')), snippet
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

async function send(acc, password, { to, subject, body, inReplyTo, references }) {
  const t = nodemailer.createTransport({ host: acc.meta.smtp, port: 465, secure: true, auth: { user: acc.meta.email, pass: password } });
  const info = await t.sendMail({ from: acc.meta.email, to, subject, text: body, inReplyTo, references });
  return info.messageId;
}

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

module.exports = { test, unread, search, send, acrossAccounts, friendlyError };
