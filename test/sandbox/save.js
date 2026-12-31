// Saves a real Notepad document by name, six times over, with awkward names too.
const fs = require('fs'), os = require('os'), path = require('path'), A = require('../../src/actions'), S = require('../../src/savefile'), { spawn, execFileSync } = require('child_process'), wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saves-')); let bad = 0;
  for (const name of ['jarvis test', 'jarvis test', 'budget (final)', 'a+b 100%', 'notes.txt', 'long name for a note about tomorrow']) {
    spawn('notepad.exe', [], { stdio: 'ignore' }); await wait(2500); const t = Date.now();
    try {
      await A.ps(`$s=New-Object -ComObject WScript.Shell; [void]$s.AppActivate('Notepad'); Start-Sleep -Milliseconds 400; $s.SendKeys('Text ${A.sendKeysEscape(name).replace(/'/g, "''")}')`, 60000);
      const before = new Set(fs.readdirSync(dir)), said = await S.saveFile({ name, app: 'notepad' }, { ps: A.ps, psq: A.psq, escape: A.sendKeysEscape, dirOf: () => dir }), f = fs.readdirSync(dir).find(x => !before.has(x));
      const ok = /^Saved as/.test(said) && f && fs.readFileSync(path.join(dir, f), 'utf8').includes('Text ' + name); if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${said} -> ${f} (${Date.now() - t} ms)`);
    } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message.slice(0, 400)}`); }
    try { execFileSync('taskkill', ['/f', '/im', 'notepad.exe'], { stdio: 'ignore' }); } catch {} await wait(500);
  }
  console.log(bad ? bad + ' PROBLEM(S)' : 'ALL GOOD'); process.exit(bad ? 1 : 0);
})();
