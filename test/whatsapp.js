// Sending on WhatsApp, proven on a real Windows screen: a window that looks and behaves like WhatsApp and, like the real
// one, is read only by its pixels. It starts the way his did on 28 Dec: "DKMS Foundation" in the search and open on the right.
const { spawn, execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { ps, comboToSendKeys } = require('../src/actions');
const { SCREEN_PS } = require('../src/screen');
const WA = require('../src/whatsapp');
if (process.platform !== 'win32') { console.log('needs Windows'); process.exit(0); }
const wait = ms => new Promise(r => setTimeout(r, ms)), OUT = path.join(os.tmpdir(), 'wa-sent.txt'), HI = "Hi Sindhu madam, I'm Jarvis, Vijay sir's assistant on his PC. Nice to meet you!";
const FORM = `$ErrorActionPreference='Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
public class WaForm : Form {
  string[] all = { "DKMS Foundation", "T O M", "T O M Office", "Siva Nikams", "Raj Kumar" }; string open = "DKMS Foundation"; string file;
  TextBox search = new TextBox(), box = new TextBox(); Label hint = new Label(), head = new Label(), old = new Label(); Panel list = new Panel();
  Label L(string t, int x, int y, float size) { var l = new Label(); l.Text = t; l.AutoSize = true; l.Left = x; l.Top = y; l.Font = new Font("Segoe UI", size); return l; }
  public WaForm(string f) { file = f; Text = "WhatsApp"; BackColor = Color.White; Width = 1000; Height = 680; StartPosition = FormStartPosition.Manual; Left = 5; Top = 5; KeyPreview = true;
    Controls.Add(L("Chats", 40, 14, 16)); search.SetBounds(60, 62, 330, 28); search.Font = new Font("Segoe UI", 11); search.BorderStyle = BorderStyle.None; search.Text = "DKMS Foundation"; Controls.Add(search);
    Controls.Add(L("All", 45, 104, 10)); Controls.Add(L("Unread 57", 100, 104, 10)); Controls.Add(L("Favourites", 200, 104, 10)); Controls.Add(L("Groups 14", 305, 104, 10));
    list.SetBounds(30, 140, 390, 480); Controls.Add(list);
    head = L(open, 480, 18, 12); Controls.Add(head); old = L("Thank you for registering with us", 500, 200, 10); Controls.Add(old);
    box.SetBounds(500, 590, 440, 40); box.Multiline = true; box.Font = new Font("Segoe UI", 11); box.BorderStyle = BorderStyle.None; Controls.Add(box);
    hint = L("Type a message", 500, 590, 11); hint.ForeColor = Color.DimGray; hint.Click += (s, e) => box.Focus(); Controls.Add(hint); hint.BringToFront();
    search.TextChanged += (s, e) => Fill(); box.TextChanged += (s, e) => { hint.Visible = box.Text.Length == 0; };
    box.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; if (box.Text.Trim().Length > 0) { File.AppendAllText(file, open + "|" + box.Text + "\\n"); old.Text = "Sent just now"; box.Clear(); } } };
    KeyDown += (s, e) => { if (e.Control && e.KeyCode == Keys.F) { search.Focus(); search.SelectionStart = search.Text.Length; e.SuppressKeyPress = true; } if (e.Control && e.KeyCode == Keys.A) { var t = ActiveControl as TextBox; if (t != null) t.SelectAll(); e.SuppressKeyPress = true; } };
    Fill(); Shown += (s, e) => { Activate(); box.Focus(); }; }
  void Fill() { list.Controls.Clear(); int y = 8; foreach (var c in all) { if (c.IndexOf(search.Text, StringComparison.OrdinalIgnoreCase) < 0) continue; string name = c; var l = L(c, 60, y, 11); l.Click += (s, e) => { open = name; head.Text = name; box.Clear(); box.Focus(); }; list.Controls.Add(l); list.Controls.Add(L("1:36 PM", 320, y + 2, 9)); list.Controls.Add(L("see you, T O M", 60, y + 24, 9)); y += 64; } }
}
'@
[System.Windows.Forms.Application]::EnableVisualStyles(); [System.Windows.Forms.Application]::Run((New-Object WaForm $env:WA_OUT))`;
const copy = t => ps(`Set-Clipboard -Value '${t.replace(/'/g, "''")}'`, 60000);
async function once(who, text, want) {
  try { fs.unlinkSync(OUT); } catch {}
  const form = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', FORM], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WA_OUT: OUT } });
  try {
    const real = WA.windowsIo({ ps, S: SCREEN_PS, combo: comboToSendKeys, copy, open: async () => {} });
    let seen = []; for (let i = 0; i < 40 && !WA.layout(seen); i++) { await wait(1500); seen = await real.read().catch(e => { console.log('read: ' + e.message.slice(0, 160)); return []; }); }
    console.log('he reads: ' + JSON.stringify(seen.map(s => s.text)));
    const t = Date.now(); let said = ''; try { said = await WA.createWhatsApp({ io: real, log: console.log }).send(who, text); } catch (e) { said = 'STOPPED: ' + e.message; if (!e.unsent) console.log(e.message.slice(0, 300)); }
    const sent = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim() : '';
    console.log(`${who}: ${said} (${Math.round((Date.now() - t) / 100) / 10} s) window says: ${sent || 'nothing sent'}`);
    if (sent && sent !== want) { console.log('FAIL: it went to the wrong place'); process.exit(1); }   // never retried
    return sent === want && (want ? /^Sent to/ : /Nothing was sent/).test(said);
  } finally { try { execSync(`taskkill /f /t /pid ${form.pid}`, { stdio: 'ignore' }); } catch {} await wait(500); }
}
(async () => {
  for (const [who, text, want] of [['T O M', HI, `T O M|${HI}`], ['Tom', 'Good morning', 'T O M|Good morning'], ['Nobody Here', HI, '']]) {
    let ok = false; for (let k = 0; k < 3 && !ok; k++) ok = await once(who, text, want);
    if (!ok) { console.log('FAIL ' + who); process.exit(1); }
  }
  console.log('PASS the right person got it, and nobody else'); process.exit(0);
})();
