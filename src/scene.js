// What the camera sees, offline (video chat, 19 Dec): people and everyday things in view, so Jarvis can talk like a
// colleague sitting beside you. "Someone just came in behind you", "That's a cup", and answers that know what's there.
//
// Model (free, open source, runs on the PC's processor with onnxruntime-web's WebAssembly build, nothing native):
//   YOLOX-S from OpenCV Zoo (Apache-2.0), 36 MB, downloaded once. It knows the 80 everyday COCO things. The 8-bit copy
//   is smaller but about 4 times slower on WebAssembly (measured), so the full one is used.
// Frames are never saved and never leave the PC. Only a photo you ask him to look at goes to the brain, as before.
const fs = require('fs');
const path = require('path');

const ZOO = 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models';
const MODELS = {
  int8: { file: 'scene-yolox-s-2022nov-int8.onnx', url: `${ZOO}/object_detection_yolox/object_detection_yolox_2022nov_int8.onnx`, min: 8e6 },
  fp32: { file: 'scene-yolox-s-2022nov.onnx', url: `${ZOO}/object_detection_yolox/object_detection_yolox_2022nov.onnx`, min: 3.4e7 }
};
const SIZE = 640;
const LABELS = ['person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light',
  'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear',
  'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball',
  'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup', 'fork',
  'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake',
  'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard',
  'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear',
  'hair drier', 'toothbrush'];
// How Jarvis says them.
const SAY = { 'cell phone': 'phone', tv: 'screen', 'dining table': 'table', 'potted plant': 'plant', 'sports ball': 'ball', 'hair drier': 'hair dryer', 'wine glass': 'glass' };
const say = l => SAY[l] || l;
// Things that are just the room: never "shown" to him, and left out of what he mentions unprompted.
const FURNITURE = new Set(['chair', 'couch', 'bed', 'dining table', 'tv', 'laptop', 'keyboard', 'mouse', 'refrigerator', 'oven', 'microwave', 'sink', 'toilet', 'potted plant', 'clock', 'bench']);

// Any picture (RGBA, w×h) → 640×640 RGB planes, 0–255, scaled to fit at the top-left, the rest grey 114 (YOLOX's way).
function letterbox(rgba, w, h) {
  const s = Math.min(SIZE / w, SIZE / h), P = SIZE * SIZE, out = new Float32Array(3 * P).fill(114);
  const nw = Math.floor(w * s), nh = Math.floor(h * s);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(h - 1, Math.floor((y + 0.5) / s));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) / s)), i = (sy * w + sx) * 4, o = y * SIZE + x;
      out[o] = rgba[i]; out[P + o] = rgba[i + 1]; out[2 * P + o] = rgba[i + 2];
    }
  }
  return { data: out, scale: s };
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
}
// YOLOX's raw output ([8400 × 85]: cx, cy, w, h on the grid, objectness, 80 class scores) → things in the picture's
// pixels, best first, with overlapping boxes of the same thing merged.
function decode(raw, scale = 1, { minScore = 0.45, nms = 0.5, size = SIZE } = {}) {
  const found = [];
  let i = 0;
  for (const s of [8, 16, 32]) {
    const n = size / s;
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++, i++) {
      const o = i * 85, obj = raw[o + 4];
      if (obj < minScore) continue;
      let best = 0, cls = -1;
      for (let c = 0; c < 80; c++) { const v = raw[o + 5 + c]; if (v > best) { best = v; cls = c; } }
      const score = obj * best;
      if (score < minScore) continue;
      const cx = (raw[o] + gx) * s, cy = (raw[o + 1] + gy) * s, w = Math.exp(raw[o + 2]) * s, h = Math.exp(raw[o + 3]) * s;
      found.push({ label: LABELS[cls], score: Number(score.toFixed(3)), x: (cx - w / 2) / scale, y: (cy - h / 2) / scale, w: w / scale, h: h / scale });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const f of found) if (!keep.some(k => k.label === f.label && iou(k, f) > nms)) keep.push(f);
  return keep;
}

