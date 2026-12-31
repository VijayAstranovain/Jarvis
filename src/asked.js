// A plan holds only what he asked for now. Free brains sometimes plan an action from earlier in the talk once more, or put
// off to a clock time what he wants done at once (31 Dec sandbox: "my sister is called Meena" set the last reminder again).
const TIME = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|half|quarter|seconds?|minutes?|mins?|hours?|days?|weeks?|months?|today|tonight|tomorrow|morning|noon|afternoon|evening|night|midnight|later|after|before|when|once|until|till|every|daily|weekly|soon|next|mon|tues|wednes|thurs|fri|satur|sun)(?:day)?\b/i;
const REMIND = /\b(remind\w*|alarm|timer|wake me|schedul\w*|don'?t (?:let me )?forget|follow.?up|ping me|tell me (?:in|at|when)|call me)\b/i;
// said: his words, with what he answered to if Jarvis had just asked something. Returns { actions, now }: now = orders to do at once.
function onlyAsked(said, actions) {
  const s = String(said || ''); if (/[^\u0000-\u024f\u2010-\u2027]/.test(s)) return { actions: actions || [], now: [] };   // another script: trust the brain
  const now = [], keep = (actions || []).filter(a => {
    if (!a || a.type !== 'reminder' || TIME.test(s) || REMIND.test(s)) return true;
    if (a.do) now.push(String(a.do)); return false;
  });
  return { actions: keep, now };
}
// A bare count of bytes is no answer.
const human = out => /^\d{9,}$/.test(String(out).trim()) ? `${Math.round(Number(out) / 1024 ** 3 * 10) / 10} GB` : out;
module.exports = { onlyAsked, human };
