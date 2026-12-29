// A natural voice made on this PC: Supertonic 3 (int8), run by sherpa-onnx. Free, no key, works without the internet,
// and quicker than a cloud voice: about half a second for a short sentence on two cores (27 Dec: "there are free things").
// About 129 MB, downloaded once into Jarvis's folder and unpacked with Windows' own tar.exe.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const NAME = 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11';
const URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${NAME}.tar.bz2`;
const FILES = { durationPredictor: 'duration_predictor.int8.onnx', textEncoder: 'text_encoder.int8.onnx', vectorEstimator: 'vector_estimator.int8.onnx', vocoder: 'vocoder.int8.onnx', ttsJson: 'tts.json', unicodeIndexer: 'unicode_indexer.bin', voiceStyle: 'voice.bin' };
const SPEAKER = { male: 6, female: 0 };   // of its ten voices: a low, calm man (about 94 Hz) and a clear woman
const LANG = text => /[ऀ-ॿ]/.test(text) ? 'hi' : /[ఀ-౿஀-௿ಀ-೿]/.test(text) ? '' : 'en';   // Telugu, Tamil, Kannada: not in this model
function wav(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return b;
}
function createLocalVoice({ dir, log = () => {}, minBytes = 100e6, fetchImpl = (...a) => fetch(...a), sherpa = () => require('sherpa-onnx-node'), pace = () => 1,
  untar = (archive, into) => new Promise((ok, no) => execFile('tar', ['-xjf', archive, '-C', into], { windowsHide: true, timeout: 10 * 60000 }, e => e ? no(new Error('could not unpack it: ' + e.message)) : ok())) } = {}) {
  const root = path.join(dir, 'models'), home = path.join(root, NAME);
  let tts = null, loading = null, fetching = null, bad = 0, queue = Promise.resolve();
  const installed = () => Object.values(FILES).every(f => { try { return fs.statSync(path.join(home, f)).size > 0; } catch { return false; } });
  function install() {
    if (installed()) return Promise.resolve(true);
    if (fetching) return fetching;
    fetching = (async () => {
      fs.mkdirSync(root, { recursive: true }); const part = path.join(root, NAME + '.part');
      log('free voice: downloading (129 MB, once)');
      const res = await fetchImpl(URL, { redirect: 'follow' }); if (!res.ok) throw new Error('download said ' + res.status);
      if (res.body && typeof res.body.getReader === 'function') await require('stream/promises').pipeline(require('stream').Readable.fromWeb(res.body), fs.createWriteStream(part));
      else fs.writeFileSync(part, Buffer.from(await res.arrayBuffer()));
      if (fs.statSync(part).size < minBytes) throw new Error('the download was cut off');
      await untar(part, root); fs.rmSync(part, { force: true });
      if (!installed()) throw new Error('files are missing after unpacking');
      log('free voice: ready'); return true;
    })().catch(e => { log('free voice: ' + e.message + '; tried again later'); try { fs.rmSync(path.join(root, NAME + '.part'), { force: true }); } catch {} return false; }).finally(() => { fetching = null; });
    return fetching;
  }
  async function ready() {
    if (tts) return tts;
    if (!loading) {
      const s = sherpa(), m = {}; for (const [k, f] of Object.entries(FILES)) m[k] = path.join(home, f);
      const config = { model: { supertonic: m, numThreads: Math.max(2, Math.min(4, Math.floor(require('os').cpus().length / 2))), provider: 'cpu', debug: false }, maxNumSentences: 1 };
      loading = (s.OfflineTts.createAsync ? s.OfflineTts.createAsync(config) : Promise.resolve(new s.OfflineTts(config))).then(t => (tts = t), e => { loading = null; throw e; });
    }
    return loading;
  }
  async function make(text, gender) {
    const t = await ready(), s = sherpa();
    const a = await t.generateAsync({ text: String(text).slice(0, 1200), enableExternalBuffer: false, generationConfig: new s.GenerationConfig({ sid: SPEAKER[gender] ?? SPEAKER.male, speed: 1.05 * pace(), numSteps: 6, extra: { lang: LANG(text) || 'en' } }) });
    if (!a || !a.samples || !a.samples.length) throw new Error('the free voice made no sound');
    return { bytes: wav(a.samples, a.sampleRate), mime: 'audio/wav' };
  }
  return {
    install, installed, can: text => Date.now() > bad && installed() && Boolean(LANG(text)),
    warm: () => { if (installed()) ready().catch(e => { bad = Date.now() + 3600000; log('free voice: ' + e.message); }); },
    // One sentence after another: the engine makes one at a time.
    speak(text, gender) { const p = queue.then(() => make(text, gender)); queue = p.catch(() => {}); return p.catch(e => { bad = Date.now() + 10 * 60000; throw e; }); }
  };
}
module.exports = { createLocalVoice, wav, NAME };
