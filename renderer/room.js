// How loud is this room right now, and what counts as someone speaking in it?
// A fixed bar made Jarvis deaf while music played (24 Dec): everything was "speech", so a clip never ended.
// The bar follows the room: a quarter of the last seconds are quieter than the room's own level, and speech must
// stand clearly above it. In a quiet room the bar is the usual low one, so a soft voice still counts.
(function (root) {
  function createRoom({ minBar = 0.012, ratio = 2.2, windowMs = 8000 } = {}) {
    let seen = [], bar = minBar, at = -1e9, loud = [];   // loud: the last 20 seconds, was there sound in each
    return {
      // One loudness reading (RMS, 0..1) at time t (ms). Returns the bar to compare it with.
      frame(rms, t) {
        seen.push({ t, rms });
        while (seen.length && t - seen[0].t > windowMs) seen.shift();
        const sec = Math.floor(t / 1000), l = loud[loud.length - 1];
        if (!l || l.sec !== sec) { loud.push({ sec, on: rms > minBar }); if (loud.length > 20) loud.shift(); } else if (rms > minBar) l.on = true;
        if (t - at >= 200 && seen.length >= 20) {
          at = t;
          const sorted = seen.map(s => s.rms).sort((a, b) => a - b);
          bar = Math.max(minBar, sorted[Math.floor(sorted.length * 0.25)] * ratio);
        }
        return bar;
      },
      bar: () => bar,
      // Music or a video, not a person: sound in nearly every second for 20 seconds.
      noisy: () => bar > minBar * 1.2 || (loud.length >= 15 && loud.filter(x => x.on).length / loud.length >= 0.75)
    };
  }

  // 16 kHz mono samples as a WAV file (for the online hearing service, when only part of a clip is sent).
  function wav(pcm, rate = 16000) {
    const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), s = (o, t) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
    return new Uint8Array(b.buffer);
  }
  const api = { createRoom, wav };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JarvisRoom = api;
})(this);
