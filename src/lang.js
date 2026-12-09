// Fix 3: on Auto, English stays English.
// Whisper guesses the language of each clip. With Indian English it sometimes guesses Hindi, Urdu or another
// language and writes English words in that script, or mixes scripts. Jarvis checks every guess and, when it
// looks wrong, asks again with the language you used last. The transcript is never translated.

const ALLOWED = ['en', 'te', 'hi'];
const NAMES = { english: 'en', telugu: 'te', hindi: 'hi', urdu: 'ur', tamil: 'ta', kannada: 'kn', marathi: 'mr', bengali: 'bn', malayalam: 'ml', punjabi: 'pa', gujarati: 'gu', nepali: 'ne', sanskrit: 'sa' };

// "English", "english" or "en" → "en". Other languages keep their name ("welsh"), so they're never mistaken for ours.
function codeOf(lang) {
  const l = String(lang || '').trim().toLowerCase();
  return NAMES[l] || (/^[a-z][a-z ]*$/.test(l) ? l : '');
}

// Which writing systems a piece of text uses.
function scriptsIn(text) {
  const s = new Set();
  for (const ch of String(text)) {
    if (/[A-Za-z]/.test(ch)) s.add('latin');
    else if (/[ऀ-ॿ]/.test(ch)) s.add('devanagari');
    else if (/[ఀ-౿]/.test(ch)) s.add('telugu');
    else if (/[؀-ۿ]/.test(ch)) s.add('arabic');
    else if (/\p{L}/u.test(ch)) s.add('other');
  }
  return s;
}
const SCRIPT_OF = { hi: 'devanagari', te: 'telugu' };

// Average confidence Whisper gives its words (closer to 0 is surer), or null if it didn't say.
function confidenceOf(data) {
  const segs = Array.isArray(data && data.segments) ? data.segments.filter(s => typeof s.avg_logprob === 'number') : [];
  return segs.length ? segs.reduce((a, s) => a + s.avg_logprob, 0) / segs.length : null;
}

// Should this clip be heard again with a fixed language? Returns { language, why } or null.
// heard: { text, language, confidence }, last: the language used last ('en' at first).
function recheck(heard, last = 'en', allowed = ALLOWED) {
  const lang = codeOf(heard.language);
  const scripts = scriptsIn(heard.text);
  const nonLatin = [...scripts].filter(s => s !== 'latin');
  if (lang === 'ur' && allowed.includes('hi')) return { language: 'hi', why: 'heard as Urdu' };
  if (lang && !allowed.includes(lang)) return { language: last, why: `heard as "${lang}"` };
  if (scripts.has('arabic') || scripts.has('other')) return { language: allowed.includes(lang) && lang !== 'en' ? lang : last, why: 'unexpected script' };
  if (lang === 'en' && nonLatin.length) return { language: 'en', why: 'English written in another script' };
  if (nonLatin.length > 1) return { language: lang || last, why: 'mixed scripts' };
  if (SCRIPT_OF[lang] && nonLatin.length === 1 && nonLatin[0] !== SCRIPT_OF[lang]) return { language: lang, why: 'wrong script for the language' };
  if (lang && lang !== last && heard.confidence !== null && heard.confidence !== undefined && heard.confidence < -0.8) return { language: last, why: `unsure it was ${lang}` };
  return null;
}

// Pick between the first guess and the re-check. A clearly wrong first guess always loses;
// a merely unsure one loses only if the re-check is surer.
function choose(first, second, why) {
  // Heard as a language he doesn't speak, and nothing in his own: that was noise or the TV ("E aí", "おやすみなさい").
  if ((!second || !second.text) && /^(heard as|unexpected script)/.test(why)) return { ...first, text: '' };
  if (!second || !second.text) return first;
  if (/^unsure/.test(why) && first.confidence !== null && second.confidence !== null && second.confidence < first.confidence) return first;
  return second;
}

module.exports = { ALLOWED, codeOf, scriptsIn, confidenceOf, recheck, choose };
