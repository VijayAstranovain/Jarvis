// "Hey Jarvis" (#8): is he being called in what Whisper heard, and the limits that keep it free.
// With a Groq key, short bits of speech near the PC are checked for his name, so
// "Hey Jarvis, open camera, let's have a video call" works in one go. Without one (or when Groq
// says no for a while), Windows' offline listener takes over.

// Common ways Whisper writes "Jarvis", plus Hindi, Telugu, Kannada and Tamil script.
// The speech model on this PC hears an Indian "Jarvis" as "Javiss", "Ya vis" or "Rejaviss" (Dec 24 log): those count too.
const JARVIS = 'ja+r?v[ie]+s+h?|jarvees|jarvas|jarves|jervis|jarwis|charvis|zarvis|darvis|starvis|javiz|jarviz|jar vis|ja vis|ya ?vi+s+|j[aá] ?bi+s+|re ?ja+r?vi+s+|जार्विस|जारविस|జార్విస్|జార్విస|ಜಾರ್ವಿಸ್|ஜார்விஸ்';
const clean = s => String(s || '').replace(/[^\p{L} '-]/gu, '').trim();
const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Real names that an accent turns "Jarvis" into ("Hey Davis"): only with a greeting in front, so talk about a
// Mr Davis never wakes him.
const GREETED = 'davis|devis|daavis|travis|harvis|garvis|service|javi|jabi';
function nameRegex(name = 'Jarvis', { greeted = false } = {}) {
  const n = clean(name) || 'Jarvis';
  const alts = greeted ? GREETED : n.toLowerCase() === 'jarvis' ? JARVIS : `${escRx(n)}|${JARVIS}`;
  // Name at a word edge (latin letters), or anywhere for Indian scripts (no \b there).
  return new RegExp(`(^|[^\\p{L}])((?:hey|hi|ok|okay|hello)[ ,]+)${greeted ? '' : '?'}(${alts})(?=$|[^\\p{L}])`, 'iu');
}

// null: not called. { request: '' }: just his name. { request: 'open camera…' }: called with a request.
// The name must come near the start ("so I told Jarvis about it" is talk, not a call), or close it ("…, Jarvis?").
// strict (he is on a call with another assistant): only a sentence that starts with his name counts.
const ABOUT = /(?:^|\s)(?:this|that|the|my|our|your|his|a|an|on|in|into|to|about|with|from|for|of|and|or|like|called|named|build|building|fix|fixing|rework|change|update|test|testing|tell|told|ask|asked|made?|using|use) *$/i;   // "rework on this Jarvis"
const DOES = /^(?:'s|’s|is|was|has|had|should|would|will|does|did|do|doesn'?t|didn'?t|isn'?t|wasn'?t|won'?t|can'?t|keeps?|said|says|sent|sends|asked|asks|needs?|also|and|or|app|project|itself|himself|code|version)\b(?!\s+(?:you|it|there|i|we|my|the|any|this|that|anyone|someone)\b)/i;   // "Jarvis sent a message"
function calledIn(text, name = 'Jarvis', { strict = false } = {}) {
  const t = String(text || '').trim();
  if (!t) return null;
  const m = t.match(nameRegex(name)) || ((clean(name) || 'Jarvis').toLowerCase() === 'jarvis' ? t.match(nameRegex(name, { greeted: true })) : null);
  if (!m) return null;
  const before = t.slice(0, m.index + m[1].length).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const after = t.slice(m.index + m[0].length).replace(/^[\s,.!?:;-]+/, '').trim();
  const words = s => s.split(/\s+/).filter(Boolean).length;
  const atStart = words(before) <= 1;   // "Okay so Jarvis" is fine, a sentence that mentions him isn't
  const atEnd = !after.replace(/[^\p{L}\p{N}]+/gu, '') && words(before) <= 8;
  if (strict ? before : !atStart && !atEnd) return null;
  const greeted = Boolean(m[2]), rest = t.slice(m.index + m[0].length);
  if (!greeted && ABOUT.test(t.slice(0, m.index + m[1].length))) return null;
  if (!greeted && /^(?:\s|['’]s)/.test(rest) && DOES.test(rest.trim())) return null;   // no comma after his name: he is the subject
  const request = atStart ? after.replace(/[.!]+$/, '').trim() : before;
  return { request: words(request) >= 2 ? request : '' };
}

// With music or a video on, a clip can hold other words before he is called ("…all night long. Jarvis, pause the
// video."), so each sentence is checked, the last one first.
function calledInNoise(text, name = 'Jarvis', opts = {}) {
  const whole = calledIn(text, name, opts);
  if (whole) return whole;
  const parts = String(text || '').match(/[^.!?]+[.!?]*/g) || [];
  for (let i = parts.length - 1; i > 0; i--) { const c = calledIn(parts.slice(i).join(' ').trim(), name, opts); if (c) return c; }
  return null;
}

// Groq's free plan allows about 20 hearings a minute and 2,000 a day per model, and the same budget hears his
// commands. Wake checks get a small, fixed share of it (per minute, per hour and per day), so a noisy day never
// leaves him unheard.
function createBudget({ perMinute = 8, perHour = 40, perDay = 400 } = {}) {
  let minute = [], hour = [], day = { key: '', n: 0 };
  return {
    take(now = Date.now()) {
      const key = new Date(now).toDateString();
      if (day.key !== key) day = { key, n: 0 };
      minute = minute.filter(t => now - t < 60000);
      hour = hour.filter(t => now - t < 3600000);
      if (minute.length >= perMinute || hour.length >= perHour || day.n >= perDay) return false;
      minute.push(now); hour.push(now); day.n++;
      return true;
    },
    usedToday: () => day.n,
    usedThisHour: (now = Date.now()) => hour.filter(t => now - t < 3600000).length,
    dayFull: () => day.n >= perDay
  };
}

// Is a wake clip worth sending to Whisper? A call ("Hey Jarvis", "Jarvis, open YouTube") is a short phrase; long
// stretches of talk, TV or music are not, so they are never sent. After "Hey Jarvis" (armed) the request may be longer.
// voicedMs: how much of the clip was above the speech level (the overlay measures it).
function worthHearing(clip = {}, { armed = false, maxVoicedMs = 4000 } = {}) {
  if (armed) return true;
  const v = Number(clip.voicedMs);
  return !Number.isFinite(v) || v <= maxVoicedMs;
}

// After a few failures in a row (no internet, key refused, daily limit) Windows' offline listener
// takes over for a while, then the accurate one is tried again.
function createFallback({ failures = 3, pauseMs = 10 * 60000 } = {}) {
  let n = 0, until = 0;
  return {
    fail(now = Date.now(), hard = false) { n++; if (hard || n >= failures) { until = now + pauseMs; n = 0; return true; } return false; },
    ok() { n = 0; },
    paused: (now = Date.now()) => now < until,
    resume() { until = 0; n = 0; }
  };
}

// Just "Hey Jarvis" and a pause: the very next thing said is the request, kept from its first word
// (the overlay never stops recording), so nothing is lost while his name is being checked.
function createArm(ms = 8000) {
  let until = 0;
  return { arm(now = Date.now()) { until = now + ms; }, armed: (now = Date.now()) => now < until, disarm() { until = 0; } };
}

module.exports = { calledIn, calledInNoise, nameRegex, createBudget, createFallback, createArm, worthHearing };
