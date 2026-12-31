// Talking like on a call (31 Dec: "how we are having a conversation"). A person pauses in the middle of what he wants to
// say. When the words so far are not finished, Jarvis only says "Mm-hm" and goes on listening; the pieces become one request.
const MM = /^(?:(?:m+[- ]?h*m+|uh[- ]?huh|mhm)[ ,.!]+)+/i;                 // his own "Mm-hm", caught by the microphone
const tidy = t => String(t || '').trim().replace(MM, '').trim();
const NAME = n => `(?:(?:hey|ok(?:ay)?|so|yeah|yes|no|see|and)[ ,]+)*(?:(?:jarvis|javis|${String(n || 'jarvis').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})[ ,]*)?`;
const OPENER = n => new RegExp(`^${NAME(n)}(?:hey|see|look|you know what|(?:i(?:'ll| will)? |let me |i want to )?(?:tell|ask) you (?:one|some)?(?: ?thing)?|one (?:more )?thing(?: (?:is|i(?:'ll| will| want to)? (?:tell|ask|say)(?: you)?))?|i (?:have|had) (?:a|one|another) (?:question|thing|idea|doubt)|i was (?:saying|thinking)|what i (?:mean|want|am saying) is|first of all|the thing is|i (?:want|need|said|think|mean)|can you|could you|will you|how about)[ ,.!-]*$`, 'i');
const HANG = /(?:^|[\s,])(?:and|but|because|or|if|when|while|with|the|a|an|to|of|for|from|my|your|our|his|her|saying|called|named|about|into|uh+|um+|er+)[ ,.-]*$/i;
const QUESTION = /^(?:what|who|whom|where|which|how|why|when)\b/i;       // "who is it for", "where is it from" are whole
function unfinished(text, name = 'Jarvis') {
  const raw = tidy(text), t = raw.replace(new RegExp(`[ ,]+(?:jarvis|sir)[.!]*$`, 'i'), ''); if (!t || /\?\s*$/.test(raw)) return false;
  if (OPENER(name).test(t)) return true;
  if (/(?:,|-|\u2026|\.{2,})\s*$/.test(raw) && t.split(/\s+/).length >= 2) return true;
  if (!HANG.test(t)) return false;
  return !(QUESTION.test(t) && /\b(?:for|from|to|of|with|about|called|named)[ .]*$/i.test(t));
}
const join = (a, b) => `${String(a).replace(/[\s,.\u2026-]+$/, '')} ${b}`.trim();
// Keeps the pieces. take(text) -> { more: true } (say "Mm-hm" and listen) or { text } (the whole request).
function createTurns({ now = () => Date.now(), name = () => 'Jarvis', keepMs = 45000, maxPieces = 5 } = {}) {
  let held = null;
  const fresh = () => { if (held && now() - held.at > keepMs) held = null; return held; };
  return {
    waiting: () => Boolean(fresh()),
    take(text) {
      const h = fresh(), piece = tidy(text);
      if (!piece) return h ? { more: true, silent: true } : { text: '' };
      const whole = h ? join(h.text, piece) : piece, n = (h ? h.n : 0) + 1;
      if (n < maxPieces && unfinished(whole, name())) { held = { text: whole, n, at: now() }; return { more: true }; }
      held = null; return { text: whole, joined: n > 1 };
    },
    // Nothing more came: what he said so far. opener: only "one thing I tell you", so there is nothing to do yet.
    flush() { const h = fresh(); held = null; return h ? { text: h.text, opener: OPENER(name()).test(h.text) } : null; },
    drop() { held = null; }
  };
}
module.exports = { createTurns, unfinished, tidy };
