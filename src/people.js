// Remember people introduced by voice (#6): "Jarvis, my wife Janu is here" → he remembers Janu,
// learns her voice from her next few sentences, and greets her by name from then on.
// Voices are learned on the PC only (voiceprint.js); only the owner's own voice can introduce someone.

const RELATIONS = 'wife|husband|son|daughter|mother|mom|mum|amma|father|dad|nanna|brother|sister|friend|colleague|cousin|uncle|aunt|aunty|grandmother|grandma|grandfather|grandpa|partner|fiancee|fiancée|fiance|guest|boss|manager|assistant|driver|maid|cook|neighbour|neighbor|client|business partner';
const REL = `(?:my\\s+(?:dear\\s+|best\\s+|little\\s+|elder\\s+|younger\\s+)?(${RELATIONS})\\s*,?\\s+)`;
// A name: one or two words, letters only, not a filler word.
const NAME = "([\\p{L}][\\p{L}'’-]{1,20}(?:\\s+[\\p{L}][\\p{L}'’-]{1,20})?)";
const NOT_A_NAME = /^(for|about|because|of|to|from|by|what|why|how|when|where|here|home|back|in|with|joining|coming|the|a|an|this|that|it|me|us|you|him|her|someone|somebody|everyone|nobody|my|our|your|also|now|just|too|very|so|all|not|going|done|ready|fine|ok|okay|good)$/i;

