# Closes a Jarvis that is still running from this folder (and all its helper processes),
# so start.bat / setup.bat always run the newest files. Writes what it did to %TEMP%\jarvis-start.log.
param([string]$Folder)
$dir = [System.IO.Path]::GetFullPath($Folder).TrimEnd('\')
$exe = Join-Path $dir 'node_modules\electron\dist\electron.exe'
# Helper processes run sandboxed, so Windows often hides their path; the main process shows it.
# Find the main process by its path or command line, then close its whole tree (/T).
function All { @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue) }
function Mains { @(All | Where-Object { ($_.ExecutablePath -and $_.ExecutablePath -ieq $exe) -or ($_.CommandLine -and $_.CommandLine -like "*$dir*") }) }
$all = All; $mains = Mains
$ids = @($mains | ForEach-Object { $_.ProcessId })
foreach ($id in $ids) { & taskkill.exe /F /T /PID $id *> $null }
# Anything whose parent was one of them, in case the tree kill missed it.
for ($i = 0; $i -lt 40; $i++) {
  $left = @(All | Where-Object { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId })
  if ($left.Count -eq 0) { break }
  foreach ($p in $left) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 250
}
$line = "$(Get-Date -Format s) electron.exe running: $($all.Count), Jarvis from this folder: $($mains.Count), left after closing: $($left.Count) ($dir)"
Add-Content -Path (Join-Path $env:TEMP 'jarvis-start.log') -Value $line
Write-Output $line
