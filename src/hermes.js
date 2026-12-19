// Hermes (Nous Research Hermes Agent, MIT): Jarvis's back office.
// Jarvis stays the face, voice and Windows layer, and Claude Code stays the main brain. Requests that need
// memory across sessions, routines (morning briefing, recurring reminders), phone messages (WhatsApp, Telegram)
// or the smart home (Home Assistant) go to Hermes through its local API server, and Jarvis speaks the answer.
//
// Hermes runs on this PC only (127.0.0.1:8642). Its API key is made here, kept in Jarvis's local settings and in
// Hermes's own ~/.hermes/.env, never in the repo. Hermes's own command approval stays on.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const DEFAULT_URL = 'http://127.0.0.1:8642';
const INSTALL_PS = 'iex (irm https://hermes-agent.nousresearch.com/install.ps1)';
const SESSION = 'jarvis-desktop';

// Words that mean a request would change something in the world: these always need the user's OK first.
const CHANGES = /\b(send|message|text|whatsapp|telegram|post|reply|call|pay|buy|order|delete|remove|cancel|unsubscribe|lock|unlock|open the door|turn (on|off)|switch (on|off)|restart|reboot|change|book|forward|share)\b/i;
// A note to self ("remind me to send the file", "what did I say about…") changes nothing, unless it reaches someone else.
const FOR_ME = /^\s*(please\s+)?(remind me|remember|note|what|when|who|where|which|how|tell me|brief me|give me|list|show)\b/i;
const REACHES_OTHERS = /\b(whatsapp|telegram|message|text|sms|email|mail|post|call|pay|buy|unlock|lock|turn|switch|delete)\b/i;
function changesSomething(request) {
  const r = String(request || '');
  if (FOR_ME.test(r) && !REACHES_OTHERS.test(r)) return false;
  return CHANGES.test(r);
}

// Adds Jarvis's lines to Hermes's .env without touching anything else already in it.
function mergeEnv(existing, want) {
  const lines = String(existing || '').split(/\r?\n/);
  const seen = new Set();
  const out = lines.map(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!m || !(m[1] in want)) return l;
    seen.add(m[1]);
    // Keys the user already filled in themselves are kept; only our server settings are forced.
    const force = m[1] === 'API_SERVER_ENABLED' || m[1] === 'API_SERVER_KEY' || m[1] === 'API_SERVER_HOST';
    return force ? `${m[1]}=${want[m[1]]}` : l;
  });
  while (out.length && out[out.length - 1] === '') out.pop();
  for (const [k, v] of Object.entries(want)) if (!seen.has(k) && v) out.push(`${k}=${v}`);
  return out.join('\n') + '\n';
}

