// "Wait": he stops talking and holds, like a person would (24 Dec: "when you are speaking, I said wait. You just hold
// it"). What he was saying is kept, steps still to come are paused, and he listens without needing his name.
//   "go on"           he finishes what he was saying
//   anything else     a new request; the brain is told what he had not said yet
//   nothing           after a few minutes the hold ends; results that came in meanwhile are told then
const LEAD = "(?:(?:hey |ok(?:ay)? )?(?:jarvis|NAME)[, ]+)?(?:(?:no|okay|ok|hey|sorry|please|sir|now)[, ]+)*";
const TAIL = "(?:[, ]+(?:please|sir|jarvis|NAME|okay|ok|now|there|wait|a (?:second|sec|minute|moment)|one (?:second|sec|minute|moment)|for a (?:second|sec|minute|moment)))*";
const esc = s => String(s || 'jarvis').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rx = (body, name) => new RegExp('^' + LEAD.replace('NAME', esc(name)) + '(?:' + body + ')' + TAIL.replace('NAME', esc(name)) + '[.!,… ]*$', 'i');
const tidy = t => String(t || '').trim().replace(/[.!,]+\s+/g, ', ');
const isHold = (text, name) => rx("(?:just )?(?:wait|hold on|hold it|hold|hang on|pause)|(?:just )?(?:one|a|1) (?:second|sec|minute|moment)|(?:just )?give me (?:a|one) (?:second|sec|minute|moment)|let me (?:speak|talk|finish|think)|listen(?: to me)?(?: first)?", name).test(tidy(text));
const isResume = (text, name) => rx("(?:you can )?(?:go on|continue|carry on|resume|go ahead|keep going|proceed)|(?:what were you|you were) saying|finish what you were saying", name).test(tidy(text).replace(/\?+$/, ''));

function createHold({ now = () => Date.now(), maxMs = 180000 } = {}) {
  let on = false, at = 0, rest = '', later = [], waiters = [];
  const wake = () => { const w = waiters; waiters = []; w.forEach(f => f()); };
  return {
    // unsaid: the sentence he was cut off in, and what came after it
    start(unsaid = '') { if (!on) { rest = ''; later = []; } on = true; at = now(); if (unsaid) rest = String(unsaid).trim(); },
    active: () => on,
    // Something he wanted to say while holding (the end of an answer, a result): kept, not lost.
    add(text) { const t = String(text || '').trim(); if (t && !later.includes(t)) later.push(t); },
    expired: () => on && now() - at > maxMs,
    // Ends the hold. rest: what he was cut off in. later: what came up meanwhile.
    release() { const r = { rest, later: later.join(' ') }; on = false; rest = ''; later = []; wake(); return r; },
    // Steps still to come wait here.
    wait: () => on ? new Promise(r => waiters.push(r)) : Promise.resolve()
  };
}
// For the brain: a new request after "wait".
const note = (text, { rest = '', later = '' } = {}) => {
  const u = `${rest} ${later}`.trim();
  return u ? `${text}\n(He told you to wait. You had not said this yet: "${u.slice(0, 500)}". Use it only if it still matters, and don't start over.)` : text;
};
module.exports = { isHold, isResume, createHold, note };
