// Cyber security guard (#19): watches Vijay's OWN things only: this PC, his own domains and his own servers (the
// ones he lists in Settings › Cyber guard), and whether his own email addresses turn up in known data leaks.
// It reports in plain words and fixes only after his OK. It never touches anything he hasn't listed as his.
const net = require('net');
const tls = require('tls');

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const list = s => String(s || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(x => /^[a-z0-9.-]+$/.test(x) && /\./.test(x) || x === 'localhost');

// Ports that should never be open to the whole internet on a server, and why.
const RISKY_PORTS = {
  21: 'FTP (passwords travel unencrypted)', 23: 'Telnet (passwords travel unencrypted)', 3389: 'Remote Desktop (a top target for break-ins)',
  3306: 'MySQL database', 5432: 'PostgreSQL database', 6379: 'Redis (often has no password)', 27017: 'MongoDB database', 9200: 'Elasticsearch',
  11211: 'Memcached', 5900: 'VNC remote screen', 445: 'Windows file sharing', 2375: 'Docker without encryption (full control of the server)'
};

// The fixes Jarvis can do on this PC, each only after his OK.
const FIXES = {
  defender_update: { say: 'update Windows Security’s virus definitions', ps: 'Update-MpSignature; "Virus definitions updated."' },
  defender_scan: { say: 'run a quick virus scan', ps: 'Start-MpScan -ScanType QuickScan; "Quick scan finished."' },
  windows_update: { say: 'open Windows Update', url: 'ms-settings:windowsupdate' },
  firewall: { say: 'open the firewall settings', url: 'windowsdefender://network/' }
};

// What was gathered -> findings, worst first. Pure, so it is tested without Windows or the internet.
function analyze({ pc = null, domains = [], servers = [], leaks = [], now = Date.now() }) {
  const F = [];
  const add = (severity, area, title, fix = '', action = '') => F.push({ severity, area, title, fix, action });
  if (pc) {
    if (pc.error) add('info', 'This PC', `I couldn't read this PC's security status: ${clip(pc.error, 80)}.`);
    else {
      if (pc.antivirus === false) add('high', 'This PC', 'Virus protection is off.', 'Turn on real-time protection in Windows Security.', 'firewall');
      if (pc.realtime === false && pc.antivirus !== false) add('high', 'This PC', 'Real-time virus protection is off.', 'Turn it back on in Windows Security.');
      if (Number(pc.signatureAgeDays) > 3) add('medium', 'This PC', `Virus definitions are ${pc.signatureAgeDays} days old.`, 'Update them.', 'defender_update');
      if (Number(pc.lastScanDays) > 14) add('low', 'This PC', `No virus scan for ${pc.lastScanDays} days.`, 'Run a quick scan.', 'defender_scan');
      if (Array.isArray(pc.firewallOff) && pc.firewallOff.length) add('high', 'This PC', `The firewall is off for ${pc.firewallOff.join(' and ')} networks.`, 'Turn it on.', 'firewall');
      if (Number(pc.updatesPending) > 0) add(pc.updatesPending >= 5 ? 'medium' : 'low', 'This PC', `${pc.updatesPending} Windows update${pc.updatesPending === 1 ? '' : 's'} waiting.`, 'Install them.', 'windows_update');
      if (Number(pc.daysSinceUpdate) > 30) add('medium', 'This PC', `Windows hasn't installed an update for ${pc.daysSinceUpdate} days.`, 'Check Windows Update.', 'windows_update');
      if (Number(pc.failedSignIns) >= 5) add('high', 'This PC', `${pc.failedSignIns} failed sign-ins on this PC in the last day.`, 'If that wasn’t you, change your Windows password.');
    }
  }
  for (const d of domains) {
    if (d.error) { add('medium', d.name, `I couldn't check ${d.name}'s certificate: ${clip(d.error, 80)}.`); continue; }
    const days = Math.floor((new Date(d.validTo).getTime() - now) / 86400000);
    if (days < 0) add('high', d.name, `${d.name}'s certificate expired ${-days} days ago.`, 'Renew it now.');
    else if (days <= 14) add('high', d.name, `${d.name}'s certificate expires in ${days} days.`, 'Renew it and turn on automatic renewal.');
    else if (days <= 30) add('low', d.name, `${d.name}'s certificate expires in ${days} days.`, 'Check automatic renewal is on.');
    if (d.domainExpires) {
      const dd = Math.floor((new Date(d.domainExpires).getTime() - now) / 86400000);
      if (dd <= 30) add(dd <= 7 ? 'high' : 'medium', d.name, `The domain ${d.name} ${dd < 0 ? 'has expired' : `expires in ${dd} days`}.`, 'Renew it with your registrar.');
    }
  }
  for (const s of servers) {
    const bad = (s.open || []).filter(p => RISKY_PORTS[p]);
    if (s.error) add('info', s.host, `I couldn't reach ${s.host}: ${clip(s.error, 60)}.`);
    else if (bad.length) add(bad.some(p => [23, 2375, 6379, 27017, 9200, 11211].includes(p)) ? 'high' : 'medium', s.host, `${s.host} has ${bad.length === 1 ? 'a door' : bad.length + ' doors'} open to the whole internet: ${bad.map(p => `${p}, ${RISKY_PORTS[p]}`).join('; ')}.`, 'Close them in the server firewall, or allow only your own IP address.');
  }
  for (const l of leaks) {
    if (l.error) { add('info', l.email, `I couldn't check ${l.email} for leaks: ${clip(l.error, 60)}.`); continue; }
    if (l.breaches && l.breaches.length) add(l.breaches.length >= 3 ? 'high' : 'medium', l.email, `${l.email} appears in ${l.breaches.length} known data leak${l.breaches.length === 1 ? '' : 's'}${l.breaches.length ? ` (${l.breaches.slice(0, 3).join(', ')}${l.breaches.length > 3 ? ', …' : ''})` : ''}.`, 'Change that password anywhere you used it, and turn on two-step sign-in.');
  }
  const order = { high: 0, medium: 1, low: 2, info: 3 };
  return F.sort((a, b) => order[a.severity] - order[b.severity]);
}

function spoken(findings, { checked = '' } = {}) {
  const real = findings.filter(f => f.severity !== 'info');
  if (!real.length) return `All clear${checked ? ` on ${checked}` : ''}. Nothing needs you.`;
  const high = real.filter(f => f.severity === 'high');
  const top = (high.length ? high : real).slice(0, 3).map(f => f.title.replace(/\.$/, ''));
  const fixable = real.filter(f => f.action);
  return `${real.length === 1 ? 'One thing' : real.length + ' things'} to look at${high.length ? `, ${high.length} urgent` : ''}: ${top.join('; ')}.${fixable.length ? ` I can ${FIXES[fixable[0].action].say} for you; just say so.` : ''}`;
}

// --- gathering (each part fails on its own) ---
const PC_PS = `$ErrorActionPreference='SilentlyContinue'
$o=[ordered]@{}
$m=Get-MpComputerStatus
if ($m) { $o.antivirus=[bool]$m.AntivirusEnabled; $o.realtime=[bool]$m.RealTimeProtectionEnabled; $o.signatureAgeDays=[int]$m.AntivirusSignatureAge; $o.lastScanDays=[int]$m.QuickScanAge }
$o.firewallOff=@(Get-NetFirewallProfile | Where-Object { -not $_.Enabled } | ForEach-Object { $_.Name })
# Asking Windows Update can take minutes: at most one, then skip it.
$j=Start-Job { (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search('IsInstalled=0 and IsHidden=0 and Type=''Software''').Updates.Count }
if (Wait-Job $j -Timeout 60) { $n=Receive-Job $j; if ($n -ne $null) { $o.updatesPending=[int]$n } }; Remove-Job $j -Force
$h=Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 1
if ($h -and $h.InstalledOn) { $o.daysSinceUpdate=[int]((Get-Date)-$h.InstalledOn).TotalDays }
try { $o.failedSignIns=@(Get-WinEvent -FilterHashtable @{LogName='Security';Id=4625;StartTime=(Get-Date).AddDays(-1)} -MaxEvents 200).Count } catch {}
$o | ConvertTo-Json -Compress`;

function certOf(host, { port = 443, timeoutMs = 10000 } = {}) {
  return new Promise(resolve => {
    const s = tls.connect({ host, port, servername: host, timeout: timeoutMs }, () => { const c = s.getPeerCertificate(); resolve({ name: host, validTo: c.valid_to, error: s.authorized ? '' : String(s.authorizationError || '') }); s.end(); });
    s.on('error', e => resolve({ name: host, error: e.code || e.message }));
    s.on('timeout', () => { s.destroy(); resolve({ name: host, error: 'no answer' }); });
  });
}

// Only on servers he listed as his own: is each risky port reachable from here?
function portsOf(host, { ports = Object.keys(RISKY_PORTS).map(Number), timeoutMs = 2500 } = {}) {
  const one = port => new Promise(resolve => {
    const s = net.connect({ host, port });
    const done = open => { s.destroy(); resolve(open ? port : 0); };
    s.setTimeout(timeoutMs, () => done(false)); s.on('connect', () => done(true)); s.on('error', () => done(false));
  });
  return Promise.all(ports.map(one)).then(r => ({ host, open: r.filter(Boolean) }));
}

// Have I Been Pwned (needs his own key, Settings › Cyber guard): which known leaks contain his address.
async function leaksOf(email, key, { fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=true`, { headers: { 'hibp-api-key': key, 'user-agent': 'Jarvis' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return { email, breaches: [] };
  if (!r.ok) return { email, error: r.status === 401 ? 'the leak-check key was refused' : `the leak service said ${r.status}` };
  return { email, breaches: (await r.json()).map(b => b.Name) };
}

function createGuard({ getConfig, ps, emails = () => [], hostingDomains = async () => [], log = () => {}, fetchImpl = fetch }) {
  let last = [];
  async function check({ what = 'all' } = {}) {
    const cfg = getConfig();
    const want = w => what === 'all' || what === w;
    const parts = [];
    let pc = null;
    if (want('pc')) { try { pc = process.platform === 'win32' ? JSON.parse(await ps(PC_PS, 120000) || '{}') : { error: 'this check needs Windows' }; } catch (e) { pc = { error: e.message }; } parts.push('this PC'); }
    let domains = [];
    if (want('domains')) {
      const names = list(cfg.guardDomains);
      const expiries = await hostingDomains().catch(() => []);   // Hostinger knows when his domains expire
      domains = await Promise.all(names.map(n => certOf(n).then(c => ({ ...c, domainExpires: (expiries.find(e => e.name === n.replace(/^www\./, '')) || {}).expires }))));
      if (names.length) parts.push(names.length === 1 ? names[0] : `${names.length} domains`);
    }
    let servers = [];
    if (want('servers')) { const hosts = list(cfg.guardServers); servers = await Promise.all(hosts.map(h => portsOf(h).catch(e => ({ host: h, error: e.message })))); if (hosts.length) parts.push(hosts.length === 1 ? hosts[0] : `${hosts.length} servers`); }
    let leaks = [];
    if (want('leaks') && cfg.hibpApiKey) { leaks = []; for (const e of emails().slice(0, 20)) { leaks.push(await leaksOf(e, cfg.hibpApiKey, { fetchImpl }).catch(x => ({ email: e, error: x.message }))); await new Promise(r => setTimeout(r, 1600)); } if (leaks.length) parts.push('your email addresses'); }
    last = analyze({ pc, domains, servers, leaks });
    log(`guard: ${last.length} findings`);
    return { findings: last, checked: parts.join(', ').replace(/, ([^,]*)$/, ' and $1') };
  }
  return {
    check,
    last: () => last.slice(),
    async say(a) { const r = await check(a); return spoken(r.findings, r); },
    // A fix on this PC, only ever run after his OK (the action is risky).
    async fix({ fix = '' } = {}) {
      const f = FIXES[fix]; if (!f) throw new Error(`I can ${Object.values(FIXES).map(x => x.say).join(', or ')}.`);
      if (f.url) return { open: f.url, said: `Opened. ${fix === 'windows_update' ? 'Press Install there.' : 'Turn it on there.'}` };
      if (process.platform !== 'win32') throw new Error('That fix needs Windows.');
      return { said: String(await ps(f.ps, 900000)).trim() || 'Done.' };
    }
  };
}

module.exports = { analyze, spoken, createGuard, list, certOf, portsOf, leaksOf, RISKY_PORTS, FIXES, PC_PS };
