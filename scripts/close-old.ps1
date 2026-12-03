# Closes a Jarvis that is still running from this folder (and all its helper processes),
# so start.bat / setup.bat always run the newest files. Writes what it did to %TEMP%\jarvis-start.log.
param([string]$Folder)
$exe = [System.IO.Path]::GetFullPath((Join-Path $Folder 'node_modules\electron\dist\electron.exe'))
function Mine { @(Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -and ([System.IO.Path]::GetFullPath($_.Path) -ieq $exe) }) }
$found = Mine
# /T closes the whole tree: the main process and its window, GPU and helper processes.
foreach ($p in $found) { & taskkill.exe /F /T /PID $p.Id *> $null }
for ($i = 0; $i -lt 40; $i++) { $left = Mine; if ($left.Count -eq 0) { break }; foreach ($p in $left) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 250 }
$line = "$(Get-Date -Format s) Jarvis processes found: $($found.Count), still running: $($left.Count) ($exe)"
Add-Content -Path (Join-Path $env:TEMP 'jarvis-start.log') -Value $line
Write-Output $line
