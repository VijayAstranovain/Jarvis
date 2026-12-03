@echo off
rem For running from source. Starts Jarvis with no console window; closing this window does not stop Jarvis.
rem An older Jarvis that is still running is closed first, so the newest files are always the ones that run.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" ( echo Run setup.bat first. & pause & exit /b 1 )
powershell -NoProfile -Command "Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\node_modules\electron\dist\electron.exe' -and (Get-CimInstance Win32_Process -Filter ('ProcessId=' + $_.Id)).CommandLine -match 'jarvis' } | Stop-Process -Force" >nul 2>nul
ping -n 2 127.0.0.1 >nul
start "" "node_modules\electron\dist\electron.exe" "%~dp0."
exit
