// Real check on Windows: the real voice model, two different Windows voices (David and Zira).
// Jarvis learns David; another David sentence must pass, Zira must be refused.
const { spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const sherpa = require('sherpa-onnx-node');
const { createVoiceprints } = require('../src/voiceprint');

const out = path.join(__dirname, 'out', 'voices'); fs.mkdirSync(out, { recursive: true });
const SENT = ['Jarvis, open YouTube and play some music for me.', 'What is on my calendar today, and did anyone message me?', 'Turn off the lights in the living room and remind me at nine.', 'Check my email and tell me what is important right now.'];
function synth(voice, i) {
  const file = path.join(out, `${voice}-${i}.wav`);
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like '*${voice}*' } | Select-Object -First 1; if (-not $v) { exit 3 }; $s.SelectVoice($v.VoiceInfo.Name); $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile('${file}', $f); $s.Speak('${SENT[i].replace(/'/g, "''")}'); $s.Dispose()`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
  if (r.status === 3) return null;
  if (r.status !== 0) throw new Error('speech synthesis failed: ' + r.stderr);
  return sherpa.readWave(file).samples;
}
(async () => {
  if (process.platform !== 'win32') { console.log('SKIP voiceprint-live: Windows only'); return; }
  const david = SENT.map((_, i) => synth('David', i)), zira = SENT.map((_, i) => synth('Zira', i));
  if (!david[0] || !zira[0]) { console.log('SKIP voiceprint-live: David or Zira voice not installed'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-voices-'));
  const vp = createVoiceprints({ dir, log: m => console.log('  ' + m) });
  let t = Date.now(); await vp.ready(); console.log(`model ready in ${Date.now() - t} ms`);
  await vp.enroll('David', david.slice(0, 3));
  t = Date.now();
  const me = await vp.identify(david[3]);
  const other = await vp.identify(zira[3]);
  console.log(`same voice:  ${JSON.stringify(me)} (${Date.now() - t} ms for two checks)`);
  console.log(`other voice: ${JSON.stringify(other)}`);
  let fail = 0;
  if (!me.known) { console.log('FAIL the enrolled voice was refused'); fail++; }
  if (other.known) { console.log('FAIL a different voice was accepted'); fail++; }
  console.log(fail ? 'VOICEPRINT CHECKS FAILED' : 'ALL VOICEPRINT CHECKS PASSED');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.stack); process.exit(1); });
