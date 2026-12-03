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
function signIn() {
  const script = "if (-not (Get-Command az -ErrorAction SilentlyContinue)) { Write-Host 'Installing the Azure CLI...' -ForegroundColor Cyan; winget install -e --id Microsoft.AzureCLI --accept-source-agreements --accept-package-agreements; $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }; Write-Host 'Sign in with your Azure account in the browser. Run this again to add another account.' -ForegroundColor Cyan; az login; Write-Host 'Done. Go back to Jarvis and press Refresh subscriptions.' -ForegroundColor Green";
  spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-Command', script], { windowsHide: true, detached: true }).unref();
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

module.exports = { signIn, subscriptions, overview, act, ACTIONS };
