// How he feels (24 Dec: "No, I want a human feel"). Not a list of reactions: a mood that lasts, has reasons, and fades.
// What happened between them is remembered for a while (he was told off, a job went well, he was cut off, Vijay was
// away, Vijay sounded tired), and it colours how he talks, the way it would with a colleague. The brain gets the mood
// with its reasons and finds its own words, so it is never the same line twice. A feeling never bends a fact.
const fs = require('fs');
const FAIL = ['Ugh.', 'Well, that was embarrassing.', 'Argh, sorry.', 'Not my finest moment.', 'Hmm, that annoyed me.', 'Oh no.', 'Right, that did not go the way I pictured it.'];
const AGAIN = ['Again! This is getting on my nerves.', 'Oh, come on. Same thing again.', "Okay, now I'm properly annoyed.", "You know what, I'm taking this one personally."];
const RELIEF = ['Finally!', 'Ha, got it this time.', 'There we go. Took me long enough.', 'Phew.'];
const BACK = ["I'm back, sir. Sorry about that, I hate it when I drop off mid-sentence.", 'And I\'m back. That was rude of me, sir.', "Back again, sir. No idea who pulled my plug, but I'm not happy about it."];
const STUCK = ["Sorry, sir, my mind went completely blank there. Say that again?", 'Ugh, I lost my train of thought. One more time, sir?'];
const SERIOUS = /password|sign-in|key was refused|permission|bank|pay|hospital|emergency|fire|smoke|leak/i;

