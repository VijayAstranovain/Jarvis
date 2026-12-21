// Real check on Windows: downloads the real Parakeet model, unpacks it with Windows' tar.exe, and hears two
// Windows voices (David, Zira) say commands, on this PC with no online service.
const { spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const sherpa = require('sherpa-onnx-node');
const { createLocalHearing } = require('../src/localhear');

const out = path.join(__dirname, 'out', 'localhear'); fs.mkdirSync(out, { recursive: true });
const SAY = [['David', 'Jarvis, open YouTube and play some music.'], ['Zira', 'What is on my calendar today?']];
function synth(voice, text, i) {
  const file = path.join(out, `${voice}-${i}.wav`);
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like '*${voice}*' } | Select-Object -First 1; if (-not $v) { exit 3 }; $s.SelectVoice($v.VoiceInfo.Name); $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile('${file}', $f); $s.Speak('${text.replace(/'/g, "''")}'); $s.Dispose()`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
  if (r.status === 3) return null;
  if (r.status !== 0) throw new Error('speech synthesis failed: ' + r.stderr);
  return sherpa.readWave(file).samples;
}
const words = s => String(s).toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
(async () => {
  if (process.platform !== 'win32') { console.log('SKIP localhear-live: Windows only'); return; }
  const dir = path.join(os.tmpdir(), 'jarvis-localhear');
  const h = createLocalHearing({ dir, log: m => console.log('  ' + m) });
  let t = Date.now();
  if (!(await h.install())) throw new Error('install failed: ' + h.lastError());
  console.log(`model installed in ${Math.round((Date.now() - t) / 1000)} s`);
  for (const [i, [voice, text]] of SAY.entries()) {
    const pcm = synth(voice, text, i);
    if (!pcm) { console.log(`SKIP ${voice}: voice not installed`); continue; }
    t = Date.now();
    const heard = await h.transcribe(pcm);
    const want = words(text), got = new Set(words(heard));
    const hit = want.filter(w => got.has(w)).length / want.length;
    console.log(`${voice}: "${heard}" (${Date.now() - t} ms, ${Math.round(hit * 100)}% of words)`);
    if (hit < 0.7) throw new Error(`heard too little of "${text}"`);
  }
  console.log('local hearing works on Windows');
})().catch(e => { console.error(e); process.exit(1); });
