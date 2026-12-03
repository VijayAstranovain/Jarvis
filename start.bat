@echo off
rem For running from source. Starts Jarvis with no console window; closing this window does not stop Jarvis.
rem An older Jarvis that is still running is closed first, so the newest files are always the ones that run.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" ( echo Run setup.bat first. & pause & exit /b 1 )
rem Close the Jarvis running from this folder (its id is in .jarvis.pid), with all its helper processes.
if exist "%~dp0.jarvis.pid" for /f "usebackq delims=" %%p in ("%~dp0.jarvis.pid") do taskkill /F /T /FI "PID eq %%p" /FI "IMAGENAME eq electron.exe" >nul 2>&1
if exist "%~dp0.jarvis.pid" del "%~dp0.jarvis.pid" >nul 2>&1
ping -n 2 127.0.0.1 >nul
start "" "node_modules\electron\dist\electron.exe" "%~dp0." --replace
exit
