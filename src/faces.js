// Knows who is at the PC, offline (docs/ASSISTANT.md, #7). Vijay, his family and people he adds (with their OK)
// are recognised by face; nobody else is. Before Jarvis says anything unprompted he checks who is there:
// Vijay hears his own updates, family are greeted by name and never hear his private messages, strangers hear nothing.
//
// Models (free, open source, run on the PC's processor with onnxruntime-web's WebAssembly build, nothing native):
//   YuNet face detector (OpenCV Zoo, MIT, 0.2 MB) and SFace face recogniser (OpenCV Zoo, Apache-2.0, 37 MB),
//   downloaded once. Face prints (128 numbers each) are kept encrypted like voiceprints and never leave the PC.
const fs = require('fs');
const path = require('path');

const ZOO = 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models';
const MODELS = {
  det: { file: 'face-yunet-2023mar.onnx', url: `${ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx`, min: 2e5 },
  rec: { file: 'face-sface-2021dec.onnx', url: `${ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx`, min: 3e7 }
};
const SIZE = 640;                 // YuNet 2023mar takes 640×640
const MATCH = 0.363;              // SFace's own cosine threshold for "same person"
// Where the five points (eyes, nose, mouth corners) sit in a 112×112 face, the layout SFace was trained on.
const TEMPLATE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];

function cosine(a, b) {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}

// Any picture (RGBA, w×h) → the 640×640 picture YuNet wants (scaled to fit, top-left, the rest black) as BGR planes.
function letterbox(rgba, w, h) {
  const s = Math.min(SIZE / w, SIZE / h), out = new Float32Array(3 * SIZE * SIZE);
  const nw = Math.round(w * s), nh = Math.round(h * s), P = SIZE * SIZE;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx = Math.min(w - 1, Math.floor(x / s)), sy = Math.min(h - 1, Math.floor(y / s)), i = (sy * w + sx) * 4, o = y * SIZE + x;
    out[o] = rgba[i + 2]; out[P + o] = rgba[i + 1]; out[2 * P + o] = rgba[i];
  }
  return { data: out, scale: s };
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
}
// YuNet's raw outputs (per stride 8, 16, 32: cls, obj, bbox, kps) → faces in the original picture's pixels, best first.
function decodeYunet(out, scale = 1, { minScore = 0.8, nms = 0.3, size = SIZE } = {}) {
  const faces = [];
  for (const s of [8, 16, 32]) {
    const cols = Math.floor(size / s), rows = Math.floor(size / s);
    const cls = out[`cls_${s}`], obj = out[`obj_${s}`], bbox = out[`bbox_${s}`], kps = out[`kps_${s}`];
    if (!cls) continue;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (score < minScore) continue;
      const cx = (c + bbox[i * 4]) * s, cy = (r + bbox[i * 4 + 1]) * s, w = Math.exp(bbox[i * 4 + 2]) * s, h = Math.exp(bbox[i * 4 + 3]) * s;
      const points = [0, 1, 2, 3, 4].map(k => [(c + kps[i * 10 + 2 * k]) * s / scale, (r + kps[i * 10 + 2 * k + 1]) * s / scale]);
      faces.push({ x: (cx - w / 2) / scale, y: (cy - h / 2) / scale, w: w / scale, h: h / scale, score, points });
    }
  }
  faces.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const f of faces) if (!keep.some(k => iou(k, f) > nms)) keep.push(f);
  return keep;
}

// The similarity transform (scale, turn, shift) that best maps the five points onto the template (least squares).
function similarity(src, dst = TEMPLATE) {
  const n = src.length;
  let sx = 0, sy = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { sx += src[i][0]; sy += src[i][1]; dx += dst[i][0]; dy += dst[i][1]; }
  sx /= n; sy /= n; dx /= n; dy /= n;
  let a = 0, b = 0, norm = 0;
  for (let i = 0; i < n; i++) {
    const px = src[i][0] - sx, py = src[i][1] - sy, qx = dst[i][0] - dx, qy = dst[i][1] - dy;
    a += px * qx + py * qy; b += px * qy - py * qx; norm += px * px + py * py;
  }
  a /= norm || 1; b /= norm || 1;
  // dst = [a -b; b a] · (src - mean_src) + mean_dst
  return { a, b, tx: dx - (a * sx - b * sy), ty: dy - (b * sx + a * sy) };
}
// The face cut out, straightened and scaled to 112×112, as RGB planes (what SFace takes).
function alignCrop(rgba, w, h, points) {
  const { a, b, tx, ty } = similarity(points);
  const det = a * a + b * b || 1, out = new Float32Array(3 * 112 * 112), P = 112 * 112;
  for (let y = 0; y < 112; y++) for (let x = 0; x < 112; x++) {
    // inverse: src = [a b; -b a]/det · (dst - t)
    const u = x - tx, v = y - ty, fx = (a * u + b * v) / det, fy = (-b * u + a * v) / det;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0, o = y * 112 + x;
    for (let ch = 0; ch < 3; ch++) {
      const px = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h) ? 0 : rgba[(yy * w + xx) * 4 + ch];
      out[ch * P + o] = (1 - ay) * ((1 - ax) * px(x0, y0) + ax * px(x0 + 1, y0)) + ay * ((1 - ax) * px(x0, y0 + 1) + ax * px(x0 + 1, y0 + 1));
    }
  }
  return out;
}

