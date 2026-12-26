// Real check: the real app hears a room through a (recorded) microphone and must answer to his name in it.
// Run: WAKE_WAV=room.wav WAKE_MODELS=<folder with the speech model> electron --use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=room.wav test/wake-live.js
// Prints which clips woke him. WAKE_WAV may have music in it: 24 Dec, Jarvis went deaf while YouTube played.
const { app } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const wav = process.env.WAKE_WAV, models = process.env.WAKE_MODELS, seconds = Number(process.env.WAKE_SECONDS || 105);
if (!wav || !models) { console.log('SKIP wake-live: set WAKE_WAV and WAKE_MODELS'); process.exit(0); }
process.env.JARVIS_SMOKE = '1';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-wake-'));
fs.symlinkSync(models, path.join(dir, 'models'));
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ presence: false, camera: false, detectCalls: false, hermes: false, speakReplies: false, fastBrain: false, brain: 'groq', clap: false }));
app.setPath('userData', dir);
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.disableHardwareAcceleration();
process.on('uncaughtException', e => { if (!/powershell/.test(e.message)) console.log('CRASH ' + e.stack); });
process.on('unhandledRejection', () => {});
require('../main.js');
const t0 = Date.now(); let at = 0;
const log = path.join(dir, 'jarvis.log');
setInterval(() => {
  let s = ''; try { s = fs.readFileSync(log, 'utf8'); } catch { return; }
  for (const l of s.slice(at).split('\n').filter(Boolean)) if (/wake|heard|hear|state|listening|quick|fallback|brain|noise|overlay/i.test(l)) console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${l.replace(/^\S+\s/, '').slice(0, 200)}`);
  at = s.length;
}, 500);
setTimeout(() => {
  const woke = (fs.readFileSync(log, 'utf8').match(/wake: heard his name[^\n]*/g) || []);
  console.log(`WOKE ${woke.length}`); app.exit(0);
}, seconds * 1000);
