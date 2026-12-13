// Smart home through Home Assistant's REST API (your own HA box on the Wi-Fi).
// Lights, fans, plugs, TV and AC are just done; locks, doors, garage and alarms always ask first.
const SENSITIVE = /\b(lock|unlock|door|garage|gate|alarm|security|camera)\b/i;

function haFetch(cfg, path, body) {
  const base = String(cfg.homeAssistantUrl || '').replace(/\/+$/, '');
  return fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + cfg.homeAssistantToken, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
  }).then(async r => { if (!r.ok) throw new Error(`Home Assistant said ${r.status}`); return r.json(); });
}

const ready = cfg => Boolean(cfg && cfg.homeAssistantUrl && cfg.homeAssistantToken);

// "living room lights" → the light.* entities whose names share the most words with it.
function pick(states, target, domainHint) {
  const words = String(target || '').toLowerCase().replace(/\b(the|my|all|please)\b/g, ' ').split(/\W+/).filter(w => w.length > 1);
  const strip = w => w.replace(/s$/, '');
  const scored = states.map(s => {
    const name = String((s.attributes && s.attributes.friendly_name) || s.entity_id).toLowerCase();
    const dom = s.entity_id.split('.')[0];
    let score = words.filter(w => name.includes(strip(w)) || s.entity_id.includes(strip(w))).length;
    if (domainHint && dom === domainHint) score += 0.5;
    return { s, score, dom };
  }).filter(x => x.score >= 1 && ['light', 'switch', 'fan', 'media_player', 'climate', 'lock', 'cover', 'scene'].includes(x.dom));
  const top = Math.max(0, ...scored.map(x => x.score));
  return scored.filter(x => x.score === top).map(x => x.s);
}

function domainOf(target) {
  const t = String(target).toLowerCase();
  if (/light|lamp|bulb/.test(t)) return 'light';
  if (/fan/.test(t)) return 'fan';
  if (/tv|television|speaker/.test(t)) return 'media_player';
  if (/\bac\b|air ?con|heater|thermostat/.test(t)) return 'climate';
  if (/lock/.test(t)) return 'lock';
  if (/garage|curtain|blind|shutter/.test(t)) return 'cover';
  return '';
}

async function control(cfg, { target, state }) {
  const states = await haFetch(cfg, '/api/states');
  const hint = domainOf(target);
  const found = pick(states, target, hint);
  if (!found.length) return `I couldn't find "${target}" in Home Assistant.`;
  const on = /^(on|open|unlock|start|play)$/i.test(state);
  for (const s of found) {
    const dom = s.entity_id.split('.')[0];
    const service = dom === 'lock' ? (on ? 'unlock' : 'lock') : dom === 'cover' ? (on ? 'open_cover' : 'close_cover') : dom === 'scene' ? 'turn_on' : (on ? 'turn_on' : 'turn_off');
    await haFetch(cfg, `/api/services/${dom}/${service}`, { entity_id: s.entity_id });
  }
  const names = found.map(s => (s.attributes && s.attributes.friendly_name) || s.entity_id);
  return `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} ${on ? 'on' : 'off'}.`;
}

module.exports = { ready, control, pick, domainOf, SENSITIVE, haFetch };
