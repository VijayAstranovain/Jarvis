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
  if (step.do === 'point' && (RISKY_WORDS.test(step.what || '') || /^(ok|yes)$/i.test(String(step.what || '').trim()))) return `press “${clip(step.what, 60)}”`;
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

// When the window lists nothing usable (games, canvas apps, some installers), he looks at a screenshot with a faint
// grid every 100 units and picks a point on it, 0–1000 across and down the whole screen (idea from Opensky, MIT).
function pointPrompt(goal, snap, history, name = 'sir') {
  return `You are Jarvis, operating a Windows app for ${name}, one step at a time, by looking at this screenshot of the whole screen.
Faint grid lines are drawn every 100 units; positions run 0–1000 left to right (x) and 0–1000 top to bottom (y).
Goal: ${goal}
Window in front: ${clip(snap.title, 100)} (${clip(snap.app, 40)})

Steps done so far:
${history.length ? history.map((h, i) => `${i + 1}. ${h}`).join('\n') : '(none yet)'}

Choose the ONE next step. Reply with only JSON, one of:
{"do":"point","x":N,"y":N,"what":"the visible name of the thing you click, e.g. New file button","say":"a few words"}
{"do":"keys","combo":"ctrl+n | tab | enter | alt | f2 ...","say":"..."}
{"do":"text","text":"...","say":"..."}              (types into whatever has focus; never a password)
{"do":"done","answer":"one or two spoken sentences: what was done, or what you found"}
{"do":"ask","question":"one short question, when you need a detail only ${name} knows"}
Rules: point at the centre of the thing. Do not save, send, delete or close unless the goal says so. Never invent details: ask. If the goal is reached, say done.`;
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
    case 'point': return `Click “${clip(s.what || 'that spot', 50)}”`;
    case 'type': return `Type “${clip(s.text, 40)}” into ${what}`;
    case 'keys': return `Press ${String(s.combo || '').replace(/\s+/g, '')}`;
    case 'text': return `Type “${clip(s.text, 40)}”`;
    default: return s.do;
  }
}
const past = t => t.replace(/^Click/, 'Clicked').replace(/^Type/, 'Typed').replace(/^Press/, 'Pressed');

// askEach: his OK before every click or keystroke (the default). Risky steps ask even when it is off.
// guard (optional): watches the mouse while he works. 'stop' = the pointer went into a screen corner (emergency stop);
// 'moved' = you used the mouse yourself, so he pauses and asks before going on. Never checked while a card waits for you.
const valid = n => Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) <= 1000;
async function operate({ goal, app = '' }, { screen, think, approve, yourTurn, guard = null, log = () => {}, name = 'sir', askEach = true, maxSteps = MAX_STEPS }) {
  if (!String(goal || '').trim()) throw new Error('What should I do on the screen?');
  if (OFF_LIMITS.test(app)) throw new Error("I don't drive that window.");
  const history = [];
  await screen.focus(app);
  let bad = 0;
  const stopped = () => { screen.show('Stopped'); return `Stopped: you moved the pointer into a corner.${history.length ? ` ${history.length === 1 ? 'One step' : history.length + ' steps'} done.` : ''}`; };
  // true = carry on; false = he said stop; 'stop' = emergency stop
  const watch = async () => {
    const g = guard ? guard.check() : '';
    if (g === 'stop') return 'stop';
    if (g !== 'moved') return true;
    screen.show('Paused: you used the mouse');
    const go = await approve('You used the mouse, so I paused. Shall I carry on?', 'carry on');
    if (guard) guard.reset();
    return go;
  };
  if (guard) guard.reset();
  for (let n = 0; n < maxSteps; n++) {
    let w = await watch();
    if (w === 'stop') return stopped();
    if (!w) { screen.show('Stopped'); return 'Okay, you have it. I stopped.'; }
    const snap = await screen.snapshot();
    if (!snap || OFF_LIMITS.test(`${snap.title} ${snap.app}`)) return `I don't drive ${snap && snap.title ? clip(snap.title, 40) : 'that window'}. Bring the app you want to the front and ask again.`;
    const pointing = !(snap.items || []).length && Boolean(screen.see);
    if (!(snap.items || []).length && !pointing && screen.look && !snap.seen) snap.seen = await screen.look(goal).catch(() => '');
    const step = parseStep(pointing ? await screen.see(pointPrompt(goal, snap, history, name)) : await think(stepPrompt(goal, snap, history, name)));
    if (!step) { if (++bad >= 2) throw new Error("I couldn't work out that window."); continue; }
    const item = Number.isFinite(step.ref) ? (snap.items || []).find(i => i.ref === step.ref) : null;
    log(`screen step ${n + 1}: ${JSON.stringify(step).slice(0, 200)}`);
    if (step.do === 'done') { screen.show('Done'); return clip(step.answer || 'Done.', 400); }
    if (step.do === 'ask') return clip(step.question || 'What should I fill in?', 300);
    if (['click', 'type'].includes(step.do) && !item) { history.push(`(tried ref ${step.ref}, which is not in the window)`); if (++bad >= 3) throw new Error('The window kept changing under me.'); continue; }
    if (step.do === 'point' && (!pointing || !valid(step.x) || !valid(step.y))) { history.push('(pointed outside the screen)'); if (++bad >= 3) throw new Error("I couldn't find it on the screen."); continue; }
    if (!['click', 'type', 'keys', 'text', 'point'].includes(step.do)) { history.push(`(unknown step "${step.do}")`); if (++bad >= 3) throw new Error("I couldn't work out that window."); continue; }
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
      if (guard) guard.reset();   // tapping Allow moved the mouse: that's not him taking over
    }
    w = await watch();
    if (w === 'stop') return stopped();
    if (!w) { screen.show('Stopped'); return 'Okay, you have it. I stopped.'; }
    screen.show(clip(step.say, 80) || label);
    if (guard && guard.acting) guard.acting(true);   // his own clicks move the pointer: not counted as you
    try {
      if (step.do === 'click') await screen.click(item);
      else if (step.do === 'point') await screen.clickAt(Number(step.x), Number(step.y));
      else if (step.do === 'type') await screen.type(item, String(step.text ?? ''));
      else if (step.do === 'keys') await screen.keys(String(step.combo || ''));
      else await screen.text(String(step.text ?? ''));
      history.push(past(label));
    } catch (e) { history.push(`${label} failed: ${clip(e.message, 80)}`); }
    await screen.settle();
    if (guard) { if (guard.acting) guard.acting(false); if (guard.check() === 'stop') return stopped(); guard.reset(); }
  }
  screen.show('Paused: too many steps');
  return `I took ${maxSteps} steps and stopped there. Tell me what's next.`;
}

