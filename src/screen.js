// Screen operator (#17): Jarvis works in any desktop app (Excel, Tally, Notepad, Settings …) the way he works in
// websites: he reads the window in front of him (its buttons, boxes and menus, through Windows' own accessibility
// view, and a look at the screen when an app shows nothing), picks one step, shows it, and asks for your OK before
// each click or keystroke. Anything that saves, sends, deletes, pays or closes always asks, whatever the setting.
// He never types passwords: you do that yourself.
//
// The loop only talks to a `screen` object, so it is tested without Windows. main.js gives it the real one
// (PowerShell + UI Automation, SCREEN_PS below).

const MAX_STEPS = 12;
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Words on a button or a key combo that change something out there, or can't be taken back.
const RISKY_WORDS = /\b(save|send|submit|post|publish|share|delete|remove|erase|discard|pay|payment|buy|purchase|order|transfer|confirm|ok|yes|apply|install|uninstall|update|restart|shut ?down|sign ?out|log ?out|format|overwrite|replace|empty|close|exit|quit|accept|agree|approve|print|upload)\b/i;
const RISKY_KEYS = /^(ctrl\+(s|p|w|enter|d|shift\+s)|alt\+f4|delete|shift\+delete|ctrl\+shift\+delete|enter)$/i;
const SECRET = /\b(password|passcode|pin|otp|cvv|cvc|secret|passphrase)\b/i;
// Jarvis never drives these: his own windows, the password manager, Windows security prompts.
const OFF_LIMITS = /\b(jarvis|electron|credential|windows security|user account control|consent\.exe|keepass|bitwarden|1password|lastpass)\b/i;

function riskOf(step, item) {
  if (!step) return '';
  if (step.do === 'click' && item && (RISKY_WORDS.test(item.label || '') || /^(ok|yes)$/i.test(String(item.label || '').trim()))) return `press “${clip(item.label, 60)}”`;
  if (step.do === 'keys' && RISKY_KEYS.test(String(step.combo || '').replace(/\s+/g, ''))) return `press ${String(step.combo).replace(/\s+/g, '')}`;
  return '';
}

function windowForPrompt(snap) {
  const items = (snap.items || []).map(i => `[${i.ref}] ${i.kind}: ${clip(i.label, 70) || '(no name)'}${i.value ? ` = “${clip(i.value, 40)}”` : ''}${i.enabled === false ? ' (greyed out)' : ''}`);
  return `Window: ${clip(snap.title, 100)} (${clip(snap.app, 40)})\n${snap.seen ? `What the screen shows: ${clip(snap.seen, 800)}\n` : ''}\nThings you can use:\n${items.join('\n') || '(nothing readable: use keys, or ask)'}`;
}

function stepPrompt(goal, snap, history, name = 'sir') {
  return `You are Jarvis, operating a Windows desktop app for ${name}, one step at a time. Goal: ${goal}

Steps done so far:
${history.length ? history.map((h, i) => `${i + 1}. ${h}`).join('\n') : '(none yet)'}

${windowForPrompt(snap)}

Choose the ONE next step. Reply with only JSON, one of:
{"do":"click","ref":N,"say":"what you are doing, a few words"}
{"do":"type","ref":N,"text":"...","say":"..."}      (fills a box; never a password)
{"do":"keys","combo":"ctrl+n | tab | enter | alt | f2 ...","say":"..."}
{"do":"text","text":"...","say":"..."}              (types into whatever has focus)
{"do":"done","answer":"one or two spoken sentences: what was done, or what you found"}
{"do":"ask","question":"one short question, when you need a detail only ${name} knows"}
Rules: only use refs from the list. Do not save, send, delete or close unless the goal says so. Never invent details: ask. If the goal is reached, say done.`;
}

function parseStep(raw) {
  const s = String(raw || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { const o = JSON.parse(s.slice(start, i + 1)); if (o && typeof o.do === 'string') { if (o.ref !== undefined) o.ref = Number(o.ref); return o; } } catch {} return null; }
  }
  return null;
}

