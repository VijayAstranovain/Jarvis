# Listens offline for "Jarvis" using Windows' built-in speech engine.
# Prints "READY <language>" once, "WAKE <confidence>" each time it hears the wake word,
# and "NEAR <confidence> <text>" for close misses so the log shows what it heard.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  if (-not $installed -or $installed.Count -eq 0) { [Console]::Out.WriteLine('ERROR no Windows speech recognizer is installed (Settings > Time & language > Speech)'); exit 2 }
  # Indian English first (it hears an Indian accent best), then US/UK English, then whatever is installed.
  $pick = $null
  foreach ($c in @('en-IN', 'en-US', 'en-GB')) { if (-not $pick) { $pick = $installed | Where-Object { $_.Culture.Name -eq $c } | Select-Object -First 1 } }
  if (-not $pick) { $pick = $installed | Where-Object { $_.Culture.Name -like 'en-*' } | Select-Object -First 1 }
  if (-not $pick) { $pick = $installed | Select-Object -First 1 }
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($pick)
  $engine.SetInputToDefaultAudioDevice()

  $words = New-Object System.Speech.Recognition.Choices
  # His name is set in Settings › General (Jarvis by default, or Raghav, …).
  $name = $env:JARVIS_WAKE_NAME; if (-not $name) { $name = 'Jarvis' }
  $phrases = @($name, "Hey $name", "OK $name", "Hi $name", "$name wake up", "$name are you there")
  if ($name -eq 'Jarvis') { $phrases += @('Javis', 'Hey Javis', 'Jervis', 'Hey Jervis') }
  $words.Add([string[]]$phrases)
  $builder = New-Object System.Speech.Recognition.GrammarBuilder
  $builder.Culture = $pick.Culture
  $builder.Append($words)
  $wake = New-Object System.Speech.Recognition.Grammar($builder)
  $wake.Name = 'wake'
  $engine.LoadGrammar($wake)

  # Everyday speech goes to this grammar instead, so normal talk doesn't trigger Jarvis.
  $other = New-Object System.Speech.Recognition.DictationGrammar
  $other.Name = 'other'
  $engine.LoadGrammar($other)

  $threshold = 0.55
  if ($env:JARVIS_WAKE_THRESHOLD) { $threshold = [double]$env:JARVIS_WAKE_THRESHOLD }

  [Console]::Out.WriteLine('READY ' + $pick.Culture.Name); [Console]::Out.Flush()
  while ($true) {
    $r = $engine.Recognize()
    if (-not $r) { continue }
    $text = $r.Text
    # Dictation sometimes wins but still wrote the name down: that counts too.
    $named = ($text -match '\b(hey |ok |hi )?(jarvis|javis|jervis|jarvi|jar vis)\b' -and $name -eq 'Jarvis') -or ($text -match ('\b' + [regex]::Escape($name) + '\b'))
    if (($r.Grammar.Name -eq 'wake' -and $r.Confidence -ge $threshold) -or ($r.Grammar.Name -eq 'other' -and $named -and $text.Split(' ').Count -le 4)) {
      [Console]::Out.WriteLine('WAKE ' + [Math]::Max($r.Confidence, 0.6)); [Console]::Out.Flush()
    } elseif ($r.Grammar.Name -eq 'wake' -or $named) {
      [Console]::Out.WriteLine('NEAR ' + [Math]::Round($r.Confidence, 2) + ' ' + $text); [Console]::Out.Flush()
    }
  }
} catch {
  [Console]::Out.WriteLine('ERROR ' + $_.Exception.Message); [Console]::Out.Flush()
  exit 1
}
