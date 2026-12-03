// Double-clap detector. Feed it one audio frame at a time (peak and RMS of the frame, plus a timestamp).
// A clap is a sharp spike well above the room's background level that dies away quickly.
(function (root) {
  function createClapDetector({ sensitivity = 0.55, onDoubleClap }) {
    const threshold = () => 0.9 - Math.min(1, Math.max(0, sensitivity)) * 0.6; // 0.55 -> 0.57 peak
    let background = 0.01;     // running average of room loudness
    let lastSpike = -1e9;      // time of the last spike we counted
    let firstClap = -1e9;      // time of the first clap in a pair
    let holdUntil = 0;         // ignore audio until this time (after a spike)

    function frame(peak, rms, t) {
      const spike = peak >= threshold() && peak > background * 6 && t >= holdUntil;
      if (!spike) { background = background * 0.97 + rms * 0.03; return false; }
      holdUntil = t + 110;     // one clap rings for ~100ms; don't count its echo
      lastSpike = t;
      const gap = t - firstClap;
      if (gap >= 160 && gap <= 800) { firstClap = -1e9; onDoubleClap(); return true; }
      firstClap = t;
      return false;
    }
    return { frame, set sensitivity(v) { sensitivity = v; }, get lastSpike() { return lastSpike; } };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createClapDetector };
  else root.createClapDetector = createClapDetector;
})(this);
