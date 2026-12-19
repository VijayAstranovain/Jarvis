// Real check (video chat, 19 Dec): the real vision model on a real photo. Jarvis sees the player and the ball,
// says it the way a person would, and a blank picture is nothing. Prints how long one look takes on this machine.
const fs = require('fs'), os = require('os'), path = require('path');
const jpeg = require('jpeg-js');
const { createScene, describe } = require('../src/scene');
const PHOTO = 'https://raw.githubusercontent.com/opencv/opencv/4.x/samples/data/messi5.jpg';   // OpenCV's own sample picture
(async () => {
  const res = await fetch(PHOTO);
  if (!res.ok) { console.log(`SKIP scene-live: could not download the sample photo (${res.status})`); return; }
  const img = jpeg.decode(Buffer.from(await res.arrayBuffer()), { useTArray: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-scene-'));
  const sc = createScene({ dir, log: m => console.log('  ' + m) });
  let t = Date.now(); await sc.ready(); console.log(`model ready in ${Date.now() - t} ms`);
  await sc.see(img.data, img.width, img.height);
  t = Date.now();
  const found = await sc.see(img.data, img.width, img.height, { minScore: 0.5 });
  const ms = Date.now() - t;
  console.log(`one look: ${ms} ms · sees ${describe(found)} · ${JSON.stringify(found.map(x => [x.label, x.score]))}`);
  const blank = await sc.see(new Uint8Array(640 * 480 * 4).fill(40), 640, 480, { minScore: 0.5 });
  const problems = [];
  if (!found.some(x => x.label === 'person')) problems.push('the player was not seen');
  if (!found.some(x => x.label === 'sports ball')) problems.push('the ball was not seen');
  if (blank.length) problems.push(`a blank picture should be nothing, saw ${describe(blank)}`);
  if (problems.length) { console.log('FAIL scene-live: ' + problems.join('; ')); process.exit(1); }
  console.log('PASS scene-live');
})().catch(e => { console.log('FAIL scene-live: ' + e.message); process.exit(1); });
