# Listens offline for "Jarvis" using Windows' built-in speech engine.
# Prints "WAKE <confidence>" each time it hears the wake word.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()

  $words = New-Object System.Speech.Recognition.Choices
  $words.Add([string[]]@('Jarvis', 'Hey Jarvis', 'OK Jarvis', 'Jarvis wake up'))
  $builder = New-Object System.Speech.Recognition.GrammarBuilder
  $builder.Append($words)
  $wake = New-Object System.Speech.Recognition.Grammar($builder)
  $wake.Name = 'wake'
  $engine.LoadGrammar($wake)

  # Everyday speech goes to this grammar instead, so normal talk doesn't trigger Jarvis.
  $other = New-Object System.Speech.Recognition.DictationGrammar
  $other.Name = 'other'
  $engine.LoadGrammar($other)

  $threshold = 0.72
  if ($env:JARVIS_WAKE_THRESHOLD) { $threshold = [double]$env:JARVIS_WAKE_THRESHOLD }

  [Console]::Out.WriteLine('READY'); [Console]::Out.Flush()
  while ($true) {
    $r = $engine.Recognize()
    if ($r -and $r.Grammar.Name -eq 'wake' -and $r.Confidence -ge $threshold) {
      [Console]::Out.WriteLine('WAKE ' + $r.Confidence); [Console]::Out.Flush()
    }
  }
} catch {
  [Console]::Out.WriteLine('ERROR ' + $_.Exception.Message); [Console]::Out.Flush()
  exit 1
}
