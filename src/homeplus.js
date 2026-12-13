// Home security, sensors and scenes (#22, #23, #24), all through his own Home Assistant.
// - Security (#22): "show the front door camera", "who is at the door?" (a still from the camera, described if he
//   asks); doorbell rings become a card and a spoken line. Locks and alarms go through the normal home action,
//   which always asks first.
// - Sensors (#23): a door or window opening at night, gas, smoke, carbon monoxide or a water leak, and the water
//   tank running low: he hears about it right away, once per event.
// - Scenes (#24): "good night", "I'm home", "leaving". His own Home Assistant scenes and scripts by name, or the
//   steps he writes in Settings › Scenes. Each step is an ordinary home action, so locks still ask first.
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const nameOf = s => String((s.attributes && s.attributes.friendly_name) || s.entity_id || '').trim();
const words = t => String(t || '').toLowerCase().replace(/\b(the|my|a|camera|cam|show|me|view)\b/g, ' ').split(/\W+/).filter(w => w.length > 1);

// --- security
function cameras(states) { return (states || []).filter(s => /^camera\./.test(s.entity_id)); }
function pickCamera(states, name = '') {
  const cams = cameras(states);
  if (!cams.length) return null;
  const w = words(name);
  if (/door|gate|bell|entrance|front/.test(String(name).toLowerCase()) && !w.length) w.push('door');
  let best = null, score = -1;
  for (const c of cams) { const n = `${nameOf(c)} ${c.entity_id}`.toLowerCase(); const sc = w.filter(x => n.includes(x.replace(/s$/, ''))).length; if (sc > score) { score = sc; best = c; } }
  return score > 0 || cams.length === 1 || !w.length ? best : null;
}

// --- sensors
const DANGER = { gas: 'Gas detected', smoke: 'Smoke detected', carbon_monoxide: 'Carbon monoxide detected', moisture: 'Water leak' };
const OPENINGS = ['door', 'window', 'garage_door', 'opening'];
function isNight(now, { from = 22, to = 6 } = {}) { const h = new Date(now).getHours(); return from > to ? (h >= from || h < to) : (h >= from && h < to); }
// What changed since the last look -> things he must hear about now. Each alert carries a key so it is said once.
function sensorAlerts(prev, states, { now = Date.now(), tankLow = 20, nightFrom = 22, nightTo = 6 } = {}) {
  const before = new Map((prev || []).map(s => [s.entity_id, s.state]));
  const out = [];
  for (const s of states || []) {
    const id = s.entity_id, dc = (s.attributes && s.attributes.device_class) || '', name = nameOf(s);
    const was = before.get(id), turnedOn = s.state === 'on' && was !== 'on' && was !== undefined;
    if (/^binary_sensor\./.test(id)) {
      if (DANGER[dc] && s.state === 'on' && was !== 'on') out.push({ key: `${id}@${s.last_changed || now}`, level: 'red', title: DANGER[dc], line: `Warning: ${DANGER[dc].toLowerCase()} at ${name}. Please check now.` });
      else if (OPENINGS.includes(dc) && turnedOn && isNight(now, { from: nightFrom, to: nightTo })) out.push({ key: `${id}@${s.last_changed || now}`, level: 'red', title: `${name} opened`, line: `${name} just opened.` });
      else if ((/doorbell|door bell|bell/i.test(name) || /doorbell/.test(id)) && turnedOn) out.push({ key: `${id}@${s.last_changed || now}`, level: 'amber', title: 'Doorbell', line: 'Someone is at the door. Say "who is at the door" to see.', doorbell: true });
    }
    if (/^sensor\./.test(id) && /tank|water level/i.test(name) && s.attributes && /%/.test(String(s.attributes.unit_of_measurement || ''))) {
      const v = Number(s.state), w = Number(was);
      if (Number.isFinite(v) && v <= tankLow && !(Number.isFinite(w) && w <= tankLow)) out.push({ key: `${id}@low`, level: 'amber', title: 'Water tank low', line: `The water tank is at ${Math.round(v)} percent.` });
    }
  }
  return out;
}

// --- scenes
// Settings › Scenes, one per line: "good night: living room lights off, fan on, lock front door".
function parseScenes(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*([^:]{2,40}):\s*(.+)$/);
    if (!m) continue;
    out[m[1].trim().toLowerCase()] = m[2].split(/\s*[,;]\s*|\s+and\s+/i).map(x => x.trim()).filter(Boolean);
  }
  return out;
}
// "lights off" / "turn off the fan" / "lock front door" / "unlock the door" -> a home action.
function stepToAction(step) {
  const s = String(step).trim().replace(/^(?:turn|switch|put)\s+/i, '');
  let m;
  if ((m = s.match(/^(lock|unlock)\s+(?:the\s+)?(.+)$/i))) return { type: 'home', target: `${m[2]} lock`.replace(/lock lock$/i, 'lock'), state: m[1].toLowerCase() };
  if ((m = s.match(/^(on|off)\s+(?:the\s+)?(.+)$/i))) return { type: 'home', target: m[2], state: m[1].toLowerCase() };
  if ((m = s.match(/^(?:the\s+)?(.+?)\s+(on|off)$/i))) return { type: 'home', target: m[1], state: m[2].toLowerCase() };
  return null;
}
const SCENE_SYNONYMS = { 'good night': /good ?night|bed ?time|going to (?:bed|sleep)/i, "i'm home": /i'?m home|i am home|back home|welcome home/i, leaving: /leaving|going out|i'?m off|away mode|left home/i, 'good morning': /good morning|wake up/i };
function sceneName(text) {
  const t = String(text || '').toLowerCase();
  for (const [k, re] of Object.entries(SCENE_SYNONYMS)) if (re.test(t)) return k;
  return t.replace(/^(?:run|start|activate|set)\s+(?:the\s+)?/, '').replace(/\s+(?:scene|mode|routine)$/, '').trim();
}
// His scene -> the steps: his own Home Assistant scene or script first, else his written steps.
function planScene(name, { states = [], scenesText = '' } = {}) {
  const want = sceneName(name);
  const n = x => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const ha = (states || []).find(s => /^(scene|script)\./.test(s.entity_id) && (n(nameOf(s)) === n(want) || n(s.entity_id.split('.')[1].replace(/_/g, ' ')) === n(want)));
  if (ha) return { name: want, ha: ha.entity_id, actions: [] };
  const mine = parseScenes(scenesText);
  const steps = mine[want] || mine[Object.keys(mine).find(k => sceneName(k) === want)] || null;
  if (!steps) return { name: want, ha: '', actions: null };
  return { name: want, ha: '', actions: steps.map(stepToAction).filter(Boolean), unknown: steps.filter(s => !stepToAction(s)) };
}
// One "scene" action -> each of its steps as its own home action (so a lock still asks first), or HA's own scene.
function expand(actions, { states = [], scenesText = '' } = {}) {
  const out = [];
  for (const a of actions || []) {
    if (!a || a.type !== 'scene') { out.push(a); continue; }
    const p = planScene(a.name || '', { states, scenesText });
    if (p.ha) out.push({ ...a, entity: p.ha });
    else if (p.actions && p.actions.length) out.push(...p.actions);
    else out.push({ ...a, missing: true });
  }
  return out;
}

module.exports = { cameras, pickCamera, sensorAlerts, isNight, parseScenes, stepToAction, sceneName, planScene, expand, DANGER };
