// Website security auditor (#18): checks only what any visitor's browser already sees on a website's home page,
// and writes a polite report Vijay can send as an offer. It never breaks in: one normal visit to the home page (and
// its plain http:// address), the certificate the site hands every visitor, and the public mail records (SPF, DMARC).
// No port scans, no guessing pages or passwords, no forms, no load.
const tls = require('tls');
const dns = require('dns').promises;

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "Check the security of acme.in" / "https://www.acme.in/about" -> https://www.acme.in/
function siteOf(input) {
  let s = String(input || '').trim().replace(/[.,!?]+$/, '');
  if (!s) throw new Error('Which website should I check?');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s); } catch { throw new Error(`"${input}" doesn't look like a website address.`); }
  if (!/\./.test(u.hostname) && u.hostname !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) throw new Error(`"${input}" doesn't look like a website address.`);
  return { url: `${u.protocol}//${u.host}/`, host: u.hostname, domain: u.hostname.replace(/^www\./, ''), https: u.protocol === 'https:' };
}

const HEADERS = [
  ['strict-transport-security', 'HSTS (always use HTTPS)', 'medium', 'Browsers may be tricked into the unencrypted version of the site.', 'Add a Strict-Transport-Security header (max-age of at least six months).'],
  ['content-security-policy', 'Content Security Policy', 'medium', 'Nothing limits which scripts can run, so an injected script would run freely.', 'Add a Content-Security-Policy header listing where scripts may load from.'],
  ['x-frame-options', 'Clickjacking protection', 'low', 'Other sites can show this site inside a frame and trick visitors into clicks.', "Add X-Frame-Options: SAMEORIGIN (or CSP frame-ancestors 'self')."],
  ['x-content-type-options', 'MIME sniffing protection', 'low', 'Browsers may guess file types, which attackers can abuse.', 'Add X-Content-Type-Options: nosniff.'],
  ['referrer-policy', 'Referrer policy', 'low', 'Full page addresses (which can include private details) leak to other sites.', 'Add Referrer-Policy: strict-origin-when-cross-origin.'],
  ['permissions-policy', 'Permissions policy', 'info', 'Embedded content could ask for camera, microphone or location.', 'Add a Permissions-Policy header turning off what the site does not use.']
];
const WEIGHT = { high: 25, medium: 12, low: 5, info: 1 };

