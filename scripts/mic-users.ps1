# Lists the apps using the microphone right now (the same data behind Windows' mic icon in the taskbar).
# Jarvis uses this to know you're on a call, so it stays quiet and offers to take notes.
$base = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'
$keys = @()
$keys += Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -ne 'NonPackaged' }
$keys += Get-ChildItem (Join-Path $base 'NonPackaged') -ErrorAction SilentlyContinue
foreach ($k in $keys) {
  $p = Get-ItemProperty -Path $k.PSPath -ErrorAction SilentlyContinue
  if ($p -and $p.LastUsedTimeStart -gt 0 -and $p.LastUsedTimeStop -eq 0) { $k.PSChildName }
}