function describeStep(s, item) {
  const what = item ? `“${clip(item.label || item.kind, 50)}”` : '';
  switch (s.do) {
    case 'click': return `Click ${what}`;
    case 'type': return `Type “${clip(s.text, 40)}” into ${what}`;
    case 'keys': return `Press ${String(s.combo || '').replace(/\s+/g, '')}`;
    case 'text': return `Type “${clip(s.text, 40)}”`;
    default: return s.do;
  }
}
const past = t => t.replace(/^Click/, 'Clicked').replace(/^Type/, 'Typed').replace(/^Press/, 'Pressed');

// askEach: his OK before every click or keystroke (the default). Risky steps ask even when it is off.
async function operate({ goal, app = '' }, { screen, think, approve, yourTurn, log = () => {}, name = 'sir', askEach = true, maxSteps = MAX_STEPS }) {
  if (!String(goal || '').trim()) throw new Error('What should I do on the screen?');
  if (OFF_LIMITS.test(app)) throw new Error("I don't drive that window.");
  const history = [];
  await screen.focus(app);
  let bad = 0;
  for (let n = 0; n < maxSteps; n++) {
    const snap = await screen.snapshot();
    if (!snap || OFF_LIMITS.test(`${snap.title} ${snap.app}`)) return `I don't drive ${snap && snap.title ? clip(snap.title, 40) : 'that window'}. Bring the app you want to the front and ask again.`;
    if (!(snap.items || []).length && screen.look && !snap.seen) snap.seen = await screen.look(goal).catch(() => '');
    const step = parseStep(await think(stepPrompt(goal, snap, history, name)));
    if (!step) { if (++bad >= 2) throw new Error("I couldn't work out that window."); continue; }
    const item = Number.isFinite(step.ref) ? (snap.items || []).find(i => i.ref === step.ref) : null;
    log(`screen step ${n + 1}: ${JSON.stringify(step).slice(0, 200)}`);
    if (step.do === 'done') { screen.show('Done'); return clip(step.answer || 'Done.', 400); }
    if (step.do === 'ask') return clip(step.question || 'What should I fill in?', 300);
    if (['click', 'type'].includes(step.do) && !item) { history.push(`(tried ref ${step.ref}, which is not in the window)`); if (++bad >= 3) throw new Error('The window kept changing under me.'); continue; }
    if (!['click', 'type', 'keys', 'text'].includes(step.do)) { history.push(`(unknown step "${step.do}")`); if (++bad >= 3) throw new Error("I couldn't work out that window."); continue; }
    if ((step.do === 'type' && item && (item.secret || SECRET.test(item.label))) || (step.do === 'text' && SECRET.test(`${step.say || ''} ${snap.focused || ''}`))) {
      history.push(`(did not type into "${clip(item ? item.label : 'that box', 40)}": ${name} types secrets himself)`);
      const ok = yourTurn ? await yourTurn(`Please type it into “${clip(item ? item.label : 'the box', 40)}” yourself. Tap Done when it's in.`) : false;
      if (!ok) return 'Stopped: that needs your password, and I never type passwords.';
      continue;
    }
    const label = describeStep(step, item);
    const risk = riskOf(step, item);
    if (risk || askEach) {
      screen.show(`Needs your OK: ${label}`);
      const card = `In ${clip(snap.title || snap.app, 60)}: ${label}${risk ? '\n\nThis can change or send something.' : ''}${history.length ? `\n\nDone so far:\n${history.slice(-5).map(h => '• ' + h).join('\n')}` : ''}`;
      const ok = await approve(card, label.charAt(0).toLowerCase() + label.slice(1));
      if (!ok) { screen.show('Stopped'); return history.length ? `Okay, I stopped there. ${history.length === 1 ? 'One step' : history.length + ' steps'} done.` : 'Okay, I left it.'; }
    }
    screen.show(clip(step.say, 80) || label);
    try {
      if (step.do === 'click') await screen.click(item);
      else if (step.do === 'type') await screen.type(item, String(step.text ?? ''));
      else if (step.do === 'keys') await screen.keys(String(step.combo || ''));
      else await screen.text(String(step.text ?? ''));
      history.push(past(label));
    } catch (e) { history.push(`${label} failed: ${clip(e.message, 80)}`); }
    await screen.settle();
  }
  screen.show('Paused: too many steps');
  return `I took ${maxSteps} steps and stopped there. Tell me what's next.`;
}

