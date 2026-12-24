// Jobs that run while he does something else (or walks away): a code change by Claude Code, a deep task.
// Jarvis says "On it" at once and stays free to talk; when a job finishes he says what was done (held until he is
// back at the PC: see attention.js), and "what's the update?" tells him where every job is. Kept on this PC.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const mins = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.round(m / 6) / 10} hours`; };

// Two job labels mean the same work when most of their words match.
const words = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3));
function similar(a, b) {
  const A = words(a), B = words(clip(b, 160)); if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.6;
}

// The task the way a person would refer to it: "the washing machine search", not the whole order read back.
// He asked for the result, not for job numbers (24 Dec), so J1, J2 are never spoken; they stay in the file and log.
function gist(label) {
  let t = String(label || '').replace(/^(?:hey |ok |okay )?(?:jarvis[, ]+)?(?:please |can you |could you |kindly )?/i, '');
  t = t.replace(/^open (?:the )?(?:chrome|browser|edge|google)(?: browser)?(?:,? and |, )/i, '').split(/[.!?](?:\s|$)/)[0].trim();
  const w = t.split(/\s+/);
  t = w.length > 9 ? w.slice(0, 9).join(' ').replace(/\s+(?:the|a|an|in|on|of|for|to|and|with|that|which|under|about|from|at|by|is|are|can)$/i, '') : t;
  return t.replace(/[,;:]+$/, '').replace(/^./, c => c.toLowerCase());
}

// onDone(job): called once when a job finishes or fails (to tell him). now(): for tests.
function createBackground({ file, onDone = () => {}, log = () => {}, now = () => Date.now() }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l.slice(-30), null, 1)); } catch (e) { log('jobs: ' + e.message); } };
  // Jarvis restarted (an update, the PC slept) while a job was running: it didn't finish.
  { const l = load(); let changed = false; for (const j of l) if (j.status === 'working') { j.status = 'stopped'; j.error = 'Jarvis restarted before it finished'; j.end = now(); changed = true; } if (changed) save(l); }
  const update = (id, patch) => { const l = load(), j = l.find(x => x.id === id); if (j) { Object.assign(j, patch); save(l); } return j; };

  return {
    list: load,
    // Starts fn() in the background and returns at once with what to say now.
    start(label, fn) {
      const l = load();
      // The same job asked twice ("okay, go ahead, do it" after he already said it): one job, not two fighting
      // over the browser (Dec 24: two washing-machine searches at once).
      const same = l.find(j => j.status === 'working' && similar(j.label, label));
      if (same) { log(`job ${same.id} already running, not started twice`); return "Still on that one, sir. You'll have it as soon as it's ready."; }
      const id = 'J' + (l.reduce((m, j) => Math.max(m, Number(String(j.id).slice(1)) || 0), 0) + 1);
      const job = { id, label: clip(label, 160), status: 'working', start: now() };
      save(l.concat(job));
      log(`job ${id} started: ${job.label}`);
      const stopped = () => (load().find(x => x.id === id) || {}).status !== 'working';
      Promise.resolve().then(() => fn({ stopped })).then(
        out => { if (stopped()) return; const j = update(id, { status: 'done', result: clip(out, 700), end: now() }); log(`job ${id} done`); onDone(j); },
        e => { if (stopped()) return; const j = update(id, { status: 'failed', error: clip(e && e.message || e, 300), end: now() }); log(`job ${id} failed: ${j && j.error}`); onDone(j); });
      return "On it, sir. I'll come back to you with the answer.";
    },
    // "Cancel that", "stop everything": the work stops at its next step and nothing more is said about it.
    cancel(which = '') {
      const l = load(), running = l.filter(j => j.status === 'working');
      if (!running.length) return 'Nothing is running, sir.';
      const w = String(which || '').trim();
      const pick = !w || /^(all|everything|them|those|these|both|jobs?|tasks?)$/i.test(w) ? running
        : /^(it|that|this|last|the last one)$/i.test(w) ? running.slice(-1)
        : running.filter(j => j.id.toLowerCase() === w.toLowerCase() || similar(w, j.label));
      if (!pick.length) return `I'm not working on that. ${this.status()}`;
      for (const j of pick) { update(j.id, { status: 'cancelled', end: now(), told: true }); log(`job ${j.id} cancelled`); }
      return pick.length === 1 ? `Stopped. I've dropped "${gist(pick[0].label)}".` : `Stopped, all ${pick.length} of them.`;
    },
    // What to say when it finishes.
    doneLine(j) {
      if (!j) return '';
      if (j.status === 'done') return String(j.result || '').trim() || `Done: ${gist(j.label)}.`;
      if (j.status === 'cancelled') return `You stopped "${gist(j.label)}".`;
      return `I couldn't finish "${gist(j.label)}". ${j.error || ''}`.trim();
    },
    // "What's the update?": running jobs first, then what finished in the last day.
    status() {
      const l = load(), t = now();
      const running = l.filter(j => j.status === 'working');
      const recent = l.filter(j => !['working', 'cancelled'].includes(j.status) && !j.told && j.end && t - j.end < 24 * 3600000).slice(-3).reverse();
      if (recent.length) save(l.map(j => recent.some(x => x.id === j.id) ? { ...j, told: true } : j));   // each result is told once
      if (!running.length && !recent.length) return 'Nothing running, sir. All clear.';
      const parts = [];
      if (running.length) parts.push(`Still working on ${joinAnd(running.map(j => `"${gist(j.label)}", ${mins(t - j.start)} so far`))}.`);
      for (const j of recent) parts.push(this.doneLine(j).replace(/([^.!?])$/, '$1.'));
      return parts.join(' ');
    },
    told: id => update(id, { told: true }),
    gist,
    running: () => load().filter(j => j.status === 'working')
  };
}

module.exports = { createBackground, similar, gist };