// ---- Windows side: PowerShell with Windows' accessibility interface (MSAA, the one screen readers have used for
// decades; every Win32, WinForms, Office and browser window answers it, and newer apps answer it through Windows).
// One script reads the window, one does a step. The window is the app he named, else the one in front (never
// Jarvis's own windows).
const CS = `
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices; using Accessibility;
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
public class JItem { public int Ref; public string Kind = "", Label = "", Value = ""; public bool Enabled = true, Secret, Visible; public int X, Y; internal IAccessible Acc; internal object Child; }
public class JA {
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible a, int start, int count, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 4)] object[] kids, out int got);
  static readonly Dictionary<int, string> Roles = new Dictionary<int, string> {
    {0x2B,"button"},{0x38,"button"},{0x39,"button"},{0x2A,"edit"},{0x0C,"menuitem"},{0x22,"listitem"},{0x25,"tabitem"},{0x2C,"checkbox"},
    {0x2D,"radiobutton"},{0x2E,"combobox"},{0x1E,"hyperlink"},{0x24,"treeitem"},{0x0F,"document"},{0x1D,"dataitem"},{0x3E,"button"} };
  public static int Seen;
  static string S(object o) { return o == null ? "" : o.ToString(); }
  static void Add(List<JItem> list, IAccessible a, object child) {
    Seen++;
    int role = 0; try { object r = a.get_accRole(child); if (r is int) role = (int)r; } catch {}
    string kind; if (!Roles.TryGetValue(role, out kind)) return;
    int st = 0; try { object o = a.get_accState(child); if (o is int) st = (int)o; } catch {}
    int l = 0, t = 0, w = 0, h = 0; try { a.accLocation(out l, out t, out w, out h, child); } catch {}
    var it = new JItem { Kind = kind, Acc = a, Child = child, Enabled = (st & 0x1) == 0, Secret = (st & 0x20000000) != 0, Visible = (st & 0x8000) == 0 && (st & 0x10000) == 0 && w > 1 && h > 1, X = l + w / 2, Y = t + h / 2 };
    try { it.Label = S(a.get_accName(child)).Trim(); } catch {}
    if (!it.Secret) { try { it.Value = S(a.get_accValue(child)); } catch {} }
    list.Add(it);
  }
  static void Walk(IAccessible a, List<JItem> list, int depth) {
    if (depth > 14 || Seen > 4000 || list.Count >= 300) return;
    int n = 0; try { n = a.accChildCount; } catch {}
    if (n <= 0) return;
    var kids = new object[Math.Min(n, 500)]; int got = 0;
    try { AccessibleChildren(a, 0, kids.Length, kids, out got); } catch { return; }
    for (int i = 0; i < got; i++) {
      var k = kids[i] as IAccessible;
      if (k != null) { Add(list, k, 0); Walk(k, list, depth + 1); }
      else if (kids[i] is int) Add(list, a, kids[i]);
    }
  }
  public static List<JItem> Read(IntPtr h) {
    Seen = 0; var list = new List<JItem>();
    var iid = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71"); object o;
    if (AccessibleObjectFromWindow(h, 0, ref iid, out o) != 0 || o == null) return list;   // the whole window: menus and its client area
    Walk((IAccessible)o, list, 0);
    var shown = list.FindAll(x => x.Visible); var use = shown.Count > 0 ? shown : list;   // a hidden desktop still lists its controls
    if (use.Count > 150) use = use.GetRange(0, 150);
    for (int i = 0; i < use.Count; i++) use[i].Ref = i + 1;
    return use;
  }
  // Finds the same thing again (same name and kind, nearest to where it was) and uses it the way Windows offers.
  public static string Do(IntPtr h, string label, string kind, int x, int y, string mode, string text) {
    JItem best = null; long bd = long.MaxValue;
    foreach (var it in Read(h)) { if (it.Label != label || it.Kind != kind) continue; long d = Math.Abs(it.X - x) + Math.Abs(it.Y - y); if (d < bd) { bd = d; best = it; } }
    if (best == null) throw new Exception("That is not in the window any more.");
    if (mode == "type") {
      try { best.Acc.set_accValue(best.Child, text); if (S(best.Acc.get_accValue(best.Child)) == text) return "OK"; } catch {}
      try { best.Acc.accSelect(1, best.Child); } catch {}   // take the focus; the keys follow from PowerShell
      return "FOCUS";
    }
    try { best.Acc.accDoDefaultAction(best.Child); return "OK"; } catch {}
    if (best.Visible) { JW.SetCursorPos(best.X, best.Y); System.Threading.Thread.Sleep(80); JW.mouse_event(2, 0, 0, 0, UIntPtr.Zero); JW.mouse_event(4, 0, 0, 0, UIntPtr.Zero); return "OK"; }
    throw new Exception("Windows wouldn't let me press that.");
  }
}
`;
// Built once into a small library in the temp folder and reused, so each step starts in a moment.
const CS_ID = require('crypto').createHash('sha1').update(CS).digest('hex').slice(0, 10);
const PS_HEAD = `$ErrorActionPreference='Stop'
$dll=Join-Path $env:TEMP 'jarvis-screen-${CS_ID}.dll'
if (-not (Test-Path $dll)) {
  $acc=[System.Reflection.Assembly]::LoadWithPartialName('Accessibility').Location
  $tmp=Join-Path $env:TEMP ('jarvis-screen-' + [guid]::NewGuid().ToString('N') + '.dll')
  Add-Type -ReferencedAssemblies $acc -OutputAssembly $tmp -OutputType Library -TypeDefinition @'
${CS}
'@
  try { Move-Item $tmp $dll -ErrorAction Stop } catch { Remove-Item $tmp -ErrorAction SilentlyContinue }
}
Add-Type -Path $dll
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
`;

