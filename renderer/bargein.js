// Interrupting Jarvis by talking over him (#10).
// While his voice plays, the overlay keeps an echo-cancelled microphone open and feeds this detector one loudness
// reading at a time. It learns how loud the room is with his own voice in it (what the echo cancelling leaves over,
// or all of it for the Windows voice, which the overlay doesn't play), and says "you started talking" only when the
// microphone stays clearly louder than that for a moment. A cough, a clap or his own voice is not enough.
// isEcho() then checks the words: a clip that is only what he was saying himself is ignored.
(function (root) {
  // natural: his voice plays in the overlay, so the echo canceller removes most of it (quicker, lower bar).
  // windows: the Windows voice is not echo-cancelled, so you must be clearly louder than him, for longer.
  const PROFILES = {
    natural: { ratio: 2.2, sustainMs: 260, minBar: 0.012 },
    windows: { ratio: 3.2, sustainMs: 420, minBar: 0.02 }
  };

  function createBargeDetector({ kind = 'natural', strict = false, learnMs = 450, windowMs = 2500, gapMs = 160 } = {}) {
    const base = PROFILES[kind] || PROFILES.natural, p = strict ? { ratio: base.ratio * 1.4, sustainMs: base.sustainMs * 1.6, minBar: base.minBar * 1.4 } : base;
    let start = null, history = [], voiced = 0, lastLoud = -1e9, lastT = null, fired = false;

    function baseline(now) {
      // His own level: the 60th percentile of the last few seconds, leaving out the newest half-second (that may be you).
      const old = history.filter(h => now - h.t > 500).map(h => h.rms).sort((a, b) => a - b);
      if (!old.length) return 0;
      return old[Math.min(old.length - 1, Math.floor(old.length * 0.6))];
    }

    // One reading (RMS of a short frame, 0..1) at time t (ms). Returns true once, when you start talking.
    function frame(rms, t) {
      if (fired) return false;
      if (start === null) start = t;
      const dt = lastT === null ? 0 : Math.min(100, t - lastT);
      lastT = t;
      history.push({ t, rms });
      while (history.length && t - history[0].t > windowMs) history.shift();
      if (t - start < learnMs) return false;
      const bar = Math.max(p.minBar, baseline(t) * p.ratio);
      if (rms > bar) { voiced += dt; lastLoud = t; }
      else if (t - lastLoud > gapMs) voiced = 0;      // a short dip between syllables is fine, a real pause is not
      if (voiced >= p.sustainMs) { fired = true; return true; }
      return false;
    }
    return { frame, bar: () => Math.max(p.minBar, baseline(lastT || 0) * p.ratio), get fired() { return fired; }, kind };
  }

  const words = s => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);

  // Was this clip just Jarvis hearing himself? True when (nearly) every word heard is one he was saying.
  // "stop", "wait" and other short interruptions are never treated as echo.
  function isEcho(heard, spoken) {
    const h = words(heard), s = new Set(words(spoken));
    if (!h.length) return true;
    if (!s.size || h.length < 3) return false;
    const mine = h.filter(w => s.has(w)).length;
    return mine / h.length >= 0.8;
  }

  // Louder than this is still him talking; quieter is a pause. Follows his own loudness, within limits.
  const endBar = (quiet, voice) => Math.max(quiet, Math.min(0.05, (voice || 0) * 0.18));

  const api = { createBargeDetector, isEcho, endBar, PROFILES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JarvisBargeIn = api;
})(this);
