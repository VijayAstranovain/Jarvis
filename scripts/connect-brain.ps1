# Installs Claude Code (Jarvis's brain) if needed, then signs you in with your Claude account.
$host.UI.RawUI.WindowTitle = 'Connect Jarvis to Claude'
$claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
if (-not (Test-Path $claude) -and -not (Get-Command claude -ErrorAction SilentlyContinue)) {
  Write-Host 'Installing Claude Code, Jarvis''s brain. This takes a minute and shows no progress...' -ForegroundColor Cyan
  irm https://claude.ai/install.ps1 | iex
}
if (-not (Test-Path $claude)) { $claude = 'claude' }
Write-Host ''
Write-Host 'Now sign in with your Claude account in the browser window that opens.' -ForegroundColor Cyan
Write-Host 'When you see the Claude prompt, type  /exit  and press Enter.' -ForegroundColor Cyan
Write-Host ''
& $claude
Write-Host ''
Write-Host 'All set. Jarvis can think now. You can close this window.' -ForegroundColor Green
