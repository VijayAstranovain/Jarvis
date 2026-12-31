// Opens the look-alike WhatsApp in its own window (Edge in app mode), outside Jarvis. Jarvis can only see its pixels and
// use the mouse and keyboard. What was really sent is reported by the page itself.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function openWhatsApp(q = {}, { scale = 1.25, w = 1540, h = 830 } = {}) {
  const sent = [], page = fs.readFileSync(path.join(__dirname, 'whatsapp.html')); let ready = '';
  const srv = http.createServer((req, res) => {
    if (req.method === 'POST') { let b = ''; req.on('data', d => b += d); req.on('end', () => { const o = JSON.parse(b); if (o.ready) ready = o.ready; else sent.push([o.to, o.text]); res.end('ok'); }); return; }
    if (req.url.startsWith('/?') || req.url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(page); } else { res.statusCode = 404; res.end(); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-'));
  const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => fs.existsSync(p));
  const p = spawn(exe, [`--app=http://127.0.0.1:${srv.address().port}/?${new URLSearchParams(q)}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', `--force-device-scale-factor=${scale}`, '--window-position=0,0', `--window-size=${w},${h}`], { stdio: 'ignore' });
  for (let i = 0; i < 60 && !ready; i++) await wait(500);
  await wait(1500);
  return { sent, ready: () => ready, close: async () => { try { execFileSync('taskkill', ['/f', '/t', '/pid', String(p.pid)], { stdio: 'ignore' }); } catch {} srv.close(); srv.closeAllConnections(); await wait(800); } };
}
const out = path.join(__dirname, '..', 'out', 'sandbox');
function photo(name) {
  fs.mkdirSync(out, { recursive: true }); const f = path.join(out, name + '.png');
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing,System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${f}')`], { stdio: 'ignore', timeout: 30000 }); } catch (e) { console.log('no photo: ' + e.message.slice(0, 100)); }
}
module.exports = { openWhatsApp, photo, wait, out };
