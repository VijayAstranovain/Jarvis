// One spoken sentence, one request (24 Dec live test).
// When he talks over Jarvis, the same sentence can reach main.js twice: once as the barge-in clip and once as the
// normal recording ("Say hi to Juni" and "Say hi to the junior" became two new people). The second copy is dropped.
// And when a newer request replaces one still being thought about, the earlier question is kept as context.

const words = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(w => w.length > 1);

// Share of the shorter sentence's words that also appear in the other one (0..1).
function overlap(a, b) {
  const A = words(a), B = new Set(words(b));
  const [short, long] = A.length <= B.size ? [A, B] : [[...B], new Set(A)];
  if (!short.length) return 0;
  return short.filter(w => long.has(w)).length / short.length;
}

function createTurnGate({ windowMs = 6000, now = () => Date.now() } = {}) {
  let last = null;
  return {
    // true = handle it; false = the same sentence already arrived by the other path a moment ago.
    accept(text, via = '') {
      const t = String(text || '').trim();
      if (!t) return true;
      const at = now();
      const dup = last && last.via !== via && at - last.at < windowMs && overlap(last.text, t) >= 0.6;
      // Two recorders sent the same sentence at the same moment (26 Dec: the credits question was done twice).
      const twin = last && last.via === via && at - last.at < 3000 && t.split(/\s+/).length >= 3 && overlap(last.text, t) >= 0.85;
      if (dup || twin) return false;
      last = { text: t, at, via };
      return true;
    },
    reset() { last = null; }
  };
}

// A request replaced before it was answered: fold it into the new one so the question isn't lost.
// Skipped when the new one already says the same thing, or the old one was only a filler ("wait", "okay").
function carryOver(previous, next, { maxAgeMs = 30000, age = 0 } = {}) {
  const p = String(previous || '').trim(), n = String(next || '').trim();
  if (!p || age > maxAgeMs) return n;
  if (words(p).length < 3 || overlap(p, n) >= 0.6) return n;
  return `${n}\n(He asked just before and was not answered yet: "${p.slice(0, 200)}")`;
}

module.exports = { createTurnGate, carryOver, overlap };