// ---- Windows side: PowerShell with UI Automation. One script reads the window, one does a step.
// The window is the app he named, else the one in front (never Jarvis's own windows).
const PS_HEAD = `$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class JW {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
}
'@
$A=[System.Windows.Automation.AutomationElement]
# Without these, ordinary Windows controls (boxes, buttons in older apps) show up as blank panes.
$script:warn=''
try { $csp=[System.Reflection.Assembly]::Load('UIAutomationClientSideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35'); [System.Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly($csp.GetName()) } catch { $script:warn='providers: ' + $_.Exception.Message }
function JName($h){ $s=New-Object System.Text.StringBuilder 512; [void][JW]::GetWindowText($h,$s,512); $s.ToString() }
function JProc($h){ $p=0; [void][JW]::GetWindowThreadProcessId($h,[ref]$p); try { (Get-Process -Id $p).ProcessName } catch { '' } }
function JTarget($want){
  $mine='^(electron|jarvis)$'
  $f=[JW]::GetForegroundWindow()
  if (-not $want -and $f -ne [IntPtr]::Zero -and (JProc $f) -notmatch $mine -and (JName $f)) { return $f }
  $script:hit=[IntPtr]::Zero
  [void][JW]::EnumWindows({ param($h,$p) if ([JW]::IsWindowVisible($h)) { $t=JName $h; $n=JProc $h; if ($t -and $n -notmatch $mine -and $t -ne 'Program Manager' -and (-not $want -or $t -like "*$want*" -or $n -like "*$want*")) { $script:hit=$h; return $false } }; return $true }, [IntPtr]::Zero)
  $script:hit
}
function JItems($h){
  $root=$A::FromHandle($h)
  $types=@('Button','Edit','MenuItem','ListItem','TabItem','CheckBox','RadioButton','ComboBox','Hyperlink','TreeItem','SplitButton','Document','DataItem','MenuBar','Menu')
  $all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
  $script:total=$all.Count
  # Things on screen first. A window Windows reports as hidden (a locked or minimised desktop) still lists its
  # controls, without places; Jarvis then uses them through Windows instead of the mouse.
  $vis=@(); $hid=@()
  foreach($e in $all){
    try {
      $c=$e.Current; $t=$c.ControlType.ProgrammaticName -replace '^ControlType\\.',''
      if ($t -eq 'Pane') { $pp=$e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }; if ($pp -match 'ValuePattern') { $t='Edit' } elseif ($pp -match 'InvokePattern') { $t='Button' } }   # an older control Windows only knows as a pane
      if ($types -notcontains $t) { continue }
      $r=$c.BoundingRectangle; $ok=(-not $c.IsOffscreen) -and $r.Width -ge 2 -and $r.Height -ge 2 -and -not [double]::IsInfinity($r.X)
      $v=''; try { $vp=$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); if (-not $c.IsPassword) { $v=$vp.Current.Value } } catch {}
      $o=[pscustomobject]@{ ref=0; kind=$t.ToLower(); label=$c.Name; value=$v; enabled=$c.IsEnabled; secret=$c.IsPassword; id=$c.AutomationId; x=$(if ($ok) { [int]($r.X+$r.Width/2) } else { 0 }); y=$(if ($ok) { [int]($r.Y+$r.Height/2) } else { 0 }) }
      if ($ok) { $vis+=$o } else { $hid+=$o }
      if ($vis.Count -ge 150) { break }
    } catch {}
  }
  $out=@($(if ($vis.Count) { $vis } else { $hid | Select-Object -First 150 }))
  $i=0; foreach($o in $out){ $i++; $o.ref=$i }
  $out
}
`;

