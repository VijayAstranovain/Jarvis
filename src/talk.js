// A talk with him, like a phone call: once he calls Jarvis, he doesn't have to say the name again. It stays open until
// he says bye or is quiet for a while. (27 Dec log: one pause, one other voice in the room, or a call with Claude at the
// same time ended every talk after a single answer, and "Jarvis" alone was too short to be known as his voice.)
const QUIET = 10 * 60000, QUIET_BESIDE = 60000;   // beside: he is on a call with another assistant, so more of his words are not for Jarvis
const LOOSE = 0.3;   // his own short or far-away words scored 0.29 to 0.42 that day, other voices 0.01 to 0.05
function createTalk({ now = () => Date.now() } = {}) {
  let at = 0;
  return { touch() { at = now(); }, close() { at = 0; }, isOpen: ({ beside = false } = {}) => at > 0 && now() - at < (beside ? QUIET_BESIDE : QUIET) };
}
// A voice that is probably his: enough to go on with a talk he began, not enough to skip a question before something risky.
const nearly = who => Boolean(who && !who.known && who.role === 'owner' && !who.tooShort && who.score >= LOOSE);
const settle = (who, open) => open && nearly(who) ? { ...who, known: true, loose: true } : who;
const BYE = /^(?:(?:ok(?:ay)?|alright|all right|fine|thanks?|thank you)[ ,.!]+)*(?:bye(?: bye)?|good ?bye|see you(?: later)?|that'?s (?:all|it)(?: for now)?|that will be all|you can go(?: now)?|stop listening|nothing else|end (?:the )?(?:call|talk|conversation)|talk to you later)(?:[ ,]+(?:thanks?|thank you|sir|for now|now))*[.!]*$/i;
function isBye(text, name = 'Jarvis') {
  const n = String(name || 'Jarvis').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), call = `(?:hey |ok(?:ay)? )?(?:jarvis|${n})`;
  return BYE.test(String(text || '').trim().replace(new RegExp(`^${call}[ ,.!]+`, 'i'), '').replace(new RegExp(`[ ,]+(?:jarvis|${n})[.!]*$`, 'i'), ''));
}
// Words that start by calling the other assistant are never for Jarvis.
const toOther = text => /^(?:(?:hey|hi|hello|ok(?:ay)?|so|and|no|yes)[ ,]+)*(?:claude|clawed|claud|chat ?gpt|copilot|gemini)\b/i.test(String(text || '').trim());
// A short name said or typed letter by letter ("T O M") can be saved either way in his contacts.
function nameHint(who) {
  const bare = String(who || '').replace(/[ .]+/g, '');
  if (!/^[\p{L}]{2,5}$/u.test(bare) || (!/^(?:\p{L}[ .]+)+\p{L}\.?$/u.test(String(who).trim()) && bare !== String(who).trim())) return '';
  return ` The chat may be saved as "${bare}" or with spaces, "${[...bare].join(' ')}": search for one, then the other. It must be exactly that name, not a longer one that contains it.`;
}
module.exports = { createTalk, nearly, settle, isBye, toOther, nameHint, LOOSE };
