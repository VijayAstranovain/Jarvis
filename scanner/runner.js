// The Kali scanner's command builder and output parsers (phase 2 of authorized security testing).
// This turns an allowed scan step into the exact tool command to run, and the tool's output into findings.
// It is PURE (no spawning here), so every command and parser is unit-tested. The server (server.js) runs inside
// the Kali container and only ever calls this for a step the gate (src/pentest.js) has already ALLOWED.
//
// Safety built in here, not bolted on:
//   - the target is validated to a strict shape (host, IP or CIDR) before it ever reaches a command;
//   - every command is an argv ARRAY run with spawn (no shell), so a target can't inject extra commands;
//   - scans are rate-limited and use non-destructive flags; intrusive/DoS templates are excluded.

const path = require('path');

// A target is only ever a hostname, an IPv4, an IPv4/CIDR, or one of those with a port. Nothing else — no spaces,
// no shell characters, no scheme. The gate decides authorization; this decides it is even a safe string to pass.
function validTarget(t) {
  const s = String(t || '').trim().toLowerCase().replace(/\.$/, '');
  if (!s || s.length > 253) return null;
  if (!/^[a-z0-9.:/_-]+$/.test(s)) return null;                 // allowed characters only
  const host = s.replace(/:\d+$/, '');
  const okHost = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host);       // hostname
  const okIp = /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(host); // IPv4 or CIDR
  return (okHost || okIp) ? s : null;
}
// A web step needs a URL; keep the scheme/host/port, drop anything else.
function toUrl(t) {
  const v = validTarget(t); if (!v) return null;
  const hasPort = /:\d+$/.test(v);
  return (hasPort && /:443$/.test(v)) || !hasPort ? `https://${v.replace(/:443$/, '')}/` : `http://${v}/`;
}
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };

// ---- parsers: tool output -> findings. Each returns { findings: [{title, severity, detail}], summary }.
function parseNmapXml(xml) {
  const findings = []; const open = [];
  for (const m of String(xml).matchAll(/<port protocol="(\w+)" portid="(\d+)">\s*<state state="(\w+)"[^>]*\/>(?:\s*<service name="([^"]*)"(?:[^>]*product="([^"]*)")?(?:[^>]*version="([^"]*)")?)?/g)) {
    const [, proto, port, state, name, product, version] = m;
    if (state !== 'open') continue;
    const svc = [name, product, version].filter(Boolean).join(' ');
    open.push(`${port}/${proto}${svc ? ' ' + svc : ''}`);
    findings.push({ title: `Open port ${port}/${proto}${name ? ' (' + name + ')' : ''}`, severity: 'info', detail: svc || `${port}/${proto} is open` });
  }
  return { findings, summary: open.length ? `Open: ${open.join(', ')}` : 'No open ports found in range.' };
}
function parseNmapTls(out) {
  const findings = []; const s = String(out);
  let m = s.match(/Not valid after:\s*([0-9T:\s-]+)/); if (m) { const days = Math.floor((Date.parse(m[1]) - Date.now()) / 86400000); if (!isNaN(days)) findings.push({ title: days < 0 ? 'TLS certificate expired' : days < 21 ? `TLS certificate expires in ${days} days` : 'TLS certificate valid', severity: days < 0 ? 'high' : days < 21 ? 'medium' : 'info', detail: `Not valid after ${m[1].trim()}` }); }
  if (/SSLv3|TLSv1\.0|TLSv1\.1/.test(s) && /least strength: [CDF]/.test(s)) findings.push({ title: 'Weak TLS protocol or cipher offered', severity: 'medium', detail: 'An old protocol (TLS 1.0/1.1/SSLv3) or a weak cipher is accepted.' });
  return { findings, summary: findings.map(f => f.title).join('; ') || 'TLS looks current.' };
}
function parseNucleiJsonl(out) {
  const findings = [];
  for (const line of String(out).split(/\r?\n/)) {
    if (!line.trim()) continue; let j; try { j = JSON.parse(line); } catch { continue; }
    const info = j.info || {};
    findings.push({ title: info.name || j['template-id'] || 'Finding', severity: (info.severity || 'info').toLowerCase(), detail: clip([j['matched-at'] || j.host, Array.isArray(info.reference) ? info.reference[0] : ''].filter(Boolean).join(' '), 160) });
  }
  const bySev = s => findings.filter(f => f.severity === s).length;
  return { findings, summary: findings.length ? `${findings.length} finding(s): ${['critical', 'high', 'medium', 'low'].map(s => `${bySev(s)} ${s}`).filter(x => !x.startsWith('0')).join(', ') || 'info only'}` : 'No known-vulnerability templates matched.' };
}
function parseWhatweb(out) {
  const findings = []; let j; try { j = JSON.parse(out); } catch {}
  const plugins = (Array.isArray(j) && j[0] && j[0].plugins) || {};
  const tech = Object.entries(plugins).map(([k, v]) => k + (v && v.version ? ' ' + [].concat(v.version).join('/') : '')).slice(0, 25);
  for (const [k, v] of Object.entries(plugins)) if (v && v.version) findings.push({ title: `${k} ${[].concat(v.version).join('/')} in use`, severity: 'info', detail: 'Visible software version; check it is current and patched.' });
  return { findings, summary: tech.length ? `Tech: ${tech.join(', ')}` : 'No technology fingerprinted.' };
}
function parseFfuf(out) {
  const findings = []; let j; try { j = JSON.parse(out); } catch {}
  for (const r of (j && j.results) || []) findings.push({ title: `Path found: ${r.input && r.input.FUZZ ? '/' + r.input.FUZZ : r.url}`, severity: r.status === 403 ? 'low' : 'info', detail: `HTTP ${r.status}, ${r.length} bytes` });
  return { findings, summary: findings.length ? `${findings.length} path(s) found.` : 'No extra paths found.' };
}
function parseSqlmap(out) {
  const s = String(out); const findings = [];
  if (/is vulnerable|sqlmap identified the following injection/i.test(s)) findings.push({ title: 'SQL injection confirmed', severity: 'critical', detail: 'A parameter is injectable. Fix with parameterized queries.' });
  return { findings, summary: findings.length ? 'SQL injection confirmed.' : 'No SQL injection confirmed.' };
}
function parseWhois(out) { return { findings: [], summary: clip(String(out).split(/\r?\n/).filter(l => /registrar|expiry|expiration|name server/i.test(l)).slice(0, 5).join(' | ') || 'WHOIS returned.', 240) }; }