const psq = s => `'${String(s).replace(/'/g, "''")}'`;
const SCREEN_PS = {
  focus: app => `${PS_HEAD}
$h=JTarget ${psq(app)}
if ($h -eq [IntPtr]::Zero) { if (${psq(app)}) { Start-Process ${psq(app)}; Start-Sleep -Milliseconds 2500; $h=JTarget ${psq(app)} } }
if ($h -eq [IntPtr]::Zero) { 'NONE'; exit }
if ([JW]::IsIconic($h)) { [void][JW]::ShowWindow($h,9) }
[void][JW]::SetForegroundWindow($h); 'OK|' + (JProc $h) + '|' + (JName $h)`,
  // Keys and typing go to his app, brought back in front first (tapping Allow on a card moves the focus to Jarvis).
  keys: (app, sendKeys) => `${PS_HEAD}
$h=JTarget ${psq(app)}
if ($h -eq [IntPtr]::Zero) { throw 'The window is gone.' }
[void][JW]::SetForegroundWindow($h); Start-Sleep -Milliseconds 250
Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${psq(sendKeys)}); 'OK'`,
  snapshot: app => `${PS_HEAD}
$h=JTarget ${psq(app)}
if ($h -eq [IntPtr]::Zero) { '{}'; exit }
$f=''; try { $f=$A::FocusedElement.Current.Name } catch {}
$items=@(JItems $h)
[pscustomobject]@{ title=(JName $h); app=(JProc $h); focused=$f; total=$script:total; warn=$script:warn; items=$items } | ConvertTo-Json -Depth 4 -Compress`,
  // A step finds the same thing again (same name and kind, nearest to where it was) and uses it the way
  // Windows offers: Invoke for buttons, Value for boxes; a real mouse click only when nothing else works.
  act: (app, item, kind, text = '') => `${PS_HEAD}
$h=JTarget ${psq(app)}
if ($h -eq [IntPtr]::Zero) { throw 'The window is gone.' }
[void][JW]::SetForegroundWindow($h)
$root=$A::FromHandle($h)
$best=$null; $bd=1e9
foreach($e in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
  try { $c=$e.Current; $k=($c.ControlType.ProgrammaticName -replace '^ControlType\\.','').ToLower()
    if ($k -eq 'pane') { $pp=$e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }; if ($pp -match 'ValuePattern') { $k='edit' } elseif ($pp -match 'InvokePattern') { $k='button' } }
    if ($c.Name -ne ${psq(item.label || '')} -or $k -ne ${psq(item.kind || '')}) { continue }
    $r=$c.BoundingRectangle; $d=[math]::Abs($r.X+$r.Width/2-${Number(item.x) || 0})+[math]::Abs($r.Y+$r.Height/2-${Number(item.y) || 0}); if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { $d=1e8 }; if ($d -lt $bd) { $bd=$d; $best=$e } } catch {}
}
if (-not $best) { throw 'That is not in the window any more.' }
$c=$best.Current; $r=$c.BoundingRectangle
if (${psq(kind)} -eq 'type') {
  try { $best.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue(${psq(text)}); 'OK'; exit } catch {}
  $best.SetFocus(); Start-Sleep -Milliseconds 150; Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${psq(require('./actions').sendKeysEscape(text))}); 'OK'; exit
}
foreach($p in @([System.Windows.Automation.InvokePattern]::Pattern,[System.Windows.Automation.SelectionItemPattern]::Pattern,[System.Windows.Automation.TogglePattern]::Pattern,[System.Windows.Automation.ExpandCollapsePattern]::Pattern)){
  try { $o=$best.GetCurrentPattern($p); if ($p -eq [System.Windows.Automation.InvokePattern]::Pattern) { $o.Invoke() } elseif ($p -eq [System.Windows.Automation.SelectionItemPattern]::Pattern) { $o.Select() } elseif ($p -eq [System.Windows.Automation.TogglePattern]::Pattern) { $o.Toggle() } else { $o.Expand() }; 'OK'; exit } catch {}
}
[void][JW]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 80
[JW]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [JW]::mouse_event(4,0,0,0,[UIntPtr]::Zero); 'OK'`
};

module.exports = { operate, riskOf, parseStep, stepPrompt, windowForPrompt, describeStep, SCREEN_PS, OFF_LIMITS, MAX_STEPS };
