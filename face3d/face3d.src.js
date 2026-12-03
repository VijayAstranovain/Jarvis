// Jarvis's 3D face for the desktop overlay: the "Clay" look from the face picker.
// Bundled with esbuild into renderer/face3d.js (three.js + model inside), so it works offline.
// Build: npm run build:face
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import faceBytes from './face.glb';

// ARKit face shapes (0..1) for each mood
const SHAPES = {
  ready:     { mouthSmile_L: .28, mouthSmile_R: .28, eyeWide_L: .2, eyeWide_R: .2 },
  listening: { eyeWide_L: .4, eyeWide_R: .4, browInnerUp: .35, browOuterUp_L: .3, browOuterUp_R: .3, mouthSmile_L: .15, mouthSmile_R: .15 },
  thinking:  { browDown_L: .35, browInnerUp: .2, mouthPress_L: .35, mouthPress_R: .35, mouthLeft: .25, eyeSquint_L: .2, eyeSquint_R: .2 },
  working:   { browDown_L: .2, browDown_R: .2, mouthPress_L: .3, mouthPress_R: .3, eyeSquint_L: .15, eyeSquint_R: .15 },
  speaking:  { mouthSmile_L: .15, mouthSmile_R: .15, browInnerUp: .1, eyeWide_L: .2, eyeWide_R: .2 },
  happy:     { mouthSmile_L: .9, mouthSmile_R: .9, cheekSquint_L: .6, cheekSquint_R: .6, eyeSquint_L: .45, eyeSquint_R: .45, jawOpen: .12, mouthDimple_L: .3, mouthDimple_R: .3 },
  needs:     { browInnerUp: .85, mouthFrown_L: .35, mouthFrown_R: .35, mouthPress_L: .25, mouthPress_R: .25, eyeWide_L: .15, eyeWide_R: .15 },
  sleeping:  { eyeBlink_L: 1, eyeBlink_R: 1, jawOpen: .06, mouthSmile_L: .1, mouthSmile_R: .1 },
  surprised: { eyeWide_L: 1, eyeWide_R: 1, browInnerUp: 1, browOuterUp_L: 1, browOuterUp_R: 1, jawOpen: .4, mouthFunnel: .45 }
};
const GAZE_OVERRIDE = { thinking: [.6, -.7], working: [-.2, .55], sleeping: [0, .9] };

