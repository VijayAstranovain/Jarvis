// Real check (#7): the real face models, a real photo. The face is found, the same face in a moved and resized copy
// is recognised, an empty picture is nobody, and face prints are stored encrypted only on this PC.
const fs = require('fs'), os = require('os'), path = require('path');
const jpeg = require('jpeg-js');
const { createFaces, MATCH } = require('../src/faces');
const PHOTO = 'https://raw.githubusercontent.com/opencv/opencv/4.x/samples/data/messi5.jpg';   // OpenCV's own sample picture

// The same picture moved and resized (a different camera frame of the same person).
function shifted(img, k = 0.8) {
  const w = Math.round(img.width * k), h = Math.round(img.height * k), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(img.width - 1, Math.round(x / k * 0.9 + 20)), sy = Math.min(img.height - 1, Math.round(y / k * 0.9 + 10));
    for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = img.data[(sy * img.width + sx) * 4 + c];
  }
  return { rgba: out, w, h };
}
(async () => {
  const res = await fetch(PHOTO);
  if (!res.ok) { console.log(`SKIP faces-live: could not download the sample photo (${res.status})`); return; }
  const img = jpeg.decode(Buffer.from(await res.arrayBuffer()), { useTArray: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-faces-'));
  const f = createFaces({ dir, minFace: 0, enc: s => 'ENC:' + s, dec: s => s.replace(/^ENC:/, ''), log: m => console.log('  ' + m) });
  let t = Date.now(); await f.ready(); console.log(`models ready in ${Date.now() - t} ms`);
  t = Date.now();
  const found = await f.look(img.data, img.width, img.height);
  console.log(`faces in the photo: ${found.length} (${Date.now() - t} ms) ${JSON.stringify(found.map(x => [Math.round(x.x), Math.round(x.y), Math.round(x.w), Math.round(x.h), x.score.toFixed(2)]))}`);
  const s1 = shifted(img), s2 = shifted(img, 0.9);
  await f.enroll('Player', [{ rgba: img.data, w: img.width, h: img.height }, s1], 'owner');
  const same = await f.whoIsThere(s2.rgba, s2.w, s2.h);
  const blank = new Uint8Array(640 * 480 * 4).fill(40);
  const nobody = await f.whoIsThere(blank, 640, 480);
  console.log(`same face, another frame: ${JSON.stringify(same)}`);
  console.log(`empty picture: ${JSON.stringify(nobody)}`);
  const stored = fs.readFileSync(path.join(dir, 'faces.json'), 'utf8');
  const problems = [];
  if (found.length !== 1) problems.push(`expected one face, found ${found.length}`);
  if (!(same.faces[0] && same.faces[0].known && same.faces[0].name === 'Player' && same.faces[0].score > MATCH && same.audience === 'owner')) problems.push('the same face was not recognised');
  if (nobody.faces.length || nobody.audience !== '') problems.push('an empty picture should be nobody');
  if (!/"ENC:/.test(stored)) problems.push('face prints were not stored encrypted');
  if (problems.length) { console.log('FAIL faces-live: ' + problems.join('; ')); process.exit(1); }
  console.log('PASS faces-live: found, recognised in another frame, nobody in an empty picture, stored encrypted');
})().catch(e => { console.log('FAIL faces-live: ' + e.message); process.exit(1); });
