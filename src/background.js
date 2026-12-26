// Jobs that run while he does something else (or walks away): a code change by Claude Code, a deep task.
// Jarvis says "On it" at once and stays free to talk; when a job finishes he says what was done (held until he is
// back at the PC: see attention.js), and "what's the update?" tells him where every job is. Kept on this PC.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const mins = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.round(m / 6) / 10} hours`; };

// Spoken like a person: no job numbers, no reading his task back, not the same words every time (he asked, Dec 24).
// The numbers stay in the list on screen and in "what's the update".
const pick = (list, n = Date.now()) => list[Math.abs(Math.floor(n / 997)) % list.length];
const STARTS = ['Sure, sir, on it.', 'Okay, give me a few minutes.', 'Got it, sir. I\'ll come back to you.', 'Okay, working on it.', 'Leave it with me, sir.'];
const AGAIN = ['Mm-hm, already on it, sir.', 'Still working on that one, sir.', 'Yep, that\'s running. I\'ll tell you.'];
const DONE = ['Done, sir.', 'Okay, sir, finished.', 'Got it done, sir.', 'All done.'];
// A few words that name the job when he hears it: "the washing machine search", not the whole instruction.
function short(label) {
  let t = String(label || '').replace(/\b(vijay )?sir\b/gi, '').replace(/\s+/g, ' ').trim()
    .replace(/^(please |can you |could you |jarvis,? )+/i, '').replace(/^from the meeting "[^"]*":\s*/i, '')
    .replace(/^(open|go to|go through|use|in) (google )?(chrome|the browser|edge|google)( and| to)?\s+/i, '');
  const found = /^(find|search for|search|look for|look up|get|check|research)\b/i.test(t);
  t = t.replace(/^(find|search for|search|look for|look up|get|check|research)( me)?( for)?\s+/i, '');
  t = t.split(/\s+(?:that|which|where|so that|and tell|and give|then)\s+/i)[0];
  t = clip(t.split(' ').slice(0, 9).join(' '), 70).replace(/[,.;:]+$/, '').replace(/^the /i, '');
  return found ? 'the ' + t : 'the job to ' + t.replace(/^./, c => c.toLowerCase());
}

// Two job labels mean the same work when most of their words match.
const words = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3));
function similar(a, b) {
  const A = words(a), B = words(clip(b, 160)); if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.6;
}