// Who is this face print? people: [{ name, role, embs }]. { known, name, role, score }.
function bestMatch(emb, people, threshold = MATCH) {
  let best = null;
  for (const p of people) {
    const score = Math.max(...p.embs.map(e => cosine(emb, e)));
    if (!best || score > best.score) best = { name: p.name, role: p.role, score };
  }
  if (!best) return { known: false, score: 0 };
  return { ...best, score: Number(best.score.toFixed(3)), known: best.score >= threshold };
}

// Who is at the PC, for the "may I speak" check (attention.js): 'owner' | 'family' | 'unknown' | ''.
function audienceOf(found) {
  if (!found || !found.length) return '';
  if (found.some(f => f.known && f.role === 'owner')) return found.every(f => f.known) ? 'owner' : 'unknown';
  if (found.every(f => f.known)) return 'family';
  return 'unknown';
}

// ort(): onnxruntime-web (WebAssembly build, works in Electron's main process without native parts).
function createFaces({ minFace = 40, dir, enc = s => s, dec = s => s, log = () => {}, fetchImpl = (...a) => fetch(...a), ort = () => { const o = require('onnxruntime-web'); o.env.logLevel = 'error'; return o; } }) {
  const file = path.join(dir, 'faces.json');
  let people = null, sessions = null;
  const P = () => people || (people = load());
  function load() {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')).map(p => ({
        name: p.name, role: p.role, added: p.added,
        embs: p.embs.map(s => { const b = Buffer.from(dec(s), 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })
      })).filter(p => p.embs.length);
    } catch { return []; }
  }
  function save() {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(P().map(p => ({ name: p.name, role: p.role, added: p.added, embs: p.embs.map(e => enc(Buffer.from(e.buffer, e.byteOffset, e.byteLength).toString('base64'))) }))));
  }
  async function model(m) {
    const f = path.join(dir, 'models', m.file);
    if (fs.existsSync(f) && fs.statSync(f).size >= m.min) return f;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    log(`faces: downloading ${m.file} (once)`);
    const res = await fetchImpl(m.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`Could not download the face model (${res.status}). Check the internet and try again.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < m.min) throw new Error('The face model download was incomplete. Try again.');
    fs.writeFileSync(f + '.part', buf); fs.renameSync(f + '.part', f);
    return f;
  }
  async function ready() {
    if (sessions) return sessions;
    const o = ort();
    const [d, r] = await Promise.all([model(MODELS.det), model(MODELS.rec)]);
    sessions = { o, det: await o.InferenceSession.create(fs.readFileSync(d), { logSeverityLevel: 3 }), rec: await o.InferenceSession.create(fs.readFileSync(r), { logSeverityLevel: 3 }) };
    return sessions;
  }
  // Faces in one picture (RGBA), each with its face print.
  async function look(rgba, w, h) {
    const s = await ready();
    const lb = letterbox(rgba, w, h);
    const raw = await s.det.run({ [s.det.inputNames[0]]: new s.o.Tensor('float32', lb.data, [1, 3, SIZE, SIZE]) });
    const out = {}; for (const [k, v] of Object.entries(raw)) out[k] = v.data;
    const faces = decodeYunet(out, lb.scale).filter(f => f.w >= minFace);   // smaller is too far away to be someone at the PC
    for (const f of faces) {
      const r = await s.rec.run({ [s.rec.inputNames[0]]: new s.o.Tensor('float32', alignCrop(rgba, w, h, f.points), [1, 3, 112, 112]) });
      f.emb = Float32Array.from(r[s.rec.outputNames[0]].data);
    }
    return faces;
  }
  return {
    count: () => P().length,
    list: () => P().map(p => ({ name: p.name, role: p.role, added: p.added, samples: p.embs.length })),
    // A few camera frames of one person (only one face in each). Only with their OK; the UI says so.
    async enroll(name, frames, role) {
      name = String(name || '').trim().slice(0, 40);
      if (!name) throw new Error('Give the face a name.');
      const embs = [];
      for (const fr of frames || []) {
        const faces = await look(fr.rgba, fr.w, fr.h);
        if (faces.length === 1) embs.push(faces[0].emb);
      }
      if (embs.length < 2) throw new Error('I could not see one face clearly. Sit facing the camera, in good light, alone in the picture, and try again.');
      const consistent = Math.min(...embs.slice(1).map(e => cosine(e, embs[0])));
      if (consistent < MATCH) throw new Error('The pictures look like different people. Try again with only that person in view.');
      const r = role || (P().some(p => p.role === 'owner') ? 'family' : 'owner');
      people = P().filter(p => p.name.toLowerCase() !== name.toLowerCase());
      if (r === 'owner') people = P().map(p => p.role === 'owner' ? { ...p, role: 'family' } : p);
      people.push({ name, role: r, added: new Date().toISOString(), embs });
      save();
      log(`faces: added ${name} (${r}, ${embs.length} pictures, consistency ${consistent.toFixed(2)})`);
      return this.list();
    },
    remove(name) { people = P().filter(p => p.name !== name); save(); return this.list(); },
    // Who is in this picture: each face matched; and who that means is listening ('owner' | 'family' | 'unknown' | '').
    async whoIsThere(rgba, w, h) {
      const faces = await look(rgba, w, h);
      const found = faces.map(f => bestMatch(f.emb, P()));
      return { faces: found, audience: audienceOf(found) };
    },
    look, ready
  };
}

module.exports = { createFaces, decodeYunet, similarity, alignCrop, letterbox, bestMatch, audienceOf, cosine, MODELS, TEMPLATE, MATCH };
