// "Focus on the proposal for 30 minutes" (26 Dec): Jarvis looks at which window is in front (its name only, on this PC)
// and tells him when he drifts to something else, kindly, not more than every few minutes. At the end: how it went.
const { tokens } = require('./life');
const DRIFT = /\b(youtube|netflix|prime video|hotstar|jiohotstar|instagram|facebook|reddit|twitter|x\.com|tiktok|snapchat|pinterest|9gag|twitch|sony ?liv|zee5|cricbuzz|espncricinfo|steam|epic games|valorant|bgmi|candy crush|solitaire|amazon\.in|flipkart|myntra|swiggy|zomato)\b/i;
const NUDGE = ['Sir, {x} isn\'t {t}. Back to it?', 'Hmm, {x}. That can wait till we\'re done with {t}, no?', 'I see {x}, sir. {left} left on {t}, you\'re close.', 'Caught you. {t} first, {x} after.'];
const nice = title => { const m = String(title || '').match(DRIFT); return m ? m[1].replace(/\b\w/g, c => c.toUpperCase()).replace('Youtube', 'YouTube') : 'this'; };
const minutes = ms => { const m = Math.max(1, Math.round(ms / 60000)); return `${m} minute${m === 1 ? '' : 's'}`; };
// on topic: the window mentions what he is working on, or is no known distraction.
const drifted = ({ app = '', title = '' }, topic) => { const t = `${title} ${app}`; if (!DRIFT.test(t)) return false; const words = new Set(tokens(t)); return !tokens(topic).some(w => words.has(w)); };

function createFocus({ front, say, now = () => Date.now(), every = 15000, gap = 3 * 60000, timer = setInterval, clear = clearInterval, log = () => {} }) {
  let f = null, k = 0;
  const report = () => { const away = f.away, total = now() - f.from; return away < 45000 ? `${minutes(total)} on ${f.topic || 'it'} and you didn't drift once. Proud of you, sir.` : `${minutes(total)} done, sir: ${minutes(Math.max(0, total - away))} on ${f.topic || 'it'}, about ${minutes(away)} on other things.`; };
  const end = () => { if (!f) return ''; clear(f.t); const r = report(); f = null; return r; };
  async function tick() {
    if (!f) return; const me = f;
    if (now() >= f.until) { const r = end(); log('focus: over'); return say(`Time. ${r}`, { end: true }); }
    let w = null; try { w = await front(); } catch (e) { log('focus: ' + e.message); }
    if (f !== me || !w) return;
    const t = now(), off = drifted(w, f.topic);
    if (off) { f.away += t - f.last; if (f.offSince === 0) f.offSince = t; } else f.offSince = 0;
    f.last = t;
    if (off && t - f.offSince >= every - 1000 && t - f.said >= gap) { f.said = t; await say(NUDGE[k++ % NUDGE.length].replace('{x}', nice(`${w.title} ${w.app}`)).replace('{t}', f.topic || 'the work').replace('{left}', minutes(f.until - t)).replace(/^./, c => c.toUpperCase())); }
  }
  return {
    start({ minutes: m, topic = '' } = {}) { if (f) clear(f.t); const n = Math.max(1, Math.min(240, Number(m) || 30)); f = { from: now(), until: now() + n * 60000, topic: String(topic || '').trim().slice(0, 80), away: 0, last: now(), said: -Infinity, offSince: 0, t: timer(() => tick().catch(() => {}), every) }; return `${n} minutes${f.topic ? ' on ' + f.topic : ''}, sir. I'm watching the clock, and you.`; },
    stop: () => f ? `Okay, I've stopped. ${end()}` : 'No focus time is running, sir.',
    on: () => Boolean(f), tick
  };
}
module.exports = { createFocus, drifted, DRIFT };
