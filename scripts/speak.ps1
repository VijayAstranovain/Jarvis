# Speaks the text it receives on standard input. Prefers a British male voice (George), then David.
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$installed = $s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }
$wanted = @()
if ($env:JARVIS_VOICE) { $wanted += $env:JARVIS_VOICE }
$wanted += @('Microsoft George', 'Microsoft George Desktop', 'Microsoft Ryan', 'Microsoft David Desktop', 'Microsoft David')
foreach ($v in $wanted) { if ($installed -contains $v) { $s.SelectVoice($v); break } }
$s.Rate = 1
$text = [Console]::In.ReadToEnd()
if ($text.Trim()) { $s.Speak($text) }
