@echo off
rem For running from source. Starts Jarvis with no console window; closing this window does not stop Jarvis.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" ( echo Run setup.bat first. & pause & exit /b 1 )
start "" "node_modules\electron\dist\electron.exe" "%~dp0."
exit
