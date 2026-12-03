# Basic meeting notes without a Whisper key: Windows dictation, microphone only, English.
# Prints one recognised sentence per line until stopped.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  [Console]::Out.WriteLine('READY'); [Console]::Out.Flush()
  while ($true) {
    $r = $engine.Recognize([TimeSpan]::FromSeconds(30))
    if ($r -and $r.Confidence -ge 0.3 -and $r.Text.Trim()) {
      [Console]::Out.WriteLine('LINE ' + $r.Text); [Console]::Out.Flush()
    }
  }
} catch {
  [Console]::Out.WriteLine('ERROR ' + $_.Exception.Message); [Console]::Out.Flush()
  exit 1
}
