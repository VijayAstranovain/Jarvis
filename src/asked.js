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
// Said the way one gives an order or asks a question, with nobody else named first ("Ravi, send me the file" is not).
const DIRECT = /^(?:(?:ok(?:ay)?|now|and|also|please|so|then|hey|just|can you|could you|will you|would you)[ ,]+)*(?:send|open|close|call|remind|play|pause|search|find|show|check|read|write|make|create|build|set|turn|switch|start|stop|tell me|message|whatsapp|mail|email|book|schedule|update|look|go to|take|give me|add|delete|post|lock|how (?:much|many|is|are|do|does)|what(?:'s| is| are| time| about)|when (?:is|does)|who is|where is|is there|are there|do i have)\b/i;
const direct = (text, name = 'Jarvis') => DIRECT.test(String(text || '').trim().replace(new RegExp(`^(?:hey |ok(?:ay)? )?(?:jarvis|${String(name || 'jarvis').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})[ ,.!]+`, 'i'), ''));
// An order that only a deed can answer.
const deed = (text, name) => direct(text, name) && /^\W*(?:\w+[ ,]+){0,4}?(?:send|open|close|play|remind|message|whatsapp|mail|email|turn|switch|lock)\b/i.test(String(text)) && !/\?\s*$/.test(String(text).replace(/^(.*(?:can|could|will|would) you.*)\?\s*$/i, '$1'));
module.exports = { onlyAsked, human, direct, deed };