const psq = s => `'${String(s).replace(/'/g, "''")}'`;
const SCREEN_PS = {
  // A point 0–1000 across and down the primary screen, measured in this same process so the DPI scale matches.
  clickAt: (x, y) => `${PS_HEAD}
Add-Type -AssemblyName System.Windows.Forms
$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$px=[int]($b.X + $b.Width * ${Math.max(0, Math.min(1000, Number(x) || 0))} / 1000); $py=[int]($b.Y + $b.Height * ${Math.max(0, Math.min(1000, Number(y) || 0))} / 1000)
[void][JW]::SetCursorPos($px,$py); Start-Sleep -Milliseconds 80
[JW]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [JW]::mouse_event(4,0,0,0,[UIntPtr]::Zero); 'OK'`,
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
$items=@([JA]::Read($h) | ForEach-Object { [pscustomobject]@{ ref=$_.Ref; kind=$_.Kind; label=$_.Label; value=$_.Value; enabled=$_.Enabled; secret=$_.Secret; x=$_.X; y=$_.Y } })
[pscustomobject]@{ title=(JName $h); app=(JProc $h); focused=''; total=[JA]::Seen; items=$items } | ConvertTo-Json -Depth 4 -Compress`,
  act: (app, item, kind, text = '') => `${PS_HEAD}
$h=JTarget ${psq(app)}
if ($h -eq [IntPtr]::Zero) { throw 'The window is gone.' }
[void][JW]::SetForegroundWindow($h)
$r=[JA]::Do($h, ${psq(item.label || '')}, ${psq(item.kind || '')}, ${Number(item.x) || 0}, ${Number(item.y) || 0}, ${psq(kind)}, ${psq(text)})
if ($r -eq 'FOCUS') { Start-Sleep -Milliseconds 150; Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${psq(require('./actions').sendKeysEscape(text))}) }
'OK'`
};

module.exports = { operate, riskOf, parseStep, stepPrompt, pointPrompt, windowForPrompt, describeStep, SCREEN_PS, OFF_LIMITS, MAX_STEPS };
