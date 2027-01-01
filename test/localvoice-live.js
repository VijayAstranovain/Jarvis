// Real check: the free voice on this PC speaks, quicker than it takes to say it, and Jarvis's own ears understand it.
const fs = require('fs'), os = require('os'), path = require('path');
const { createLocalVoice } = require('../src/localvoice'), { createLocalHearing } = require('../src/localhear');
const words = s => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
(async () => {
  const dir = process.env.JARVIS_VOICE_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-voice-')), log = m => console.log('  ' + m), V = createLocalVoice({ dir, log }), H = createLocalHearing({ dir, log }), bad = [], ok = (v, t) => { console.log((v ? 'PASS ' : 'FAIL ') + t); if (!v) bad.push(t); };
  if (!await V.install()) { console.log('SKIP localvoice: the download did not work on this machine'); return; }
  const ears = await H.install(); await V.speak('Ready.', 'male');
  const tried = {}, list = [['Good morning, sir. You have two meetings today, and Chaitanya is waiting for your answer.', 'male'], ['The report for Hyderabad is ready.', 'female']];
  for (const [t, g] of list) {
    const s = Date.now(), a = await V.speak(t, g), ms = Date.now() - s, rate = a.bytes.readUInt32LE(24), n = (a.bytes.length - 44) / 2, secs = n / rate;
    ok(ms < secs * 1000, `${g}: ${ms} ms to make ${secs.toFixed(1)} s of speech`);
    if (!ears) continue;
    const pcm = new Float32Array(Math.floor(secs * 16000)); for (let i = 0; i < pcm.length; i++) pcm[i] = a.bytes.readInt16LE(44 + Math.min(n - 1, Math.floor(i * rate / 16000)) * 2) / 32768;
    const heard = await H.transcribe(pcm), w = words(t), got = new Set(words(heard)), hit = w.filter(x => got.has(x)).length / w.length;
    if (hit <= 0.7 && !tried[t]) { tried[t] = 1; list.push([t, g]); console.log(`NOTE ${g}: heard "${heard}", said once more`); continue; }   // the voice is a little different each time
    ok(hit > 0.7, `${g} is understood (${Math.round(hit * 100)}% of words): ${heard}`);
  }
  console.log(bad.length ? 'FAIL localvoice' : 'ALL VOICE CHECKS PASSED'); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log('FAIL localvoice: ' + e.message); process.exit(1); });