// What a visitor sees -> findings. Pure, so it is tested without the internet.
function analyze({ site, status = 0, headers = {}, html = '', httpRedirects = null, cert = null, spf = null, dmarc = null, now = Date.now() }) {
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const F = [];
  const add = (severity, title, why, fix, ok = false) => F.push({ severity: ok ? 'ok' : severity, title, why, fix });
  // Encryption.
  if (!site.https) add('high', 'No HTTPS', 'Everything visitors send (forms, logins) travels unencrypted.', 'Install a free certificate (for example Let\'s Encrypt) and send all visitors to https://.');
  if (cert) {
    const days = Math.floor((new Date(cert.validTo).getTime() - now) / 86400000);
    if (cert.error) add('high', 'Certificate problem', `Browsers warn visitors: ${clip(cert.error, 120)}.`, 'Renew or reinstall the certificate for this exact address.');
    else if (days < 0) add('high', 'Certificate expired', `It expired ${-days} days ago; browsers show a full-page warning.`, 'Renew the certificate now and turn on automatic renewal.');
    else if (days <= 14) add('high', `Certificate expires in ${days} days`, 'When it lapses, visitors see a security warning and leave.', 'Renew it now and turn on automatic renewal.');
    else if (days <= 30) add('medium', `Certificate expires in ${days} days`, 'It will need renewing soon.', 'Check that automatic renewal is on.');
    else add('ok', `Certificate valid for ${days} more days`, `Issued by ${clip(cert.issuer || 'a trusted authority', 60)}.`, '', true);
  }
  if (site.https && httpRedirects === false) add('medium', 'The http:// address does not move visitors to https://', 'People who type the address without https stay unencrypted.', 'Redirect every http:// request to https:// (a 301 redirect).');
  // Headers.
  if (site.https || status) {
    for (const [k, name, sev, why, fix] of HEADERS) {
      if (k === 'x-frame-options' && /frame-ancestors/i.test(h['content-security-policy'] || '')) continue;
      if (h[k]) continue;
      if (k === 'strict-transport-security' && !site.https) continue;
      add(sev, `Missing ${name}`, why, fix);
    }
  }
  const server = [h.server, h['x-powered-by'], h['x-aspnet-version']].filter(Boolean).join(', ');
  if (/\d/.test(server)) add('low', 'Server software version shown', `Every visitor can see "${clip(server, 60)}", which tells attackers what to try.`, 'Hide version numbers in the server settings.');
  // What the page itself reveals.
  const page = String(html || '');
  const gen = (page.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i) || page.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']generator["']/i) || [])[1];
  if (gen && /\d/.test(gen)) add('medium', `Website software and version shown: ${clip(gen, 50)}`, 'Anyone can look up known weaknesses of that exact version.', 'Keep it updated and remove the version from the page (the "generator" tag).');
  if (/\/wp-content\/|\/wp-includes\//i.test(page)) {
    const vers = [...page.matchAll(/\/wp-content\/plugins\/([a-z0-9_-]+)\/[^"'?\s]*\?ver=([\d.]+)/gi)].map(m => `${m[1]} ${m[2]}`);
    const uniq = [...new Set(vers)].slice(0, 6);
    if (uniq.length) add('low', `WordPress plugins and versions visible (${uniq.length})`, `For example ${uniq.slice(0, 3).join(', ')}. Old plugins are the most common way WordPress sites get hacked.`, 'Keep plugins updated, remove unused ones, and hide version numbers from file links.');
  }
  if (site.https) {
    const mixed = [...page.matchAll(/<(?:script|img|iframe|link|source|video|audio)\b[^>]*\s(?:src|href)=["'](http:\/\/[^"']+)["']/gi)].map(m => m[1]);
    if (mixed.length) add('medium', `Mixed content: ${mixed.length} item${mixed.length === 1 ? '' : 's'} loaded without encryption`, `For example ${clip(mixed[0], 80)}. Browsers block some of it and show "Not fully secure".`, 'Load every image, script and style over https://.');
  }
  const forms = [...page.matchAll(/<form\b[^>]*action=["'](http:\/\/[^"']+)["']/gi)];
  if (forms.length) add('high', 'A form sends data unencrypted', `It posts to ${clip(forms[0][1], 80)}.`, 'Make every form submit to an https:// address.');
  // Mail records: can someone send email pretending to be this domain?
  if (spf !== null) {
    if (!spf) add('medium', 'No SPF record', 'Anyone can send email that looks like it comes from this domain.', 'Add an SPF record listing the services that send its email.');
    else if (/\+all\b/.test(spf)) add('high', 'SPF allows every server', 'The SPF record ends in +all, so it protects nothing.', 'End the SPF record with ~all or -all.');
    else add('ok', 'SPF record found', clip(spf, 100), '', true);
  }
  if (dmarc !== null) {
    if (!dmarc) add('medium', 'No DMARC record', 'Fake emails using this domain are not rejected, and the owner never hears about them.', 'Add a DMARC record (start with p=none and a report address, then tighten to quarantine).');
    else if (/p=none/i.test(dmarc)) add('low', 'DMARC is only watching (p=none)', 'Fake emails are reported but still delivered.', 'Move DMARC to p=quarantine once reports look clean.');
    else add('ok', 'DMARC record found', clip(dmarc, 100), '', true);
  }
  const issues = F.filter(f => f.severity !== 'ok');
  const score = Math.max(0, 100 - issues.reduce((t, f) => t + WEIGHT[f.severity], 0));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  const order = { high: 0, medium: 1, low: 2, info: 3, ok: 4 };
  F.sort((a, b) => order[a.severity] - order[b.severity]);
  return { site, findings: F, issues: issues.length, score, grade };
}

function spoken(r) {
  const top = r.findings.filter(f => f.severity === 'high' || f.severity === 'medium').slice(0, 3).map(f => f.title.charAt(0).toLowerCase() + f.title.slice(1));
  if (!r.issues) return `${r.site.domain} looks well set up: grade ${r.grade}. I've saved the report.`;
  return `${r.site.domain} gets ${/^[AEF]/.test(r.grade) ? 'an' : 'a'} ${r.grade}, with ${r.issues} thing${r.issues === 1 ? '' : 's'} to fix${top.length ? `; the main ones: ${top.join('; ')}` : ''}. The report is ready to send as an offer.`;
}

// A polite one-page report, to attach or paste into an email. Only what any visitor can see.
function reportHtml(r, { from = '', company = '', date = new Date() } = {}) {
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const color = { high: '#c0392b', medium: '#d68910', low: '#2471a3', info: '#7f8c8d', ok: '#1e8449' };
  const label = { high: 'Fix first', medium: 'Should fix', low: 'Good to fix', info: 'Note', ok: 'Good' };
  const rows = r.findings.map(f => `<tr><td><span style="color:${color[f.severity]};font-weight:600">${label[f.severity]}</span></td><td><b>${esc(f.title)}</b><br><span style="color:#555">${esc(f.why)}</span>${f.fix ? `<br><i>How to fix:</i> ${esc(f.fix)}` : ''}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Website security check: ${esc(r.site.domain)}</title>
<style>body{font:15px/1.5 Segoe UI,Arial,sans-serif;max-width:760px;margin:32px auto;padding:0 16px;color:#222}h1{font-size:24px;margin-bottom:4px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:10px 8px;vertical-align:top}td:first-child{width:110px;white-space:nowrap}.g{font-size:40px;font-weight:700}</style></head><body>
<h1>Website security check: ${esc(r.site.domain)}</h1><p style="color:#666">${esc(day)}${from ? ' · prepared by ' + esc(from) + (company ? ', ' + esc(company) : '') : ''}</p>
<p>Hello,</p><p>We took a quick look at <b>${esc(r.site.domain)}</b> the way any visitor's browser sees it. We did not log in, test passwords or try to break anything. Here is what we noticed, with a simple fix for each.</p>
<p><span class="g">${r.grade}</span> &nbsp;${r.issues ? `${r.issues} thing${r.issues === 1 ? '' : 's'} worth fixing` : 'Nothing urgent found'} (score ${r.score} out of 100)</p>
<table>${rows}</table>
<p>Most of these take under an hour to fix. ${from ? `If you'd like, we would be happy to help put them right. Just reply to this email.` : ''}</p>
<p style="color:#888;font-size:12px">This check only looked at public information: the home page, its security certificate and the domain's public email records.</p></body></html>`;
}

// The network side: one ordinary visit, the certificate, the mail records. Each part can fail on its own.
async function look(site, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const t = () => AbortSignal.timeout(timeoutMs);
  let status = 0, headers = {}, html = '', finalUrl = site.url;
  const res = await fetchImpl(site.url, { redirect: 'follow', signal: t(), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Jarvis site check' } });
  status = res.status; finalUrl = res.url || site.url;
  res.headers.forEach((v, k) => { headers[k] = v; });
  html = (await res.text()).slice(0, 600000);
  let httpRedirects = null;
  if (site.https) {
    try { const r2 = await fetchImpl(site.url.replace(/^https:/, 'http:'), { redirect: 'manual', signal: t() }); const loc = r2.headers.get('location') || ''; httpRedirects = r2.status >= 300 && r2.status < 400 && /^https:/i.test(loc); } catch { httpRedirects = null; }
  }
  const cert = site.https ? await new Promise(resolve => {
    const s = tls.connect({ host: site.host, port: Number(new URL(site.url).port) || 443, servername: site.host, timeout: timeoutMs }, () => {
      const c = s.getPeerCertificate(); resolve({ validTo: c.valid_to, issuer: (c.issuer && (c.issuer.O || c.issuer.CN)) || '', error: s.authorized ? '' : String(s.authorizationError || '') }); s.end();
    });
    s.on('error', e => resolve({ validTo: 0, error: e.message })); s.on('timeout', () => { s.destroy(); resolve(null); });
  }) : null;
  const txt = async name => { try { return (await dns.resolveTxt(name)).map(r => r.join('')); } catch (e) { return /ENODATA|ENOTFOUND/.test(e.code || '') ? [] : null; } };
  const isIp = /^[\d.]+$|^localhost$/.test(site.host);
  const root = isIp ? null : await txt(site.domain);
  const dm = isIp ? null : await txt('_dmarc.' + site.domain);
  const spf = root === null ? null : (root.find(r => /^v=spf1/i.test(r)) || '');
  const dmarc = dm === null ? null : (dm.find(r => /^v=DMARC1/i.test(r)) || '');
  return { status, headers, html, finalUrl, httpRedirects, cert, spf, dmarc };
}

async function audit(input, opts = {}) {
  const site = siteOf(input);
  let seen;
  try { seen = await look(site, opts); } catch (e) { throw new Error(`I couldn't open ${site.domain}: ${clip(e.cause && e.cause.code || e.message, 80)}.`); }
  return analyze({ site, ...seen, now: opts.now || Date.now() });
}

module.exports = { siteOf, analyze, spoken, reportHtml, look, audit };
