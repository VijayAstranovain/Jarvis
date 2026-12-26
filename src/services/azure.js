// Azure through the Azure CLI ("az"), which keeps its own secure sign-in for each of your accounts.
// Jarvis stores only which subscription each entry points to.
const { execFile, spawn } = require('child_process');

function az(args, timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile('az', [...args, '-o', 'json'], { shell: process.platform === 'win32', windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const m = String(stderr || err.message);
        if (/not recognized|ENOENT|not found/i.test(m)) return reject(new Error('Azure CLI is not installed. In the Accounts window, choose "Sign in to Azure" to set it up.'));
        if (/az login|AADSTS|expired|re-authenticate/i.test(m)) return reject(new Error('Azure sign-in has expired. Choose "Sign in to Azure" in the Accounts window.'));
        return reject(new Error(m.trim().split('\n').pop().slice(0, 200)));
      }
      try { resolve(stdout.trim() ? JSON.parse(stdout) : null); } catch { resolve(stdout); }
    });
  });
}

// Opens a window where you sign in (installs the Azure CLI first if needed).
// Windows likes to hand the CLI an old, expired sign-in (AADSTS50132, 26 Dec), so the browser is used instead of it, as
// Microsoft advises. The result is tested for real, the known tenants are tried one by one, and "Done" is only said when it is.
function signInScript(tenants = []) {
  const ids = [...new Set(tenants)].filter(t => /^[0-9a-f-]{36}$/i.test(t)).map(t => `'${t}'`).join(',');
  return ["if (-not (Get-Command az -ErrorAction SilentlyContinue)) { Write-Host 'Installing the Azure CLI...' -ForegroundColor Cyan; winget install -e --id Microsoft.AzureCLI --accept-source-agreements --accept-package-agreements; $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }",
    "Write-Host 'Sign in with your Azure account in the browser page that opens. Run this again to add another account.' -ForegroundColor Cyan",
    "az config set core.enable_broker_on_windows=false --only-show-errors",
    "function Test-SignIn { az account get-access-token --output none --only-show-errors 2>$null; $LASTEXITCODE -eq 0 }",
    // What Azure says is shown and read: it names the directory that wants the second step (AADSTS50076, 26 Dec), and only
    // signing in straight to that directory brings up the phone approval.
    "$said = @(); az login 2>&1 | ForEach-Object { $l = $_.ToString(); Write-Host $l; $said += $l }; $ok = ($LASTEXITCODE -eq 0) -and (Test-SignIn)",
    `$dirs = @(${ids}) + @([regex]::Matches(($said -join ' '), 'against tenant ([0-9a-fA-F-]{36})') | ForEach-Object { $_.Groups[1].Value }) | Select-Object -Unique`,
    "foreach ($t in $dirs) { if ($ok) { break }; Write-Host 'One more step: sign in again and approve it on your phone or type the code...' -ForegroundColor Cyan; az login --tenant $t; $ok = ($LASTEXITCODE -eq 0) -and (Test-SignIn) }",
    "if ($ok) { Write-Host 'Done. Go back to Jarvis and press Choose subscriptions.' -ForegroundColor Green } else { Write-Host 'The sign-in did not work. Close this window and press Sign in to Azure again, with the account that owns the subscription.' -ForegroundColor Red }"].join('; ');
}
async function signIn(tenants = []) {
  const known = (await subscriptions().catch(() => [])).map(s => s.tenantId).filter(Boolean);
  const file = require('path').join(require('os').tmpdir(), 'jarvis-azure-sign-in.ps1');
  require('fs').writeFileSync(file, '\ufeff' + signInScript([...tenants, ...known]));
  spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, detached: true }).unref();
}
// The CLI lists subscriptions from its notes even when the sign-in is dead: only a fresh token proves it works.
const check = async sub => { const t = await az(['account', 'get-access-token', '--subscription', sub]); if (!t || !t.accessToken) throw new Error('Azure sign-in has expired. Choose "Sign in to Azure" in the Accounts window.'); return t.accessToken; };

// Credits left, where Azure tells (accounts with a Microsoft Customer Agreement). Never a guess.
async function credits(sub, { token = check, get = (url, t) => fetch(url, { headers: { authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(30000) }).then(r => r.status === 204 ? null : r.ok ? r.json() : Promise.reject(new Error('Azure said ' + r.status))) } = {}) {
  const t = await token(sub), base = 'https://management.azure.com', out = [];
  const accs = ((await get(`${base}/providers/Microsoft.Billing/billingAccounts?api-version=2024-04-01`, t)) || {}).value || [];
  for (const a of accs) {
    const profiles = ((await get(`${base}${a.id}/billingProfiles?api-version=2024-04-01`, t).catch(() => null)) || {}).value || [];
    for (const p of profiles) {
      const b = (((await get(`${base}${p.id}/providers/Microsoft.Consumption/credits/balanceSummary?api-version=2024-08-01`, t).catch(() => null)) || {}).properties || {}).balanceSummary;
      const v = b && (b.estimatedBalance || b.currentBalance);
      if (v && typeof v.value === 'number') out.push({ name: (p.properties || {}).displayName || p.name, value: v.value, currency: v.currency || 'USD' });
    }
  }
  return out;
}

async function subscriptions() {
  const list = await az(['account', 'list', '--all']);
  return (list || []).map(s => ({ id: s.id, name: s.name, user: s.user && s.user.name, state: s.state, tenantId: s.tenantId }));
}

async function overview(sub) {
  const [vms, apps, resources] = await Promise.all([
    az(['vm', 'list', '-d', '--subscription', sub, '--query', '[].{name:name,group:resourceGroup,power:powerState,location:location}']).catch(e => ({ error: e.message })),
    az(['webapp', 'list', '--subscription', sub, '--query', '[].{name:name,group:resourceGroup,state:state,host:defaultHostName}']).catch(e => ({ error: e.message })),
    az(['resource', 'list', '--subscription', sub, '--query', '[].type']).catch(() => [])
  ]);
  const counts = {};
  for (const t of resources || []) { const k = String(t).split('/').pop(); counts[k] = (counts[k] || 0) + 1; }
  return { vms, apps, resourceCounts: counts };
}

// Who can get in: the people, groups and apps with a role on the subscription.
async function access(sub, { run = az } = {}) {
  const l = await run(['role', 'assignment', 'list', '--all', '--include-inherited', '--subscription', sub]);
  const by = new Map();
  for (const a of l || []) { const who = a.principalName || `${a.principalType || 'someone'} without a name`; by.set(who, { who, type: a.principalType || '', roles: [...new Set([...((by.get(who) || {}).roles || []), a.roleDefinitionName].filter(Boolean))] }); }
  return [...by.values()];
}

const ACTIONS = {
  vm_start: ['vm', 'start'], vm_stop: ['vm', 'stop'], vm_restart: ['vm', 'restart'], vm_deallocate: ['vm', 'deallocate'],
  webapp_restart: ['webapp', 'restart'], webapp_stop: ['webapp', 'stop'], webapp_start: ['webapp', 'start']
};
async function act(sub, { kind, group, name }) {
  const cmd = ACTIONS[kind];
  if (!cmd) throw new Error('Unknown Azure action');
  if (!group || !name) throw new Error('Say the resource group and the name');
  await az([...cmd, '-g', group, '-n', name, '--subscription', sub], 300000);
  return `${kind.replace('_', ' ')} done for ${name}.`;
}

module.exports = { access, signIn, signInScript, check, credits, subscriptions, overview, act, ACTIONS };
