// The Kali scanner API (phase 2). Runs INSIDE the Kali container on the VPS, reachable only over the private
// Tailscale network, and only by Jarvis (bearer key). For each request it RE-ENFORCES the authorization gate
// server-side (defence in depth: it never trusts the caller), and runs a tool only for a step the gate allows.
// Long scans run as background jobs that Jarvis polls. Every decision and run is written to an audit log.
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const runner = require('./runner');
const gate = require(process.env.GATE_PATH || '../src/pentest');   // in the container: GATE_PATH=./pentest

const KEY = process.env.SCANNER_KEY || '';
const PORT = Number(process.env.SCANNER_PORT || 8643);
const MAX_OUT = 4 * 1024 * 1024;        // cap captured output at 4 MB
const MAX_JOBS = 4;                      // never run more than a few scans at once
const AUDIT = process.env.SCAN_AUDIT || '/data/scan-audit.log';
const log = (...a) => console.log(new Date().toISOString(), ...a);
const audit = line => { try { fs.appendFileSync(AUDIT, JSON.stringify({ t: new Date().toISOString(), ...line }) + '\n'); } catch {} };

const jobs = new Map();
let nextId = 1;
const running = () => [...jobs.values()].filter(j => j.status === 'running').length;

// Run one tool, capped and with a hard timeout. Resolves with { code, out, err, timedOut }.
function execTool(cmd, args, timeoutMs) {
  return new Promise(resolve => {
    let out = '', err = '', over = false, done = false;
    let child;
    try { child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return resolve({ code: -1, out: '', err: `could not start ${cmd}: ${e.message}`, timedOut: false }); }
    const timer = setTimeout(() => { over = true; try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
    child.stdout.on('data', d => { if (out.length < MAX_OUT) out += d; });
    child.stderr.on('data', d => { if (err.length < MAX_OUT) err += d; });
    child.on('error', e => { if (done) return; done = true; clearTimeout(timer); resolve({ code: -1, out, err: err + ' ' + e.message, timedOut: over }); });
    child.on('close', code => { if (done) return; done = true; clearTimeout(timer); resolve({ code, out, err, timedOut: over }); });
  });
}

// Start a scan job for an ALREADY-ALLOWED step. Returns the job id.
function startJob(stepId, target, rps) {
  const id = String(nextId++);
  const job = { id, step: stepId, target, status: 'running', started: Date.now() };
  jobs.set(id, job);
  (async () => {
    try {
      const { cmd, args, parse, timeoutMs } = runner.build(stepId, target, { rps });
      log('run', stepId, target, '->', cmd, args.join(' '));
      const r = await execTool(cmd, args, timeoutMs);
      const parsed = parse(r.out || r.err || '');
      job.result = { step: stepId, target, summary: r.timedOut ? parsed.summary + ' (stopped at time limit)' : parsed.summary, findings: parsed.findings, raw: String(r.out || r.err).slice(0, 20000), timedOut: r.timedOut, exit: r.code };
      job.status = 'done';
      audit({ event: 'ran', step: stepId, target, findings: parsed.findings.length, timedOut: r.timedOut });
    } catch (e) { job.status = 'error'; job.error = e.message; audit({ event: 'run_error', step: stepId, target, error: e.message }); }
    job.ended = Date.now();
    setTimeout(() => jobs.delete(id), 30 * 60000);   // forget finished jobs after 30 min
  })();
  return id;
}

function body(req) { return new Promise(r => { let b = ''; req.on('data', d => { if (b.length < 65536) b += d; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); }); }
function send(res, code, obj) { const s = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) }); res.end(s); }

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, service: 'jarvis-kali-scanner', running: running() });
  // Everything else needs the key.
  if (!KEY || req.headers.authorization !== `Bearer ${KEY}`) return send(res, 401, { error: 'unauthorized' });

  if (req.method === 'POST' && req.url === '/scan') {
    const b = await body(req);
    const { engagement, step, target, owned = {}, rps } = b;
    // RE-ENFORCE THE GATE HERE. The server decides for itself; it does not take the caller's word for it.
    const d = gate.decide(engagement, step, target, { owned });
    audit({ event: 'decision', engagement: engagement && engagement.id, step, target, allowed: d.allowed, reason: d.reason });
    if (!d.allowed) return send(res, 200, { allowed: false, reason: d.reason });
    if (running() >= MAX_JOBS) return send(res, 429, { allowed: true, error: 'scanner busy, try again shortly' });
    let jobId; try { jobId = startJob(step, target, rps); } catch (e) { return send(res, 400, { allowed: true, error: e.message }); }
    return send(res, 202, { allowed: true, jobId });
  }
  const jm = req.method === 'GET' && req.url.match(/^\/job\/(\w+)$/);
  if (jm) { const job = jobs.get(jm[1]); return job ? send(res, 200, job) : send(res, 404, { error: 'no such job' }); }
  send(res, 404, { error: 'not found' });
});

if (require.main === module) {
  if (!KEY) { log('refusing to start: SCANNER_KEY is not set'); process.exit(1); }
  server.listen(PORT, () => log(`Jarvis Kali scanner listening on ${PORT}`));
}
module.exports = { server, startJob, execTool, jobs };
