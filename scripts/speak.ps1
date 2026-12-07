# Speaks the text it receives on standard input.
# JARVIS_GENDER (male/female) picks the voice: British George/Ryan or David for male, Hazel, Heera, Susan or Zira for female.
# JARVIS_VOICE, if set and the same gender, is tried first.
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$female = $env:JARVIS_GENDER -eq 'female'
$want = if ($female) { 'Female' } else { 'Male' }
$voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo }
$names = @()
if ($env:JARVIS_VOICE) { $names += $env:JARVIS_VOICE }
if ($female) { $names += @('Microsoft Hazel', 'Microsoft Hazel Desktop', 'Microsoft Heera', 'Microsoft Susan', 'Microsoft Zira Desktop', 'Microsoft Zira') }
else { $names += @('Microsoft George', 'Microsoft George Desktop', 'Microsoft Ryan', 'Microsoft Ravi', 'Microsoft David Desktop', 'Microsoft David') }
$picked = $null
foreach ($n in $names) { $v = $voices | Where-Object { $_.Name -eq $n -and "$($_.Gender)" -eq $want } | Select-Object -First 1; if ($v) { $picked = $v.Name; break } }
if (-not $picked) { $v = $voices | Where-Object { "$($_.Gender)" -eq $want } | Select-Object -First 1; if ($v) { $picked = $v.Name } }
if ($picked) { $s.SelectVoice($picked) }
$s.Rate = 1
$text = [Console]::In.ReadToEnd()
if ($text.Trim()) { $s.Speak($text) }