function irisMaterial(eye) {
  // Paint iris and pupil on the eyeball, pointing where the eye looks.
  const g = eye.geometry; g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  eye.updateWorldMatrix(true, false);
  const inv = new THREE.Matrix4().copy(eye.matrixWorld).invert();
  const dir = v => v.clone().transformDirection(inv);
  const u = {
    uC: { value: c }, uFwd: { value: dir(new THREE.Vector3(0, 0, 1)) }, uRight: { value: dir(new THREE.Vector3(1, 0, 0)) }, uUp: { value: dir(new THREE.Vector3(0, 1, 0)) },
    uGaze: { value: new THREE.Vector2() }, uIris: { value: new THREE.Color(0x8d8c8a) }
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xf4f3f1, roughness: .2 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal; uniform vec3 uC, uFwd, uRight, uUp, uIris; uniform vec2 uGaze;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 f = normalize(normalize(uFwd) + normalize(uRight) * uGaze.x * .45 - normalize(uUp) * uGaze.y * .35);
        float a = dot(normalize(vLocal - uC), f);
        float iris = smoothstep(.855, .87, a), ring = smoothstep(.855, .87, a) - smoothstep(.885, .9, a);
        float pupil = smoothstep(.965, .975, a);
        vec3 col = mix(diffuseColor.rgb, uIris, iris);
        col = mix(col, uIris * .45, ring * .8);
        col = mix(col, vec3(.04), pupil);
        diffuseColor.rgb = col;`);
  };
  m.customProgramCacheKey = () => 'jarvis-eye';
  return { material: m, gaze: u.uGaze.value };
}

export function create(canvas, { onReady, onError } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false }); }
  catch (e) { onError && onError(e); return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .55;
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 100);
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2); key.position.set(-2, 2.5, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0x59c8ff, 3.2); rim.position.set(2.5, 1.5, -2.5); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x9fb6ff, .5); fill.position.set(2, -1, 2); scene.add(fill);
  const pivot = new THREE.Group(); scene.add(pivot);

  let head = null, dict = null, infl = null, eyes = [];
  let mood = 'ready', pokeUntil = 0, gazeTarget = null, talkLevel = 0, talkAt = 0, rimColor = new THREE.Color(0x59c8ff), running = true;
  const current = {}, gaze = { x: 0, y: 0 };
  let glance = { x: 0, y: 0 }, glanceAt = 0, blinkAt = performance.now() + 1500, blink = 0, frameNo = 0;

  function size() {
    const w = canvas.clientWidth || 132, h = canvas.clientHeight || 132;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(canvas); size();

  const buf = faceBytes.buffer.slice(faceBytes.byteOffset, faceBytes.byteOffset + faceBytes.byteLength);
  new GLTFLoader().parse(buf, '', gltf => {
    const root = gltf.scene.children[0];
    head = root.getObjectByName('mesh_2');
    dict = head.morphTargetDictionary; infl = head.morphTargetInfluences;
    head.material = new THREE.MeshStandardMaterial({ color: 0xdedad5, roughness: .62 });
    root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    pivot.add(root); root.updateMatrixWorld(true);
    const box = new THREE.Box3().expandByObject(head, true), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    root.position.sub(c); root.updateMatrixWorld(true);
    const dist = s.y * 3.25;   // a little closer than the picker page: it lives in a small badge
    camera.position.set(0, s.y * .03, dist); camera.lookAt(0, 0, 0);
    camera.near = dist / 50; camera.far = dist * 10; camera.updateProjectionMatrix();
    root.traverse(o => {
      if (o.isMesh && o !== head && o.parent && /eye/i.test(o.parent.name)) { const ir = irisMaterial(o); o.material = ir.material; eyes.push(ir); }
      else if (o.isMesh && o !== head) o.material = new THREE.MeshStandardMaterial({ color: 0xeeeae4, roughness: .45 });
    });
    onReady && onReady();
  }, err => onError && onError(err));

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!head) return;
    frameNo++;
    if (mood === 'sleeping' && frameNo % 3) return;   // breathe slowly and save power while asleep
    const t = now / 1000, m = now < pokeUntil ? 'surprised' : mood;
    let tx, ty;
    if (GAZE_OVERRIDE[m]) [tx, ty] = GAZE_OVERRIDE[m];
    else if (gazeTarget) ({ x: tx, y: ty } = gazeTarget);
    else {
      if (now > glanceAt) { glance = Math.random() < .5 ? { x: 0, y: 0 } : { x: (Math.random() - .5) * 1.2, y: (Math.random() - .5) * .6 }; glanceAt = now + 1500 + Math.random() * 3000; }
      tx = glance.x; ty = glance.y;
    }
    gaze.x += (tx - gaze.x) * .08; gaze.y += (ty - gaze.y) * .08;
    pivot.rotation.y = gaze.x * .45;
    pivot.rotation.x = gaze.y * .25 + (m === 'sleeping' ? .12 : 0) + Math.sin(t * 1.6) * .012;
    pivot.rotation.z = m === 'thinking' ? -.06 : m === 'sleeping' ? .08 : -gaze.x * .04;
    for (const e of eyes) e.gaze.set(gaze.x, gaze.y);

    if (now > blinkAt) { blink = 1; blinkAt = now + 2200 + Math.random() * 3500; }
    blink = Math.max(0, blink - .12);
    const lid = Math.sin(blink * Math.PI);
    const target = { ...SHAPES[m] };
    if (gaze.y > 0) { target.eyeLookDown_L = gaze.y * .5; target.eyeLookDown_R = gaze.y * .5; } else { target.eyeLookUp_L = -gaze.y * .6; target.eyeLookUp_R = -gaze.y * .6; }
    if (m !== 'sleeping') { target.eyeBlink_L = Math.max(target.eyeBlink_L || 0, lid); target.eyeBlink_R = Math.max(target.eyeBlink_R || 0, lid); }
    if (m === 'speaking' && now - talkAt < 250) {
      // real lip-sync: the jaw follows the loudness of the voice that's playing
      const o = Math.min(1, talkLevel * 7);
      target.jawOpen = .03 + o * .5; target.mouthLowerDown_L = target.mouthLowerDown_R = o * .35;
      target.mouthFunnel = Math.max(0, Math.sin(t * 2.3)) * .2 * o;
    } else if (m === 'speaking') {
      const o = Math.abs(Math.sin(t * 10.5) * Math.sin(t * 3.7));
      target.jawOpen = .05 + o * .42; target.mouthFunnel = Math.max(0, Math.sin(t * 2.3)) * .3; target.mouthLowerDown_L = target.mouthLowerDown_R = o * .3;
    }
    for (const name in dict) {
      const want = target[name] || 0, speed = name.startsWith('eyeBlink') || name === 'jawOpen' ? .45 : .12;
      current[name] = (current[name] || 0) + (want - (current[name] || 0)) * speed;
      infl[dict[name]] = current[name];
    }
    rim.color.lerp(rimColor, .08);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return {
    setMood(m) { if (SHAPES[m]) mood = m; },
    poke() { pokeUntil = performance.now() + 800; },
    talk(level) { talkLevel = talkLevel * .4 + level * .6; talkAt = performance.now(); },
    lookAt(x, y) { gazeTarget = x == null ? null : { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }; },
    setRim(hex) { rimColor = new THREE.Color(hex); },
    dispose() { running = false; ro.disconnect(); renderer.dispose(); }
  };
}
