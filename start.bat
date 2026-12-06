@echo off
rem For running from source. Starts Jarvis with no console window; closing this window does not stop Jarvis.
rem An older Jarvis that is still running is closed first, so the newest files are always the ones that run.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" ( echo Run setup.bat first. & pause & exit /b 1 )
rem Close the Jarvis running from this folder (its id is in .jarvis.pid), with all its helper processes.
rem Then wait until it has really gone (up to 20 s): while it is still closing, a new Jarvis would see it and quit.
if exist "%~dp0.jarvis.pid" for /f "usebackq delims=" %%p in ("%~dp0.jarvis.pid") do ( taskkill /F /T /FI "PID eq %%p" /FI "IMAGENAME eq electron.exe" >nul 2>&1 & call :waitgone %%p )
if exist "%~dp0.jarvis.pid" del "%~dp0.jarvis.pid" >nul 2>&1
ping -n 2 127.0.0.1 >nul
start "" "node_modules\electron\dist\electron.exe" "%~dp0." --replace
exit

:waitgone
for /l %%i in (1,1,20) do (
  tasklist /fi "PID eq %1" /fo csv /nh | find "\"%1\"" >nul || goto :eof
  ping -n 2 127.0.0.1 >nul
)
goto :eof
