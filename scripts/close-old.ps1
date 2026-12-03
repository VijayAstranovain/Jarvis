# Closes a Jarvis that is still running from this folder, so start.bat / setup.bat always run the newest files.
# Writes what it did to %TEMP%\jarvis-start.log.
param([string]$Folder)
$exe = [System.IO.Path]::GetFullPath((Join-Path $Folder 'node_modules\electron\dist\electron.exe'))
$all = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue)
$mine = @($all | Where-Object { $_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq $exe) })
foreach ($p in $mine) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
# Wait (up to 5 s) until they are really gone, so the new copy doesn't meet the old one.
for ($i = 0; $i -lt 25; $i++) {
  $left = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq $exe) })
  if ($left.Count -eq 0) { break }
  Start-Sleep -Milliseconds 200
}
$line = "$(Get-Date -Format s) electron running: $($all.Count), from this folder: $($mine.Count), still running: $($left.Count) ($exe)"
Add-Content -Path (Join-Path $env:TEMP 'jarvis-start.log') -Value $line
Write-Output $line
