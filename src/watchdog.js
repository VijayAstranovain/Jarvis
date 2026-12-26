// Jarvis must never be stuck looking busy while he is really doing nothing: then he ignores his own name (24 Dec).
// Called every few seconds with what he is doing; returns what to do about it, or null.
//   'idle'    nothing is really going on: go back to listening for his name
//   'give-up' a request has been "thinking" far too long: drop it and say so
const LIMIT = { listening: 45000, thinking: 60000, looking: 90000, speaking: 150000, acting: 60000, brain: 200000 };
function stuck({ state = 'idle', since = 0, busy = false, phase = 'idle', asking = false, learning = false } = {}, now = Date.now()) {
  const ms = now - since;
  if (state === 'idle' || asking || learning) return null;
  if (busy) return phase === 'thinking' && ms > LIMIT.brain ? 'give-up' : null;   // real work (acting) may take long
  return ms > (LIMIT[state] || 60000) ? 'idle' : null;
}
module.exports = { stuck, LIMIT };
