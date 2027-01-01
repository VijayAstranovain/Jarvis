// His hands, kept warm. Every click, key and look used to start a new PowerShell (about a second each, 20 for one message).
// One stays open while he works in an app and closes a minute later. Anything wrong with it: the old way is used.
const { spawn } = require('child_process');
const LOOP = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;while(($l=[Console]::In.ReadLine()) -ne $null){$e='';$o='';try{$o=(& ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($l)))) | Out-String -Width 1000000)}catch{$e=[string]$_.Exception.Message};$r=@($o.Trim(),$e)|ForEach-Object{[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$_))};[Console]::Out.WriteLine('@@'+$r[0]+'|'+$r[1]);[Console]::Out.Flush()}";
function createHandHost({ fallback, start = () => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', LOOP], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }), idleMs = 60000, log = () => {} }) {
  let p = null, buf = '', job = null, line = Promise.resolve(), idle = null, broken = 0;
  const un = s => Buffer.from(s, 'base64').toString('utf8');
  function stop() { clearTimeout(idle); const was = p; p = null; buf = ''; if (was) try { was.kill(); } catch {} if (job) { const j = job; job = null; clearTimeout(j.t); j.no(Object.assign(new Error('the hands stopped'), { host: true })); } }
  function up() {
    if (p) return; const mine = p = start(); buf = '';
    mine.on('error', () => { if (p === mine) stop(); }); mine.on('close', () => { if (p === mine) stop(); }); mine.stdin.on('error', () => {});
    mine.stdout.setEncoding('utf8'); mine.stdout.on('data', d => {
      if (p !== mine) return; buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('@@') || !job) continue; const [o, e] = l.slice(2).split('|'), j = job; job = null; clearTimeout(j.t); if (e) j.no(new Error(un(e).slice(0, 400))); else j.ok(un(o || '')); }
    });
  }
  const once = (script, ms) => new Promise((ok, no) => {
    try { up(); } catch (e) { return no(Object.assign(e, { host: true })); }
    job = { ok, no, t: setTimeout(() => stop(), ms) };
    // "exit" would close the hands; inside here it only ends this one step.
    p.stdin.write(Buffer.from(script.replace(/(^|[;{\s])exit(?=\s*(?:[;}]|$))/gm, '$1return'), 'utf8').toString('base64') + '\n');
  });
  function run(script, ms = 30000) {
    const r = line.then(async () => {
      if (broken >= 2) return fallback(script, ms);
      clearTimeout(idle);
      try { const out = await once(script, ms); broken = 0; return out; }
      catch (e) { if (!e.host) throw e; broken++; log('warm hands failed, doing it the slow way'); throw Object.assign(e, { again: true }); }
      finally { idle = setTimeout(stop, idleMs); if (idle.unref) idle.unref(); }
    });
    line = r.catch(() => {}); return r;
  }
  // A look can be done again safely; a key or a click that may have happened is not repeated here.
  const look = (script, ms) => run(script, ms).catch(e => e.again ? fallback(script, ms) : Promise.reject(e));
  return { run, look, stop };
}
module.exports = { createHandHost };