const REL_WORD = new RegExp(`^(?:${RELATIONS})$`, 'i');
const QUESTION = /^(what|who|where|when|why|how|which|whose|everything|nothing|anything|he|she|they|i|we|plumber|delivery|courier|electrician|dinner|lunch|food|breakfast|tea|coffee|time|it'?s)$/i;

const PATTERNS = [
  // "my wife Janu is here", "Janu is here", "my friend Ravi has joined us", "my daughter Anu just came in"
  new RegExp(`^${REL}?${NAME}\\s+(?:is|has)\\s+(?:also\\s+|just\\s+)?(?:here|home|back|with me|with us|in the room|joining(?: us)?|joined(?: us)?|come(?: home| in)?|arrived|visiting)\\b`, 'iu'),
  // "Janu just came in", "my wife Janu came home"
  new RegExp(`^${REL}?${NAME}\\s+(?:just\\s+)?(?:came|walked|got)\\s+(?:in|home|back)\\b`, 'iu'),
  // "this is my wife Janu", "meet my friend Ravi", "say hi to Janu", "I'd like you to meet Janu"
  new RegExp(`^(?:this is|here is|here's|meet|please meet|say (?:hi|hello) to|i(?:'d| would) like you to meet|i want you to meet)\\s+${REL}?${NAME}\\b`, 'iu')
];

const cap = w => w.split(/\s+/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
const tidyRel = r => ({ mom: 'mother', mum: 'mother', amma: 'mother', dad: 'father', nanna: 'father', aunty: 'aunt', grandma: 'grandmother', grandpa: 'grandfather', neighbor: 'neighbour', 'fiancée': 'fiancee' }[r] || r);

// "Jarvis, my wife Janu is here" -> { name: 'Janu', relation: 'wife' }; anything else -> null.
function parseIntro(raw, wakeName = 'Jarvis') {
  const who = String(wakeName || 'Jarvis').replace(/[^\p{L} ]/gu, '') || 'Jarvis';
  const t = String(raw || '').trim()
    .replace(new RegExp(`^(?:hey |ok |okay |hi )?(?:jarvis|${who})[,.!]?\\s*`, 'i'), '')
    .replace(new RegExp(`[,.!]?\\s*(?:jarvis|${who})$`, 'i'), '')
    .replace(/[.!?]+$/, '').trim();
  if (!t || t.length > 90) return null;
  for (const re of PATTERNS) {
    const m = t.match(re);
    if (!m) continue;
    const relation = m[1] ? tidyRel(m[1].toLowerCase()) : '';
    const words = String(m[2] || '').trim().split(/\s+/);
    // "my wife is here" / "meet my mom": a relation but no name. Jarvis looks the name up in memory.
    if (!relation && words.length <= 2 && /^my$/i.test(words[0] || '') && REL_WORD.test(words[1] || '')) return { name: '', relation: tidyRel(words[1].toLowerCase()) };
    const name = words.filter(w => !NOT_A_NAME.test(w)).join(' ');
    if (!name || name.split(/\s+/).some(w => NOT_A_NAME.test(w) || REL_WORD.test(w) || QUESTION.test(w))) continue;
    return { name: cap(name), relation };
  }
  return null;
}

// The line kept in memory about this person, e.g. "His wife is Janu."
function factFor(p, owner = 'He') {
  return p.relation ? `${owner === 'He' ? 'His' : owner + "'s"} ${p.relation} is ${p.name}.` : `${p.name} is someone he introduced to Jarvis.`;
}

// Remembers the person in memory (memory.people and one fact), without duplicates. Returns true when new.
function remember(memory, p) {
  memory.people = Array.isArray(memory.people) ? memory.people : [];
  memory.facts = Array.isArray(memory.facts) ? memory.facts : [];
  const known = memory.people.find(x => x.name.toLowerCase() === p.name.toLowerCase());
  if (known) { if (p.relation && !known.relation) known.relation = p.relation; known.seen = new Date().toISOString(); }
  else memory.people.push({ name: p.name, relation: p.relation, added: new Date().toISOString(), seen: new Date().toISOString() });
  const fact = factFor(known && !p.relation ? known : p);
  if (!memory.facts.some(f => f.toLowerCase() === fact.toLowerCase())) memory.facts.push(fact);
  return !known;
}

// Learns a new voice from the next few things the person says, guided by short questions.
// enroll(name, clips) learns the voice; isOwner(who) says whether a clip was the owner's own voice.
const QUESTIONS = [
  name => `Hello ${name}, nice to meet you. So I know your voice, tell me in a sentence or two how your day is going.`,
  () => 'Thank you. And what do you like doing on a weekend?',
  () => "Lovely. Last one: say, Hey Jarvis, what's the weather like today?"
];
const RATE = 16000;
function createVoiceLearner({ enroll, isOwner = () => false, log = () => {}, now = () => Date.now(), timeoutMs = 180000 }) {
  let s = null;   // { name, clips, asked, misses, started }
  const active = () => Boolean(s) && now() - s.started < timeoutMs;
  return {
    active,
    name: () => (s ? s.name : ''),
    // Starts learning; returns the first question to ask.
    start(name) { s = { name, clips: [], asked: 1, misses: 0, started: now() }; log(`people: learning ${name}'s voice`); return QUESTIONS[0](name); },
    stop() { s = null; },
    // A clip came in while learning. Returns { say, listen } for what Jarvis does next.
    async clip(pcm, who = {}) {
      if (!active()) { s = null; return null; }
      if (isOwner(who)) return { say: `That sounded like you. Let ${s.name} answer.`, listen: true };
      if (!pcm || pcm.length < RATE * 1.5) { s.misses++; return s.misses > 2 ? this.giveUp() : { say: 'A little longer, please.', listen: true }; }
      s.clips.push(pcm);
      if (s.clips.length < QUESTIONS.length && s.asked < QUESTIONS.length) { const q = QUESTIONS[s.asked++](s.name); return { say: q, listen: true }; }
      const name = s.name, clips = s.clips; s = null;
      try {
        await enroll(name, clips);
        log(`people: learned ${name}'s voice from ${clips.length} clips`);
        return { say: `Got it, ${name}. I'll know your voice from now on.`, listen: false, learned: name };
      } catch (e) {
        log(`people: could not learn ${name}'s voice: ${e.message}`);
        return { say: `I couldn't learn your voice this time, ${name}. It can be added in Settings, Who can talk.`, listen: false };
      }
    },
    // Nothing was heard after a question.
    empty() {
      if (!active()) { s = null; return null; }
      s.misses++;
      if (s.misses > 2) return this.giveUp();
      return { say: `${s.name}, I didn't hear you. ${QUESTIONS[Math.max(0, s.asked - 1)](s.name).replace(/^Hello [^,]+, nice to meet you\. /, '')}`, listen: true };
    },
    giveUp() { const n = s ? s.name : ''; s = null; return { say: `I'll learn ${n ? n + "'s" : 'the'} voice another time.`, listen: false }; }
  };
}

module.exports = { parseIntro, factFor, remember, createVoiceLearner, QUESTIONS };
