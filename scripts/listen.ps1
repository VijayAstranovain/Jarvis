# Offline fallback: hears one sentence with Windows speech recognition and prints it.
# Used only when no Whisper key (OpenAI or Groq) is set in config.json.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2)
  $r = $engine.Recognize([TimeSpan]::FromSeconds(7))
  if ($r) { [Console]::Out.WriteLine($r.Text) }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