// ---- the command for each step. rps = requests/sec cap; wordlist for path discovery.
// Returns { cmd, args, parse, timeoutMs } or throws for a bad target. spawn(cmd, args) — never a shell string.
const WORDLIST = process.env.SCAN_WORDLIST || '/usr/share/wordlists/dirb/common.txt';
function build(stepId, target, { rps = 20, wordlist = WORDLIST } = {}) {
  const v = validTarget(target); if (!v) throw new Error(`Unsafe or malformed target: ${clip(String(target), 60)}`);
  const url = toUrl(v); const host = v.replace(/:\d+$/, '');
  const rate = Math.max(1, Math.min(200, Math.floor(rps)));
  switch (stepId) {
    case 'recon_dns':     return { cmd: 'whois', args: [host], parse: parseWhois, timeoutMs: 30000 };
    case 'recon_surface': return { cmd: 'whatweb', args: ['--color=never', '-a', '1', '--log-json=-', url], parse: parseWhatweb, timeoutMs: 60000 };
    case 'port_scan':     return { cmd: 'nmap', args: ['-sT', '-Pn', '--top-ports', '1000', '-T3', '--max-rate', String(rate * 10), '-oX', '-', host], parse: parseNmapXml, timeoutMs: 300000 };
    case 'tls_check':     return { cmd: 'nmap', args: ['-Pn', '-p', '443', '--script', 'ssl-cert,ssl-enum-ciphers', host], parse: parseNmapTls, timeoutMs: 120000 };
    case 'vuln_scan':     return { cmd: 'nuclei', args: ['-u', url, '-severity', 'low,medium,high,critical', '-etags', 'dos,intrusive,fuzz,brute-force', '-rl', String(rate), '-jsonl', '-silent', '-no-color', '-timeout', '10'], parse: parseNucleiJsonl, timeoutMs: 600000 };
    case 'web_scan':      return { cmd: 'nikto', args: ['-h', url, '-Tuning', '123bde', '-maxtime', '180s', '-nointeractive', '-ask', 'no'], parse: () => ({ findings: [], summary: 'Web scan complete (see raw).' }), timeoutMs: 240000 };
    case 'dir_brute':     return { cmd: 'ffuf', args: ['-u', url.replace(/\/$/, '') + '/FUZZ', '-w', wordlist, '-mc', '200,204,301,302,307,401,403', '-rate', String(rate), '-t', '20', '-of', 'json', '-o', '/dev/stdout', '-s'], parse: parseFfuf, timeoutMs: 300000 };
    case 'exploit_verify':return { cmd: 'sqlmap', args: ['-u', url, '--batch', '--level', '1', '--risk', '1', '--technique=B', '--smart', '--crawl=0', '--flush-session'], parse: parseSqlmap, timeoutMs: 600000 };
    default: throw new Error(`No command for step "${stepId}".`);
  }
}

module.exports = { build, validTarget, toUrl, parseNmapXml, parseNmapTls, parseNucleiJsonl, parseWhatweb, parseFfuf, parseSqlmap, parseWhois };
