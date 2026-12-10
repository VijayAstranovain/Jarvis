// Skills he has asked for (or Jarvis found he lacks): one card each on GitHub, never twice.
const STOP = new Set(['a', 'an', 'the', 'to', 'how', 'for', 'and', 'or', 'of', 'in', 'on', 'my', 'me', 'with', 'skill', 'learn', 'can', 'you', 'be', 'able', 'do', 'it', 'that', 'this', 'please']);
const words = s => new Set(String(s || '').toLowerCase().replace(/^skill:\s*/, '').split(/[^a-z0-9ఀ-౿]+/).filter(w => w.length > 1 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')));
// Share most of their meaningful words: "edit videos in CapCut" ≈ "video editing with capcut".
function similar(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.6;
}
// At most a few cards a day that he didn't ask for himself, so a bad day can't flood the list.
function allowAuto(log, now = Date.now(), max = 5) {
  const day = log.filter(t => now - t < 864e5);
  return day.length < max;
}
module.exports = { similar, allowAuto, words };