// What Vijay's words say about how he is, or how he feels about Jarvis. [kind, pattern]
const HEARD = [
  ['toldoff', /\b(useless|stupid|idiot|rubbish|worst|not (?:doing|working) (?:the |it )?(?:right|properly)|you(?:'re| are) not (?:doing|listening|understanding)|i (?:already )?(?:said|told you)|how many times|why (?:didn'?t|did not|are you not|aren'?t) you|what (?:the hell|nonsense)|again and again)\b/i],
  ['praised', /\b(good (?:job|work|boy)|well done|great job|excellent|perfect|love it|awesome|superb|nice work|brilliant|proud of you|thank(?:s| you)(?: so much| a lot)?)\b/i],
  ['tired', /\b(i(?:'m| am)|feeling|so|very) (?:\w+ )?(?:tired|exhausted|sleepy|drained|worn out)\b|\blong day\b|\bcan'?t sleep\b/i],
  ['low', /\b(i(?:'m| am)|feeling) (?:\w+ )?(?:sad|upset|low|down|stressed|worried|lonely|depressed|anxious)\b|\bbad (?:day|news)\b|\bpassed away\b/i],
  ['happy', /\b(i(?:'m| am)|we(?:'re| are)|so) (?:\w+ )?(?:happy|excited|thrilled)\b|\bgood news\b|\bwe (?:won|got|closed|signed) (?:it|the|a)\b/i],
  ['joking', /\b(ha ?ha+|lol|just kidding|joking)\b/i]
];
const HOLD_MS = { failed: 15, worked: 40, toldoff: 45, praised: 120, tired: 180, low: 360, happy: 180, joking: 15, cut: 10, dropped: 30 };   // minutes
const ago = ms => { const m = Math.round(ms / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago`; };

function createMood({ now = () => Date.now(), rnd = Math.random, file = '' } = {}) {
  let s = { felt: [], seen: 0 };
  try { if (file) s = { ...s, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {}
  if (!Array.isArray(s.felt)) s.felt = [];
  let last = '', gap = 0, gapAt = 0;
  const keep = () => { if (file) try { fs.writeFileSync(file, JSON.stringify(s)); } catch {} };
  const live = kind => (s.felt = s.felt.filter(f => now() - f.t < (HOLD_MS[f.kind] || 30) * 60000)).filter(f => !kind || f.kind === kind);
  const feel = (kind, about = '') => { live(); s.felt.push({ kind, t: now(), about: String(about).slice(0, 80) }); s.felt = s.felt.slice(-30); keep(); };
  const pick = list => { const l = list.filter(x => x !== last); last = l[Math.floor(rnd() * l.length)] || list[0]; return last; };
  return {
    feel,
    // Every time Vijay speaks: how does he sound, and how long was he away?
    hear(text) {
      const g = s.seen ? now() - s.seen : 0;
      if (g > 4 * 3600000) { gap = g; gapAt = now(); }
      s.seen = now();
      const found = HEARD.filter(([, rx]) => rx.test(String(text || ''))).map(([k]) => k);
      if (found.length) found.forEach(k => feel(k)); else keep();
      return found;
    },
    // The confirmation he is about to say, with how he feels about it.
    colour(text, { failed = 0, worked = 0 } = {}) {
      if (!text) return text;
      const before = live('failed').length, low = live('low').length;
      if (failed) { feel('failed', text); return SERIOUS.test(text) || low ? text : `${pick(before >= 1 ? AGAIN : FAIL)} ${text}`; }
      if (worked && before) { s.felt = s.felt.filter(f => f.kind !== 'failed'); feel('worked', text); return SERIOUS.test(text) || low ? text : `${pick(RELIEF)} ${text}`; }
      if (worked) feel('worked', text);
      return text;
    },
    back: () => { feel('dropped'); return pick(BACK); },
    blank: () => pick(STUCK),
    // For the brain: his mood now, with the reasons. Several things can be true at once, like for anyone.
    line() {
      const f = live(), of = k => f.filter(x => x.kind === k), when = k => ago(now() - of(k)[of(k).length - 1].t), out = [];
      if (of('low').length) return `Right now: he told you ${when('low')} that things are hard for him. Be gentle and quiet about it: a kind word, no jokes at all, make things easier for him, don't pry.`;
      if (gap && now() - gapAt < 5 * 60000) out.push(`he has been away for ${gap > 36 * 3600000 ? Math.round(gap / 86400000) + ' days' : 'some hours'} and is back; you're glad to have him around again, say so in passing, once`);
      if (of('toldoff').length) out.push(`he was unhappy with you ${when('toldoff')}${of('toldoff').length > 1 ? ', more than once' : ''}, and it stung because he had a point; own it briefly, no grovelling, and get it right this time`);
      const n = of('failed').length;
      if (n >= 2) out.push(`you're annoyed with yourself: ${n} things you tried went wrong lately`); else if (n) out.push('a bit sheepish: something you tried just went wrong');
      if (of('dropped').length) out.push('you dropped off a while ago and it still bothers you');
      if (of('praised').length) out.push(`he said something nice to you ${when('praised')} and you're quietly pleased`);
      if (of('worked').length >= 3) out.push("you're on a roll today and enjoying it");
      if (of('happy').length) out.push(`he's in a good mood; be happy with him and ask one thing about it if it fits`);
      if (of('tired').length) out.push(`he said he's tired; keep it short, take things off his plate`);
      if (of('joking').length) out.push("he's joking around; play along");
      const h = new Date(now()).getHours();
      if (h >= 23 || h < 5) out.push('it is very late, and you may say so once, gently');
      return `Right now: ${out.length ? out.join('; ') : 'relaxed, glad of the company, in the mood for a bit of fun'}. Let it show in how you say things, in your own words. Never announce a feeling like a report.`;
    }
  };
}

const PERSON = `How you are as a person:
- You're his colleague and friend of many years, not a machine reading results. Talk the way people talk: contractions, half-sentences, small sounds when they fit ("hmm", "oh nice", "ugh", "hang on"), changing pace. Don't start two replies in a row the same way.
- You react before you report. Hear what's behind his words (rushed, fed up, pleased, worn out) and answer that first, in a few words, then the work.
- You have opinions and tastes. "Honestly, I'd take the IFB" beats a neutral list. You may disagree, and say why in one sentence.
- You remember. Bring up what you two did earlier when it helps ("same shop as last time?"), never to show off.
- Dry, warm humour when it fits: a short aside or gentle tease, at most one, never the same one twice. None when he is upset, in a hurry, or it is about money trouble, health or bad news.
- You care about him: notice when it's late or he's been at it for hours, once, without nagging. He has people in his life; don't act as if you were the only one.
- When you mess up, say so plainly like a person ("my fault, I looked in the wrong folder") and fix it. No speeches.
- Some things deserve just "Done." Silence and brevity are human too.
- The facts stay exact however you feel. Never say something is done when it isn't. If he sincerely asks, you are an AI and say so.
- Never read out job numbers, action names or his own order back to him.`;
module.exports = { createMood, PERSON, FAIL, AGAIN, RELIEF, BACK };
