// "Save this as jarvis test on the desktop": presses Save As in the app, types the full path, and then looks on the
// disk that the file is really there before saying so (24 Dec: he typed ".txt" into the note and called it done).
const fs = require('fs');
const path = require('path');

// "jarvis test dot txt" → "jarvis test.txt"; characters Windows refuses become dashes.
function fileName(name) {
  return String(name || '').replace(/\s*\bdot\s+(txt|docx?|xlsx?|csv|pdf|md|html?|png|jpe?g|pptx?)\b/i, '.$1').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-').replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s.-]+$/g, '').slice(0, 120);
}
// Never overwrites: "jarvis test" → "jarvis test (2)" when a file of that name (any type) is there.
function freeName(dir, name, list = d => { try { return fs.readdirSync(d); } catch { return []; } }) {
  const have = list(dir).map(f => f.toLowerCase()), e = path.extname(name), base = e ? name.slice(0, -e.length) : name;
  const taken = b => have.some(f => e ? f === (b + e).toLowerCase() : f === b.toLowerCase() || f.replace(/\.[^.]+$/, '') === b.toLowerCase());
  if (!taken(base)) return name;
  for (let i = 2; i < 1000; i++) if (!taken(`${base} (${i})`)) return `${base} (${i})${e}`;
  throw new Error('Too many files with that name already.');
}
const saved = (dir, name) => { const n = name.toLowerCase(), has = path.extname(name); try { return fs.readdirSync(dir).find(f => has ? f.toLowerCase() === n : f.toLowerCase() === n || f.toLowerCase().replace(/\.[^.]+$/, '') === n) || ''; } catch { return ''; } };

// app: the window to save (or the one in front). keys: the path, already escaped for SendKeys.
// file: the same path as plain text. The name goes straight into the Save window's name box and is read back before Save is
// pressed (31 Dec: typed keys raced the window, so a file went elsewhere or nowhere). Typing is only for windows without such a box.
const script = (app, keys, psq, file = '') => `
Add-Type -Name D -Namespace J -MemberDefinition @'
public delegate bool Each(IntPtr h, IntPtr l);
[DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, Each e, IntPtr l);
[DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
[DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
[DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")] public static extern IntPtr GetText(IntPtr h, int m, IntPtr w, System.Text.StringBuilder l);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
'@
function NameBox($d) { $script:boxes=@(); [void][J.D]::EnumChildWindows($d, { param($h,$l) $b=New-Object System.Text.StringBuilder 100; [void][J.D]::GetClassName($h,$b,100); if ($b.ToString() -eq 'Edit' -and [J.D]::IsWindowVisible($h)) { $script:boxes+=$h }; $true }, [IntPtr]::Zero)
  $n=@($script:boxes | Where-Object { @(1001,1148,1152) -contains [J.D]::GetDlgCtrlID($_) }); if ($n.Count) { $n[0] } elseif ($script:boxes.Count) { $script:boxes[0] } else { [IntPtr]::Zero } }
Add-Type -Name W -Namespace J -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);'
$sh = New-Object -ComObject WScript.Shell
function Dialog { $b = New-Object System.Text.StringBuilder 200; [void][J.W]::GetClassName([J.W]::GetForegroundWindow(), $b, 200); $b.ToString() -eq '#32770' }
$app = ${psq(app)}
if ($app) {
  $p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$app*" -or $_.MainWindowTitle -like "*$app*") } | Sort-Object StartTime -Descending -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $p) { 'NOAPP'; exit }
  [void]$sh.AppActivate($p.Id); Start-Sleep -Milliseconds 500
}
$ok = Dialog
foreach ($k in '^+s', '^s', '{F12}') {
  if ($ok) { break }
  $sh.SendKeys($k)
  for ($i = 0; $i -lt 12 -and -not $ok; $i++) { Start-Sleep -Milliseconds 250; $ok = Dialog }
}
if (-not $ok) { 'NODIALOG'; exit }
$d = [J.W]::GetForegroundWindow(); $file = ${psq(file)}
if ($file) {
  for ($try = 0; $try -lt 24; $try++) {
    if (-not [J.D]::IsWindow($d)) { 'SENT'; exit }
    $box = NameBox $d; $go = [J.D]::GetDlgItem($d, 1)
    if ($box -ne [IntPtr]::Zero -and $go -ne [IntPtr]::Zero) {
      [void][J.D]::SendMessage($box, 12, [IntPtr]::Zero, $file); Start-Sleep -Milliseconds 200
      $t = New-Object System.Text.StringBuilder 1000; [void][J.D]::GetText($box, 13, [IntPtr]1000, $t)
      if ($t.ToString() -eq $file -and [J.D]::IsWindowEnabled($go)) {
        [void][J.D]::PostMessage($go, 245, [IntPtr]::Zero, [IntPtr]::Zero)
        for ($i = 0; $i -lt 24 -and [J.D]::IsWindow($d) -and [J.D]::IsWindowVisible($d); $i++) { Start-Sleep -Milliseconds 250 }
        if (-not ([J.D]::IsWindow($d) -and [J.D]::IsWindowVisible($d))) { 'SENT'; exit }
      }
    }
    Start-Sleep -Milliseconds 250
  }
}
# On a slow PC the first keys can arrive before the Save window is ready: type the path again until the window closes.
for ($try = 0; $try -lt 3; $try++) {
  Start-Sleep -Milliseconds (600 + 900 * $try)
  if (-not (Dialog)) { break }
  $sh.SendKeys('^a'); Start-Sleep -Milliseconds 150
  $sh.SendKeys(${psq(keys)}); Start-Sleep -Milliseconds 400
  $sh.SendKeys('{ENTER}')
  for ($i = 0; $i -lt 16 -and (Dialog); $i++) { Start-Sleep -Milliseconds 250 }
}
if (Dialog) { $sh.SendKeys('{ESC}'); 'STILLOPEN'; exit }
'SENT'`;

async function saveFile({ name, folder = 'desktop', app = '' }, { ps, psq, escape, dirOf, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const want = fileName(name);
  if (!want) throw new Error('What should I call the file?');
  const dir = dirOf(folder);
  if (!dir) throw new Error(`I couldn't find a folder called ${folder}.`);
  const n = freeName(dir, want);
  const out = String(await ps(script(String(app || '').replace(/\.exe$/i, '').trim(), escape(path.join(dir, n)), psq, path.join(dir, n)), 90000)).trim();
  if (/NOAPP/.test(out)) throw new Error(`I couldn't find ${app} open.`);
  if (/NODIALOG/.test(out)) throw new Error('that app never showed its Save window');
  if (/STILLOPEN/.test(out)) throw new Error('the Save window would not take the name, so I closed it');
  let got = '';
  for (let i = 0; i < 48 && !got; i++) { await wait(250); got = saved(dir, n); }
  if (!got) throw new Error(`I pressed Save, but ${n} isn't in ${path.basename(dir)}`);
  return `Saved as ${got.replace(/\.[^.]+$/, '')} in ${path.basename(dir)}${n !== want ? ', because that name was already taken' : ''}. I checked, it's there.`;
}
module.exports = { saveFile, fileName, freeName, saved, script };
