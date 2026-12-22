// Every connected account in one place: mailboxes, GitHub, Azure, Hostinger.
// Secrets (app passwords, tokens) are encrypted with Windows' own protection (Electron safeStorage / DPAPI)
// and never leave the main process. The Accounts window only ever sees labels and public details.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = ['email', 'github', 'azure', 'hostinger', 'login'];   // login: a saved app or site login he lets Jarvis type

// Mail server presets. Zoho business (custom domain) mail uses the "pro" servers; Indian accounts use .in.
const MAIL_PRESETS = {
  'zoho-in-business': { name: 'Zoho Mail, business (India)', imap: 'imappro.zoho.in', smtp: 'smtppro.zoho.in' },
  'zoho-in':          { name: 'Zoho Mail, personal (India)', imap: 'imap.zoho.in', smtp: 'smtp.zoho.in' },
  'zoho-business':    { name: 'Zoho Mail, business (global)', imap: 'imappro.zoho.com', smtp: 'smtppro.zoho.com' },
  'zoho':             { name: 'Zoho Mail, personal (global)', imap: 'imap.zoho.com', smtp: 'smtp.zoho.com' },
  'gmail':            { name: 'Gmail / Google Workspace', imap: 'imap.gmail.com', smtp: 'smtp.gmail.com' },
  'custom':           { name: 'Other (enter servers)', imap: '', smtp: '' }
};

// "email, app-password, provider, label" per line -> accounts. Provider and label are optional.
function parseBulkEmails(text, defaultProvider = 'zoho-in-business') {
  const out = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [email, password, provider, ...rest] = line.split(/\s*[,\t;]\s*/);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) { errors.push(`Line ${i + 1}: "${email || ''}" is not an email address`); return; }
    if (!password) { errors.push(`Line ${i + 1}: no app password for ${email}`); return; }
    const p = provider && MAIL_PRESETS[provider.toLowerCase()] ? provider.toLowerCase() : (/@(gmail|googlemail)\.com$/i.test(email) ? 'gmail' : defaultProvider);
    out.push({ type: 'email', label: rest.join(' ') || email.split('@')[0], meta: { email: email.toLowerCase(), provider: p, imap: MAIL_PRESETS[p].imap, smtp: MAIL_PRESETS[p].smtp }, secret: password.replace(/\s+/g, '') });
  });
  return { accounts: out, errors };
}

function createStore(dir, vault) {
  const file = path.join(dir, 'accounts.json');
  let items = [];
  try { items = JSON.parse(fs.readFileSync(file, 'utf8')).accounts || []; } catch { items = []; }
  const save = () => fs.writeFileSync(file, JSON.stringify({ accounts: items }, null, 2));
  const pub = a => ({ id: a.id, type: a.type, label: a.label, meta: a.meta || {}, status: a.status || null, forUpdates: Boolean(a.forUpdates), added: a.added });

  return {
    TYPES, MAIL_PRESETS,
    list(type) { return items.filter(a => !type || a.type === type).map(pub); },
    get(id) { const a = items.find(x => x.id === id); return a ? pub(a) : null; },
    find(type, label) {
      const want = String(label || '').toLowerCase().trim();
      const pool = items.filter(a => a.type === type);
      if (!want || want === 'all') return pool.map(pub);
      const hit = pool.filter(a => a.label.toLowerCase() === want || (a.meta.email || '').toLowerCase() === want || (a.meta.login || '').toLowerCase() === want || (a.meta.subscriptionName || '').toLowerCase() === want);
      return (hit.length ? hit : pool.filter(a => a.label.toLowerCase().includes(want) || (a.meta.email || '').includes(want))).map(pub);
    },
    add({ type, label, meta = {}, secret = '' }) {
      if (!TYPES.includes(type)) throw new Error('Unknown account type');
      if (type === 'email' && items.some(a => a.type === 'email' && a.meta.email === meta.email)) {
        const a = items.find(x => x.type === 'email' && x.meta.email === meta.email);
        a.label = label || a.label; a.meta = { ...a.meta, ...meta }; if (secret) a.secret = vault.enc(secret); a.status = null; save(); return pub(a);
      }
      const a = { id: crypto.randomUUID(), type, label: String(label || type).slice(0, 60), meta, secret: secret ? vault.enc(secret) : '', added: new Date().toISOString() };
      items.push(a); save(); return pub(a);
    },
    update(id, patch) {
      const a = items.find(x => x.id === id); if (!a) throw new Error('Account not found');
      if (patch.label) a.label = String(patch.label).slice(0, 60);
      if (patch.meta) a.meta = { ...a.meta, ...patch.meta };
      if (patch.secret) a.secret = vault.enc(patch.secret);
      if ('status' in patch) a.status = patch.status;
      if ('forUpdates' in patch) { items.forEach(x => { if (x.type === 'github') x.forUpdates = false; }); a.forUpdates = Boolean(patch.forUpdates); }
      save(); return pub(a);
    },
    remove(id) { items = items.filter(a => a.id !== id); save(); },
    secret(id) { const a = items.find(x => x.id === id); return a && a.secret ? vault.dec(a.secret) : ''; },
    updateToken() { const a = items.find(x => x.type === 'github' && x.forUpdates); return a && a.secret ? vault.dec(a.secret) : ''; },
    // What the brain may know: labels and public details only, never secrets.
    describe() {
      const by = t => items.filter(a => a.type === t);
      const parts = [];
      if (by('email').length) parts.push(`Mailboxes (${by('email').length}): ` + by('email').map(a => `${a.label} <${a.meta.email}>`).join(', '));
      if (by('github').length) parts.push('GitHub: ' + by('github').map(a => `${a.label}${a.meta.login ? ' (@' + a.meta.login + ')' : ''}`).join(', '));
      if (by('azure').length) parts.push('Azure: ' + by('azure').map(a => `${a.label} (${a.meta.subscriptionName || a.meta.subscriptionId})`).join(', '));
      if (by('hostinger').length) parts.push('Hostinger: ' + by('hostinger').map(a => a.label).join(', '));
      if (by('login').length) parts.push('Saved logins Jarvis can type into apps (with his OK): ' + by('login').map(a => a.label).join(', '));
      return parts.length ? parts.join('\n') : 'No accounts connected yet (the user can add them from the Accounts window).';
    }
  };
}

module.exports = { createStore, parseBulkEmails, MAIL_PRESETS, TYPES };
