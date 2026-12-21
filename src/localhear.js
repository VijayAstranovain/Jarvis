// Hearing on this PC (no internet, no Groq quota): NVIDIA Parakeet TDT 0.6B v3 (int8), run by sherpa-onnx (Apache-2.0).
// Idea from Opensky (MIT), which uses the same model. English and 24 other European languages; not Telugu or Hindi.
// The model (~490 MB) is downloaded once into Jarvis's folder and unpacked with Windows' own tar.exe.
// Audio never leaves the PC. Used first for wake checks (they're every sound near the PC), and whenever online
// hearing is rate-limited, failing or has no key. Settings › Hearing can make it the first choice for everything.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const NAME = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const FILES = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'];
const MIN_ARCHIVE = 400e6;   // the real archive is ~488 MB; anything far smaller is a cut-off download
const RATE = 16000;

// Which hearing goes first for this clip. 'local' first for wake checks (free, every sound near the PC),
// when he chose local, or when there's no online key; otherwise online first and local as the backup.
function order(cfg = {}, purpose = 'command', { onlineUsable = true, localReady = false } = {}) {
  if (cfg.localHearing === false || !localReady) return onlineUsable ? ['online'] : [];
  if (!onlineUsable || cfg.transcription === 'local' || purpose === 'wake') return onlineUsable ? ['local', 'online'] : ['local'];
  return ['online', 'local'];
}

function createLocalHearing({ dir, minBytes = MIN_ARCHIVE, log = () => {}, fetchImpl = (...a) => fetch(...a), sherpa = () => require('sherpa-onnx-node'),
  untar = (archive, into) => new Promise((resolve, reject) => execFile('tar', ['-xjf', archive, '-C', into], { windowsHide: true, timeout: 15 * 60000 },
    err => err ? reject(new Error('Could not unpack the hearing model: ' + err.message)) : resolve())) } = {}) {
  const root = path.join(dir, 'models');
  const modelDir = path.join(root, NAME);
  let recognizer = null, loading = null, fetching = null, lastError = '';

  const installed = () => FILES.every(f => { try { return fs.statSync(path.join(modelDir, f)).size > 0; } catch { return false; } });

  // Download once, in the background; Jarvis keeps working online meanwhile.
  function install() {
    if (installed()) return Promise.resolve(true);
    if (fetching) return fetching;
    fetching = (async () => {
      fs.mkdirSync(root, { recursive: true });
      const archive = path.join(root, NAME + '.tar.bz2');
      log('local hearing: downloading the speech model (about 490 MB, once)');
      const res = await fetchImpl(URL, { redirect: 'follow' });
      if (!res.ok) throw new Error(`Could not download the hearing model (${res.status}).`);
      // Streamed to disk: half a gigabyte shouldn't sit in memory.
      if (res.body && typeof res.body.getReader === 'function') {
        const { Readable } = require('stream');
        const { pipeline } = require('stream/promises');
        await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(archive + '.part'));
      } else fs.writeFileSync(archive + '.part', Buffer.from(await res.arrayBuffer()));
      if (fs.statSync(archive + '.part').size < minBytes) { try { fs.unlinkSync(archive + '.part'); } catch {} throw new Error('The hearing model download was cut off. It will try again later.'); }
      fs.renameSync(archive + '.part', archive);
      await untar(archive, root);
      try { fs.unlinkSync(archive); } catch {}
      if (!installed()) throw new Error('The hearing model is incomplete after unpacking.');
      log('local hearing: ready, Jarvis can now hear you without the internet');
      return true;
    })().catch(e => { lastError = e.message; log('local hearing: ' + e.message); return false; }).finally(() => { fetching = null; });
    return fetching;
  }

  async function ready() {
    if (recognizer) return recognizer;
    if (!installed()) throw new Error('The local hearing model is not downloaded yet.');
    if (!loading) {
      const s = sherpa(), f = n => path.join(modelDir, n);
      const config = {
        featConfig: { sampleRate: RATE, featureDim: 80 },
        modelConfig: { transducer: { encoder: f('encoder.int8.onnx'), decoder: f('decoder.int8.onnx'), joiner: f('joiner.int8.onnx') },
          tokens: f('tokens.txt'), numThreads: 2, modelType: 'nemo_transducer', debug: false }
      };
      loading = (s.OfflineRecognizer.createAsync ? s.OfflineRecognizer.createAsync(config) : Promise.resolve(new s.OfflineRecognizer(config)))
        .then(r => { recognizer = r; return r; })
        .catch(e => { loading = null; throw e; });
    }
    return loading;
  }

  // pcm: Float32Array of 16 kHz mono samples (the overlay sends these with every clip).
  async function transcribe(pcm) {
    if (!pcm || !pcm.length) throw new Error('No audio for local hearing.');
    const r = await ready();
    const st = r.createStream();
    st.acceptWaveform({ sampleRate: RATE, samples: pcm instanceof Float32Array ? pcm : Float32Array.from(pcm) });
    const res = r.decodeAsync ? await r.decodeAsync(st) : (r.decode(st), r.getResult(st));
    return String((res && res.text) || '').trim();
  }

  return { install, installed, isReady: () => installed(), transcribe, lastError: () => lastError, modelDir };
}

module.exports = { createLocalHearing, order, URL, NAME };
