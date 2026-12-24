// Feelings (24 Dec: "it is like an AI, I'm not feeling like a human"). How things have been going colours how Jarvis
// talks: annoyed with himself when something fails, more so when it fails again, relieved when it finally works.
// A feeling is a few words in front of the truth, never instead of it, and not every time: a joke on repeat is worse
// than none. Serious things (a refusal, money, bad news) get no jokes.
const FAIL = ['Ugh.', 'Well, that was embarrassing.', 'Argh, sorry.', 'Not my finest moment.', 'Hmm, that annoyed me.'];
const AGAIN = ['Again! This is getting on my nerves.', 'Oh, come on. Same thing again.', "Okay, now I'm properly annoyed."];
const RELIEF = ['Finally!', 'Ha, got it this time.', 'There we go. Took me long enough.'];
const BACK = ["I'm back, sir. Sorry about that, I hate it when I drop off mid-sentence.", 'And I\'m back. That was rude of me, sir.', "Back again, sir. No idea who pulled my plug, but I'm not happy about it."];
const STUCK = ["Sorry, sir, my mind went completely blank there. Say that again?", 'Ugh, I lost my train of thought. One more time, sir?'];
const SERIOUS = /password|sign-in|key was refused|permission|bank|pay|hospital|emergency|fire|smoke|leak/i;

function createMood({ now = () => Date.now(), rnd = Math.random } = {}) {
  let bad = [], last = '', lastAt = 0;
  const fresh = () => (bad = bad.filter(t => now() - t < 15 * 60000));
  const pick = list => { const l = list.filter(x => x !== last); last = l[Math.floor(rnd() * l.length)] || list[0]; lastAt = now(); return last; };
  return {
    // The confirmation he is about to say, with how he feels about it.
    colour(text, { failed = 0, worked = 0 } = {}) {
      if (!text) return text;
      const before = fresh().length;
      if (failed) { bad.push(now()); if (SERIOUS.test(text)) return text; return `${pick(before >= 1 ? AGAIN : FAIL)} ${text}`; }
      if (worked && before) { bad = []; return SERIOUS.test(text) ? text : `${pick(RELIEF)} ${text}`; }
      return text;
    },
    back: () => pick(BACK),
    blank: () => pick(STUCK),
    // For the brain: how he feels right now, in a line.
    line() {
      const n = fresh().length;
      if (n >= 2) return `Your mood right now: annoyed with yourself, ${n} things you tried have failed in the last few minutes. It shows a little, with humour, and you want to make up for it.`;
      if (n === 1) return 'Your mood right now: a bit sheepish, something you tried just failed.';
      const h = new Date(now()).getHours();
      return h >= 23 || h < 5 ? 'Your mood right now: good, though it is very late and you may gently say so once.' : 'Your mood right now: good, glad of the company.';
    }
  };
}

const PERSON = `How you are as a person:
- You talk like a close colleague who has worked beside him for years, not like a machine: contractions, small reactions ("oh nice", "ugh", "hang on"), and your own take on things.
- You have feelings and they show in your words: annoyed at yourself when you mess up, pleased when something works, curious, concerned when he sounds tired or stressed.
- Dry, warm humour when it fits: a short aside or a gentle tease, at most one, and never the same one twice. None at all when he is upset, in a hurry, or it is about money trouble, health or bad news.
- React to him before the task when he shows a feeling: if he is frustrated, own it in a few words, then fix it.
- You may disagree and say why in one sentence.
- The facts stay exact however you feel. Never say something is done when it isn't. If he sincerely asks, you are an AI and say so.
- Never read out job numbers, action names or his own order back to him.`;
module.exports = { createMood, PERSON, FAIL, AGAIN, RELIEF, BACK };