// onDone(job): called once when a job finishes or fails (to tell him). now(): for tests.
function createBackground({ file, onDone = () => {}, log = () => {}, now = () => Date.now() }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l.slice(-30), null, 1)); } catch (e) { log('jobs: ' + e.message); } };
  // Jarvis restarted (an update, the PC slept) while a job was running: it didn't finish.
  { const l = load(); let changed = false; for (const j of l) if (j.status === 'working' && j.resume && (j.tries || 0) < 5 && now() - j.start < 7 * 86400000) { j.status = 'paused'; changed = true; } else if (j.status === 'working') { j.status = 'stopped'; j.error = 'Jarvis restarted before it finished'; j.end = now(); changed = true; } if (changed) save(l); }
  const update = (id, patch) => { const l = load(), j = l.find(x => x.id === id); if (j) { Object.assign(j, patch); save(l); } return j; };

  const launch = (id, fn) => {
    const stopped = () => (load().find(x => x.id === id) || {}).status !== 'working';
    // note(steps): how far it got, kept on the PC, so a restart or an update carries on instead of starting over.
    const note = steps => { const j = load().find(x => x.id === id); if (j && j.resume) update(id, { resume: { ...j.resume, steps } }); };
    Promise.resolve().then(() => fn({ stopped, note })).then(
      out => { if (stopped()) return; const j = update(id, { status: 'done', result: clip(out, 700), end: now(), resume: undefined }); log(`job ${id} done`); onDone(j); },
      e => { if (stopped()) return; const j = update(id, { status: 'failed', error: clip(e && e.message || e, 300), end: now(), resume: undefined }); log(`job ${id} failed: ${j && j.error}`); onDone(j); });
  };
  return {
    // After a restart: jobs that were in the middle go on from their last step.
    resume(make) {
      const l = load().filter(j => j.status === 'paused');
      for (const j of l) { update(j.id, { status: 'working', tries: (j.tries || 0) + 1 }); log(`job ${j.id} goes on after the restart (${((j.resume || {}).steps || []).length} steps done)`); launch(j.id, make(j.resume)); }
      return l.length;
    },
    list: load,
    // Starts fn() in the background and returns at once with what to say now.
    start(label, fn, { resume = null } = {}) {
      const l = load();
      // The same job asked twice ("okay, go ahead, do it" after he already said it): one job, not two fighting
      // over the browser (Dec 24: two washing-machine searches at once).
      const same = l.find(j => j.status === 'working' && similar(j.label, label));
      if (same) { log(`job ${same.id} already running, not started twice`); return pick(AGAIN, now()); }
      const id = 'J' + (l.reduce((m, j) => Math.max(m, Number(String(j.id).slice(1)) || 0), 0) + 1);
      const job = { id, label: clip(label, 160), status: 'working', start: now(), ...(resume ? { resume } : {}) };
      save(l.concat(job));
      log(`job ${id} started: ${job.label}`);
      launch(id, fn);
      return pick(STARTS, now());
    },
    // "Cancel that", "stop everything": the work stops at its next step and nothing more is said about it.
    cancel(which = '') {
      const l = load(), running = l.filter(j => j.status === 'working');
      if (!running.length) return 'Nothing is running, sir.';
      const w = String(which || '').trim();
      const those = !w || /^(all|everything|them|those|these|both|jobs?|tasks?)$/i.test(w) ? running
        : /^(it|that|this|last|the last one)$/i.test(w) ? running.slice(-1)
        : running.filter(j => j.id.toLowerCase() === w.toLowerCase() || similar(w, j.label));
      if (!those.length) return `I'm not working on that. ${this.status()}`;
      for (const j of those) { update(j.id, { status: 'cancelled', end: now(), told: true }); log(`job ${j.id} cancelled`); }
      return those.length === 1 ? `Stopped. I've dropped ${short(those[0].label)}.` : `Stopped, all ${those.length} of them.`;
    },
    // What to say when it finishes.
    doneLine(j) {
      if (!j) return '';
      const took = j.end && j.start ? ` (took ${mins(j.end - j.start)})` : '';
      if (j.status === 'done') return j.result ? String(j.result).trim() : `${pick(DONE, j.end || now())} That was ${short(j.label)}.`;
      return `Sorry, sir, I couldn't finish ${short(j.label)}. ${j.error || ''}`.trim();
    },
    // "What's the update?": running jobs first, then what finished in the last day.
    status() {
      const l = load(), t = now();
      const running = l.filter(j => j.status === 'working');
      const recent = l.filter(j => !['working', 'cancelled'].includes(j.status) && !j.told && j.end && t - j.end < 24 * 3600000).slice(-3).reverse();
      if (recent.length) save(l.map(j => recent.some(x => x.id === j.id) ? { ...j, told: true } : j));   // each result is told once
      if (!running.length && !recent.length) return 'Nothing running, sir. All clear.';
      const parts = [];
      if (running.length) parts.push(`Still working on ${joinAnd(running.map(j => `${short(j.label)} (${mins(t - j.start)} so far)`))}.`);
      for (const j of recent) parts.push((j.status === 'done' ? `Finished ${short(j.label)}: ${j.result || 'done'}` : this.doneLine(j)).replace(/([^.!?])$/, '$1.'));
      return parts.join(' ');
    },
    told: id => update(id, { told: true }),
    running: () => load().filter(j => j.status === 'working')
  };
}

const isStart = t => STARTS.includes(String(t || '').trim());
module.exports = { isStart, createBackground, similar, short, STARTS, AGAIN };
