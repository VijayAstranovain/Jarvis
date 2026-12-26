// "Watch me do this" on a real window (Windows only): a form, a real click into its box, real typing, a real click on its
// button and on a password box. Run on its own, so a slow test machine can't hide it: it must be proven, not skipped.
const { spawn, execSync } = require('child_process');
const os = require('os');
const { ps, sendKeysEscape } = require('../src/actions');
const { SCREEN_PS, OFF_LIMITS } = require('../src/screen');
const H = require('../src/hands');
if (process.platform !== 'win32') { console.log('needs Windows'); process.exit(0); }
const wait = ms => new Promise(r => setTimeout(r, ms)), T = 'Watch test form';
const FORM = `Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System.Windows.Forms;
public class WForm : Form { public WForm() { Text = "${T}"; TopMost = true; Width = 380; Height = 230;
  var t = new TextBox(); t.AccessibleName = "Customer name"; t.Width = 220; t.Top = 12; t.Left = 12;
  var p = new TextBox(); p.AccessibleName = "Password"; p.UseSystemPasswordChar = true; p.Width = 220; p.Top = 52; p.Left = 12;
  var b = new Button(); b.Text = "Save"; b.Top = 100; b.Left = 12; Controls.Add(t); Controls.Add(p); Controls.Add(b); } }
'@
[System.Windows.Forms.Application]::Run((New-Object WForm))`;
async function once() {
  const form = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', FORM], { stdio: 'ignore' });
  try {
    let items = []; for (let i = 0; i < 40 && !items.some(x => x.label === 'Save'); i++) { await wait(1500); try { items = [].concat(JSON.parse(await ps(SCREEN_PS.snapshot(T, { real: true }), 120000)).items || []); } catch (e) { console.log('waiting: ' + e.message.slice(0, 100)); } }
    const at = l => items.find(x => x.label === l), box = at('Customer name'), pass = at('Password'), save = at('Save');
    console.log('form: ' + JSON.stringify(items.map(i => [i.kind, i.label, i.secret])));
    let ready = false; const w = H.createWatcher({ tmp: os.tmpdir(), skip: OFF_LIMITS.source, log: console.log, onReady: () => { ready = true; }, spawnPs: (f, env) => spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f], { windowsHide: true, env: { ...process.env, ...env } }) });
    for (let i = 0; i < 180 && !ready; i++) await wait(1000);
    if (!ready) throw new Error('the watcher did not start');
    await ps(SCREEN_PS.clickPx(box.x, box.y), 120000); await wait(600); await ps(SCREEN_PS.keys(T, sendKeysEscape('Mike Traders')), 120000); await wait(600);
    await ps(SCREEN_PS.clickPx(pass.x, pass.y), 120000); await wait(600); await ps(SCREEN_PS.keys(T, sendKeysEscape('hunter2')), 120000); await wait(600);
    await ps(SCREEN_PS.clickPx(save.x, save.y), 120000); await wait(800);
    const events = await w.stop(); console.log('seen: ' + JSON.stringify(events)); return events;
  } finally { try { execSync(`taskkill /f /t /pid ${form.pid}`, { stdio: 'ignore' }); } catch {} }
}
(async () => {
  for (let k = 1; k <= 3; k++) {
    try {
      const e = await once(), all = JSON.stringify(e), l = H.plainLesson(e, 'save a customer');
      const bad = [[e.some(x => x.t === 'type' && x.label === 'Customer name' && x.value === 'Mike Traders'), 'the box and its text'], [e.some(x => x.t === 'click' && x.label === 'Save' && x.kind === 'button'), 'the button'], [e.some(x => x.secret && x.label === 'Password'), 'that a password was typed'], [!/hunter2/.test(all), 'NOT the password itself'], [!/Mike/.test(JSON.stringify(l)) && l.steps.some(s => /Save/.test(s)), 'a lesson without the text']].filter(x => !x[0]).map(x => x[1]);
      if (!bad.length) { console.log('PASS he learns by watching: ' + l.steps.join(' > ')); process.exit(0); }
      console.log(`try ${k}: missing ${bad.join(', ')}`); if (/hunter2/.test(all)) break;
    } catch (err) { console.log(`try ${k}: ${err.message.slice(0, 200)}`); }
  }
  console.log('FAIL learning by watching'); process.exit(1);
})();