// "you, Janu, a cup and two books": what's in view, for the brain and for "what do you see".
function describe(things, { names = [] } = {}) {
  const people = things.filter(t => t.label === 'person').length;
  const counts = {};
  for (const t of things) if (t.label !== 'person') counts[say(t.label)] = (counts[say(t.label)] || 0) + 1;
  const n = c => ['', 'a', 'two', 'three', 'four', 'five'][c] || String(c);
  const plural = (w, c) => c === 1 ? `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}` : `${n(c)} ${/(s|sh|ch|x)$/.test(w) ? w + 'es' : w + 's'}`;
  const parts = [];
  const known = names.slice(0, people);
  if (known.length) parts.push(...known);
  const others = people - known.length;
  if (others > 0) parts.push(others === 1 ? (known.length ? 'one other person' : 'one person') : `${n(others)} ${known.length ? 'other ' : ''}people`);
  for (const [w, c] of Object.entries(counts)) parts.push(plural(w, c));
  if (!parts.length) return 'nobody and nothing I recognise';
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

// Watches the stream of checks and decides what is worth saying, like a colleague would: only the important things.
//   - someone else comes into view (a second person, seen in 2 checks running);
//   - you hold something up to the camera (a new thing, big and near the middle, seen in 2 checks running).
// Everything else (the cup that's been there all along, you leaving and coming back, a flicker) stays quiet.
// Each kind is said at most once a minute, the same thing at most once in five, anything at most every 20 seconds.
function createSceneWatch({ now = () => Date.now(), quietMs = 20000, sameMs = 300000, kindMs = 60000 } = {}) {
  let last = null, base = null, lastSaid = -Infinity, up = 0, down = 0;
  const kindAt = {}, thingAt = {};
  let pendingShown = '';
  const since = {}, missed = {};   // label → when it came into view (and how many checks it's been missing)
  function shownThing(things, fw, fh) {
    let best = null;
    for (const t of things) {
      if (t.label === 'person' || FURNITURE.has(t.label)) continue;
      const area = (t.w * t.h) / (fw * fh), cx = (t.x + t.w / 2) / fw, cy = (t.y + t.h / 2) / fh;
      if (area < 0.06 || Math.abs(cx - 0.5) > 0.3 || Math.abs(cy - 0.5) > 0.35) continue;
      if (!best || area > best.area) best = { label: t.label, area };
    }
    return best ? best.label : '';
  }
  return {
    // One check: the things seen in a frame fw×fh. Returns { kind, text } when something is worth saying, else null.
    update(things, fw, fh) {
      const t = now(), people = things.filter(x => x.label === 'person').length;
      let event = null;
      // Someone else came into view: more people than the settled count, in 2 checks running. The first check only
      // settles the count, so people already there when the chat starts are not "new". Fewer people settle after 3.
      if (base === null) base = people;
      else if (people > base) { down = 0; if (++up >= 2) { if (people > 1) { const more = people - Math.max(1, base); event = { kind: 'someone', text: more === 1 ? 'Someone just came into view behind you.' : `${more} more people just came into view.` }; } base = people; up = 0; } }
      else if (people < base) { up = 0; if (++down >= 3) { base = people; down = 0; } }
      else { up = 0; down = 0; }
      // Something held up to the camera: big, near the middle, and new (things that sat there all along stay quiet).
      const labels = new Set(things.map(x => x.label));
      for (const l of labels) { if (!(l in since)) since[l] = t; missed[l] = 0; }
      for (const l of Object.keys(since)) if (!labels.has(l) && ++missed[l] >= 3) { delete since[l]; delete missed[l]; }
      let shown = shownThing(things, fw, fh);
      if (shown && t - since[shown] > 15000) shown = '';
      if (!event && shown) {
        if (shown === pendingShown) {
          if (!(thingAt[shown] && t - thingAt[shown] < sameMs)) { event = { kind: 'shown', text: `That's ${/^[aeiou]/.test(say(shown)) ? 'an' : 'a'} ${say(shown)}.`, thing: shown }; }
          pendingShown = '';
        } else pendingShown = shown;
      } else if (!shown) pendingShown = '';
      last = { things, fw, fh, at: t };
      if (!event) return null;
      if (t - lastSaid < quietMs || (kindAt[event.kind] && t - kindAt[event.kind] < kindMs)) return null;
      lastSaid = t; kindAt[event.kind] = t; if (event.thing) thingAt[event.thing] = t;
      return event;
    },
    last: () => last,
    reset() { last = null; base = null; up = 0; down = 0; pendingShown = ''; for (const k of Object.keys(since)) { delete since[k]; delete missed[k]; } }
  };
}

// ort(): onnxruntime-web (WebAssembly build, works in Electron's main process without native parts).
function createScene({ dir, log = () => {}, fetchImpl = (...a) => fetch(...a), ort = () => { const o = require('onnxruntime-web'); o.env.logLevel = 'error'; return o; }, which = 'fp32' }) {
  let session = null, o = null;
  async function model(m) {
    const f = path.join(dir, 'models', m.file);
    if (fs.existsSync(f) && fs.statSync(f).size >= m.min) return f;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    log(`scene: downloading ${m.file} (once)`);
    const res = await fetchImpl(m.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`Could not download the vision model (${res.status}). Check the internet and try again.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < m.min) throw new Error('The vision model download was incomplete. Try again.');
    fs.writeFileSync(f + '.part', buf); fs.renameSync(f + '.part', f);
    return f;
  }
  async function ready() {
    if (session) return session;
    o = ort();
    session = await o.InferenceSession.create(fs.readFileSync(await model(MODELS[which])), { logSeverityLevel: 3 });
    return session;
  }
  // Things in one picture (RGBA), best first.
  async function see(rgba, w, h, opts) {
    const s = await ready();
    const lb = letterbox(rgba, w, h);
    const out = await s.run({ [s.inputNames[0]]: new o.Tensor('float32', lb.data, [1, 3, SIZE, SIZE]) });
    return decode(out[s.outputNames[0]].data, lb.scale, opts);
  }
  return { ready, see };
}

module.exports = { createScene, createSceneWatch, decode, describe, letterbox, LABELS, MODELS, FURNITURE };
