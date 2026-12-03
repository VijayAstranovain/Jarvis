# Offline fallback: hears one request with Windows speech recognition and prints it.
# Used only when no Whisper key (Groq or OpenAI) is set. Whisper is far better with Indian English, Telugu and Hindi.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  # Prefer an Indian English recognizer when Windows has one, then any English one.
  $all = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  $pick = $all | Where-Object { $_.Culture.Name -eq 'en-IN' } | Select-Object -First 1
  if (-not $pick) { $pick = $all | Where-Object { $_.Culture.Name -like 'en-*' } | Select-Object -First 1 }
  if ($pick) { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($pick) } else { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine }
  $engine.SetInputToDefaultAudioDevice()
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(6)    # time to start talking
  $engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(2.0)      # a natural pause doesn't cut you off
  $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromSeconds(2.0)
  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(0)
  # Recognize() stops at the first pause, so keep listening and join the pieces until you stop talking.
  $parts = @()
  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    $r = $engine.Recognize([TimeSpan]::FromSeconds(12))
    if (-not $r) { break }
    $parts += $r.Text
    $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(1.6)  # after the first words, a short pause means you're done
  }
  if ($parts.Count) { [Console]::Out.WriteLine(($parts -join ' ')) }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
