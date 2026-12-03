@echo off
rem Runs Jarvis from source, for before the installer exists. Normal use: install "Jarvis Setup.exe" from GitHub Releases.
title Jarvis setup
cd /d "%~dp0"
echo.
echo  === Jarvis setup ===
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Opening the download page...
  echo  Install the LTS version, then run setup.bat again.
  start https://nodejs.org/en/download
  pause
  exit /b 1
)
echo  Installing Jarvis...
call npm install --no-audit --no-fund
if errorlevel 1 ( echo  Install failed. & pause & exit /b 1 )
rem Newer npm skips install scripts, which is where Electron downloads itself. Do that step directly.
if not exist "node_modules\electron\dist\electron.exe" (
  echo  Downloading the Electron runtime, about 100 MB...
  call node node_modules\electron\install.js
)
if not exist "node_modules\electron\dist\electron.exe" ( echo  Could not download Electron. Check the internet connection and run setup.bat again. & pause & exit /b 1 )
echo  Adding Jarvis to the Start menu, the desktop and Windows startup...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s=New-Object -ComObject WScript.Shell; $exe=Join-Path '%~dp0' 'node_modules\electron\dist\electron.exe';" ^
  "foreach($d in @([Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Startup'))){" ^
  "$l=$s.CreateShortcut((Join-Path $d 'Jarvis.lnk')); $l.TargetPath=$exe; $l.Arguments='\"%~dp0.\"'; $l.WorkingDirectory='%~dp0'; $l.Save()}"
echo.
echo  Done. Starting Jarvis. You can close this window; Jarvis keeps running.
echo  If it says its brain is not connected, right-click the Jarvis tray icon and choose "Connect brain".
start "" "node_modules\electron\dist\electron.exe" "%~dp0."
timeout /t 5 >nul