// True when the address points anywhere but this PC.
function isRemote(u) {
  let host = '';
  try { host = new URL(u).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return false; }
  return !['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host);
}

function createHermes({ getConfig, saveSecret = () => {}, log = () => {}, home = os.homedir(), fetchImpl = (...a) => fetch(...a), env = process.env, spawnImpl = spawn, waitMs = 60000 }) {
  let child = null;
  const url = () => String(getConfig().hermesUrl || DEFAULT_URL).replace(/\/+$/, '');
  // A Hermes address that isn't this PC is the cloud brain (a server reached over Tailscale): Jarvis only talks to it,
  // never installs, starts or rewrites settings for it, and uses the key that server printed during its setup.
  const remote = () => isRemote(url());
  const hermesDir = () => path.join(home, '.hermes');
  // Every folder Hermes may read its .env from: HERMES_HOME when set, ~/.hermes, and on Windows the folder the
  // installer uses (%LOCALAPPDATA%\hermes) when it has its own .env or config.yaml. Writing only ~/.hermes left the
  // API server off when Hermes reads its settings from the other one.
  function homes() {
    const local = path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'hermes');
    const list = [env.HERMES_HOME, hermesDir()];
    if (['.env', 'config.yaml'].some(f => fs.existsSync(path.join(local, f)))) list.push(local);
    return [...new Set(list.filter(Boolean).map(d => path.resolve(d)))];
  }

  function key() {
    const cfg = getConfig();
    if (cfg.hermesApiKey) return cfg.hermesApiKey;
    if (remote()) throw new Error("Paste your cloud brain's key in Settings › Hermes › Cloud brain (its setup printed it).");
    const k = 'jv-' + crypto.randomBytes(24).toString('hex');
    saveSecret(k);
    return k;
  }

  // Where the hermes command lives: on PATH, or where its Windows installer puts it.
  function command() {
    const cands = process.platform === 'win32'
      ? [path.join(home, '.local', 'bin', 'hermes.exe'), path.join(home, '.hermes', 'bin', 'hermes.exe'), path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'hermes', 'bin', 'hermes.exe')]
      : [path.join(home, '.local', 'bin', 'hermes')];
    let found = cands.find(p => fs.existsSync(p));
    if (found) return found;
    // The Windows installer keeps Hermes in %LOCALAPPDATA%\hermes (inside a venv): look a few folders deep.
    if (process.platform === 'win32') {
      const roots = [path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'hermes'), hermesDir()];
      const seek = (dir, depth) => {
        if (depth < 0) return null;
        let items = []; try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
        const exe = items.find(e => e.isFile() && /^hermes\.(exe|cmd)$/i.test(e.name));
        if (exe) return path.join(dir, exe.name);
        for (const e of items) if (e.isDirectory() && !/^(node_modules|skills|logs|sessions|memories|cache|\.git)$/i.test(e.name)) { const f = seek(path.join(dir, e.name), depth - 1); if (f) return f; }
        return null;
      };
      for (const r of roots) { found = seek(r, 4); if (found) return found; }
    }
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['hermes'], { windowsHide: true });
    return r.status === 0 ? String(r.stdout).split(/\r?\n/)[0].trim() : null;
  }
  const installed = () => Boolean(command());

  // Turns on Hermes's local API server with our key, and shares the free brain keys Jarvis already has.
  function configure() {
    if (remote()) return null;
    const cfg = getConfig();
    const want = { API_SERVER_ENABLED: 'true', API_SERVER_KEY: key(), API_SERVER_HOST: '127.0.0.1' };
    if (cfg.openrouterApiKey) want.OPENROUTER_API_KEY = cfg.openrouterApiKey;
    if (cfg.groqApiKey) want.GROQ_API_KEY = cfg.groqApiKey;
    const files = homes().map(dir => {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, '.env');
      const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      const after = mergeEnv(before, want);
      if (after !== before) fs.writeFileSync(file, after, { mode: 0o600 });
      return file;
    });
    return files[0];
  }
  // The port Jarvis talks to, so Hermes listens on the same one.
  const port = () => { try { return new URL(url()).port || '8642'; } catch { return '8642'; } };

  async function health(timeoutMs = 3000) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      // /health, or /v1/health on builds that only serve the OpenAI-style prefix.
      for (const p of ['/health', '/v1/health']) { try { const r = await fetchImpl(url() + p, { signal: ctrl.signal }); if (r.ok) return true; } catch (e) { if (e.name === 'AbortError') return false; } }
      return false;
    } finally { clearTimeout(t); }
  }

  async function status() {
    const running = await health();
    return { installed: running || remote() || installed(), running, enabled: getConfig().hermes !== false, url: url(), remote: remote() };
  }

  // Starts "hermes gateway" in the background (no window), if it isn't already running.
  async function start() {
    if (await health()) return true;
    if (remote()) throw new Error(`Can't reach your cloud brain at ${url()}. Check that Tailscale is on, on this PC and on the server.`);
    const cmd = command();
    if (!cmd) throw new Error("Hermes isn't installed yet. Open Settings › Hermes and choose Install.");
    const files = configure();
    log(`hermes: starting "${cmd} gateway" (settings in ${homes().join(', ') || files})`);
    // Hermes's own output is kept (last lines), so a gateway that stops at once says why instead of a 30 s silence.
    const tail = [];
    const keep = d => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) { tail.push(l.trim().slice(0, 300)); if (tail.length > 8) tail.shift(); } };
    let exited = null;
    const me = child = spawnImpl(cmd, ['gateway'], { windowsHide: true, detached: false, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...env, API_SERVER_ENABLED: 'true', API_SERVER_KEY: key(), API_SERVER_HOST: '127.0.0.1', API_SERVER_PORT: port() } });
    if (me.stdout) me.stdout.on('data', keep);
    if (me.stderr) me.stderr.on('data', keep);
    me.on('error', e => { exited = e.message; log('hermes failed to start: ' + e.message); });
    me.on('exit', code => { if (exited === null) exited = `exit code ${code}`; log(`hermes stopped (${code})${tail.length ? ': ' + tail[tail.length - 1] : ''}`); if (child === me) child = null; });
    for (let waited = 0; waited < waitMs; waited += 1000) {
      await new Promise(r => setTimeout(r, Math.min(1000, waitMs)));
      if (await health(1500)) { log('hermes ready'); return true; }
      if (exited !== null) break;
    }
    if (tail.length) log('hermes said: ' + tail.join(' | '));
    if (exited !== null) throw new Error(`Hermes's gateway stopped (${exited})${tail.length ? ': ' + tail[tail.length - 1] : ''}. If Hermes is already running on its own, close it and choose Start again so its API server comes on.`);
    throw new Error(`Hermes started but its API server did not answer at ${url()}. If Hermes's gateway was already running before, close it and choose Start again. "hermes doctor" checks Hermes itself, not its API server.`);
  }
  function stop() { if (child) { try { child.kill(); } catch {} child = null; } }

  // Opens a PowerShell window running Hermes's official Windows installer (the user watches it, and can close it).
  function install() {
    if (remote()) throw new Error('Hermes runs on your cloud server. Set it up there with cloud/setup-brain.sh.');
    if (process.platform !== 'win32') throw new Error('The Hermes installer here is for Windows.');
    configure();
    spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', INSTALL_PS + "; Write-Host ''; Write-Host 'Done. Run: hermes model   to pick its brain (OpenRouter or Nous Portal), then close this window.'"],
      { windowsHide: true, detached: true }).unref();
  }

  // One request to Hermes; returns what it answered, ready to be spoken.
  async function ask(request, { timeoutMs = 120000 } = {}) {
    if (getConfig().hermes === false) throw new Error('Hermes is turned off in Settings › Hermes.');
    if (!(await health())) await start();
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url() + '/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { Authorization: `Bearer ${key()}`, 'content-type': 'application/json', 'X-Hermes-Session-Id': SESSION },
        body: JSON.stringify({ model: 'hermes-agent', stream: false, messages: [
          { role: 'system', content: `You are the back office of Jarvis, ${getConfig().name || 'the user'}'s desktop assistant. Your answer is read out loud: reply in one to three short plain sentences, no markdown. Jarvis has already asked the user for any OK needed. Keep your own command approval on.` },
          { role: 'user', content: String(request) }
        ] })
      });
      if (res.status === 401 || res.status === 403) throw new Error("Hermes refused Jarvis's key. Open Settings › Hermes and choose Start again.");
      if (!res.ok) throw new Error(`Hermes answered ${res.status}`);
      const data = await res.json();
      const text = String(data.choices?.[0]?.message?.content || '').trim();
      return text || 'Hermes did it, but had nothing to say.';
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Hermes took too long to answer.');
      throw e;
    } finally { clearTimeout(t); }
  }

  return { ask, health, status, start, stop, install, configure, installed, url, homes };
}

module.exports = { createHermes, isRemote, mergeEnv, changesSomething, DEFAULT_URL, INSTALL_PS };
