@echo off
rem Runs Jarvis from source, for before the installer exists. Normal use: install "Jarvis Setup.exe" from GitHub Releases.
title Jarvis setup
cd /d "%~dp0"
echo.
echo  ===================================
echo            J A R V I S   setup
echo  ===================================
echo.
echo  [1/4] Checking Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo        Node.js is not installed. Opening the download page...
  echo        Install the LTS version, then run setup.bat again.
  start https://nodejs.org/en/download
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo        Found Node %%v
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do echo        Installing Jarvis %%v
echo.
echo  [2/4] Installing Jarvis's parts (a minute the first time)...
rem Close the Jarvis running from this folder (its id is in .jarvis.pid), with all its helper processes.
if exist "%~dp0.jarvis.pid" for /f "usebackq delims=" %%p in ("%~dp0.jarvis.pid") do taskkill /F /T /FI "PID eq %%p" /FI "IMAGENAME eq electron.exe" >nul 2>&1
if exist "%~dp0.jarvis.pid" del "%~dp0.jarvis.pid" >nul 2>&1
call npm install --no-audit --no-fund --loglevel=error --progress=true
if errorlevel 1 ( echo        Install failed. Send a screenshot of this window to Claude. & pause & exit /b 1 )
echo        Done.
echo.
echo  [3/4] Getting the Electron runtime (about 100 MB)...
if exist "node_modules\electron\dist\electron.exe" (
  echo        Already here.
  goto shortcuts
)
for /f "delims=" %%v in ('node -p "require('./node_modules/electron/package.json').version"') do set EV=%%v
set ARCH=x64
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set ARCH=arm64
set ZIP=%TEMP%\electron-v%EV%-win32-%ARCH%.zip
where curl >nul 2>nul
if errorlevel 1 goto viaelectron
echo        Downloading Electron %EV%, progress below:
curl.exe -L -# --fail -o "%ZIP%" "https://github.com/electron/electron/releases/download/v%EV%/electron-v%EV%-win32-%ARCH%.zip"
if errorlevel 1 goto viaelectron
echo        Unpacking...
if not exist "node_modules\electron\dist" mkdir "node_modules\electron\dist"
tar -xf "%ZIP%" -C "node_modules\electron\dist"
if errorlevel 1 goto viaelectron
<nul set /p ="electron.exe" > "node_modules\electron\path.txt"
del "%ZIP%" >nul 2>nul
goto checked
:viaelectron
echo        Using Electron's own downloader (no progress bar, please wait)...
call node node_modules\electron\install.js
:checked
if not exist "node_modules\electron\dist\electron.exe" ( echo        Could not download Electron. Check the internet connection and run setup.bat again. & pause & exit /b 1 )
echo        Done.
:shortcuts
echo.
echo  [4/4] Adding Jarvis to the Start menu, the desktop and Windows startup...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s=New-Object -ComObject WScript.Shell; $exe=Join-Path '%~dp0' 'node_modules\electron\dist\electron.exe';" ^
  "foreach($d in @([Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Startup'))){" ^
  "$l=$s.CreateShortcut((Join-Path $d 'Jarvis.lnk')); $l.TargetPath=$exe; $l.Arguments='\"%~dp0.\"'; $l.WorkingDirectory='%~dp0'; $l.IconLocation=(Join-Path '%~dp0' 'assets\icon.ico'); $l.Description='Jarvis'; $l.Save()}"
echo        Done.
echo.
echo  All set. Starting Jarvis now. You can close this window; Jarvis keeps running.
echo  If he says his brain is not connected, right-click the Jarvis tray icon and choose "Connect brain".
start "" "node_modules\electron\dist\electron.exe" "%~dp0." --replace
ping -n 8 127.0.0.1 >nul
