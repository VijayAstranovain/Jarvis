// Knows who is speaking: only approved voices (sir, family, guests he adds) can command Jarvis.
// Offline speaker recognition with sherpa-onnx (Apache-2.0) and the CAM++ voice model (~29 MB, downloaded once).
// Voiceprints never leave the PC and are stored encrypted with Windows' own data protection.
const fs = require('fs');
const path = require('path');

const MODEL_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx';
const RATE = 16000;

function cosine(a, b) {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}
function mean(list) {
  const out = new Float32Array(list[0].length);
  for (const e of list) for (let i = 0; i < out.length; i++) out[i] += e[i] / list.length;
  return out;
}
// Short clips ("yes", "stop") give a weaker voiceprint, so the bar is a little lower for them.
function threshold(seconds, strict = 0.45) { return seconds >= 1.5 ? strict : strict - 0.07; }
function bestMatch(emb, voices, seconds, strict) {
  let best = null;
  for (const v of voices) {
    const score = Math.max(...v.embs.map(e => cosine(emb, e)));
    if (!best || score > best.score) best = { name: v.name, role: v.role, score };
  }
  if (!best) return { known: false, score: 0 };
  return { ...best, score: Number(best.score.toFixed(3)), known: best.score >= threshold(seconds, strict) };
}

function createVoiceprints({ dir, enc = s => s, dec = s => s, log = () => {}, fetchImpl = (...a) => fetch(...a), sherpa = () => require('sherpa-onnx-node') }) {
  const file = path.join(dir, 'voices.json');
  const modelFile = path.join(dir, 'models', 'speaker-campplus-16k.onnx');
  let extractor = null, voices = null;   // read on first use (Windows decryption is ready only after start-up)
  const V = () => voices || (voices = load());

  function load() {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')).map(v => ({
        name: v.name, role: v.role, added: v.added, ...(v.base ? { base: v.base } : {}),
        embs: v.embs.map(s => { const b = Buffer.from(dec(s), 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })
      })).filter(v => v.embs.length && v.embs[0].length);
    } catch { return []; }
  }
  function save() {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(V().map(v => ({ name: v.name, role: v.role, added: v.added, ...(v.base ? { base: v.base } : {}), embs: v.embs.map(e => enc(Buffer.from(e.buffer, e.byteOffset, e.byteLength).toString('base64'))) }))));
  }

  async function ensureModel() {
    if (fs.existsSync(modelFile) && fs.statSync(modelFile).size > 1e6) return modelFile;
    fs.mkdirSync(path.dirname(modelFile), { recursive: true });
    log('voiceprint: downloading the voice model (29 MB, once)');
    const res = await fetchImpl(MODEL_URL, { redirect: 'follow' });
    if (!res.ok) throw new Error(`Could not download the voice model (${res.status}). Check the internet and try again.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1e6) throw new Error('The voice model download was incomplete. Try again.');
    fs.writeFileSync(modelFile + '.part', buf); fs.renameSync(modelFile + '.part', modelFile);
    return modelFile;
  }
  async function ready() {
    if (extractor) return extractor;
    const model = await ensureModel();
    const s = sherpa();
    extractor = new s.SpeakerEmbeddingExtractor({ model, numThreads: 2, debug: false });
    return extractor;
  }
  async function embed(samples) {
    const ex = await ready();
    const st = ex.createStream();
    st.acceptWaveform({ sampleRate: RATE, samples: samples instanceof Float32Array ? samples : Float32Array.from(samples) });
    st.inputFinished();
    return Float32Array.from(ex.compute(st, false));
  }

  return {
    count: () => V().length,
    list: () => V().map(v => ({ name: v.name, role: v.role, added: v.added, samples: v.embs.length })),
    owner: () => (V().find(v => v.role === 'owner') || {}).name || '',
    // Several clips of the same person; each kept, so a match against any of them counts.
    async enroll(name, clips, role) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) throw new Error('Give the voice a name.');
      const good = (clips || []).map(c => Float32Array.from(c)).filter(c => c.length >= RATE * 1.5);
      if (good.length < 2) throw new Error('Too little speech. Read each sentence out loud, close to the microphone.');
      const embs = [];
      for (const c of good) embs.push(await embed(c));
      embs.push(mean(embs));
      const consistent = Math.min(...embs.slice(0, -1).map(e => cosine(e, embs[embs.length - 1])));
      if (consistent < 0.5) throw new Error('The recordings sound like different people or a lot of noise. Try again somewhere quieter.');
      const r = role || (V().some(v => v.role === 'owner') ? 'approved' : 'owner');
      voices = V().filter(v => v.name.toLowerCase() !== name.toLowerCase());
      if (r === 'owner') voices = V().map(v => v.role === 'owner' ? { ...v, role: 'approved' } : v);
      voices.push({ name, role: r, added: new Date().toISOString(), embs });
      save();
      log(`voiceprint: added ${name} (${r}, ${good.length} clips, consistency ${consistent.toFixed(2)})`);
      return this.list();
    },
    // He gets to know the voice better by himself: a long clip he is sure about is kept beside the first recordings
    // (at most 6, the oldest goes first), so the same voice from across the room or on another day is known too.
    // Only from a clear match: a doubtful one never teaches him anything.
    async learn(name, samples, score) {
      const v = V().find(x => x.name === name), secs = (samples ? samples.length : 0) / RATE;
      if (!v || score < 0.6 || score > 0.85 || secs < 2.5 || secs > 20 || Date.now() - (v.learned || 0) < 10 * 60000) return false;
      const e = await embed(samples); v.base = v.base || v.embs.length;
      if (cosine(e, v.embs[v.base - 1]) < 0.55) return false;   // checked again against the first recordings, so it never drifts to someone else
      v.embs = [...v.embs.slice(0, v.base), ...v.embs.slice(v.base).slice(-5), e]; v.learned = Date.now(); save(); log(`voiceprint: knows ${name} a little better (${v.embs.length - v.base} extra)`); return true;
    },
    remove(name) { voices = V().filter(v => v.name !== name); save(); return this.list(); },
    // Who said this? { known, name, role, score }. With nobody enrolled, everyone is allowed.
    async identify(samples, strict) {
      if (!V().length) return { known: true, open: true };
      const secs = (samples ? samples.length : 0) / RATE;
      if (secs < 0.4) return { known: false, score: 0, tooShort: true };
      return bestMatch(await embed(samples), V(), secs, strict);
    },
    ready
  };
}

module.exports = { createVoiceprints, cosine, bestMatch, threshold, MODEL_URL };
