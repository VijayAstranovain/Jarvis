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
      if (same) { log(`job ${same.id} already running, not started twice`); return `Already on it, sir: ${same.id}, ${same.label}. I'll tell you when it's done.`; }
      const id = 'J' + (l.reduce((m, j) => Math.max(m, Number(String(j.id).slice(1)) || 0), 0) + 1);
      const job = { id, label: clip(label, 160), status: 'working', start: now() };
      save(l.concat(job));
      log(`job ${id} started: ${job.label}`);
      Promise.resolve().then(fn).then(
        out => { const j = update(id, { status: 'done', result: clip(out, 700), end: now() }); log(`job ${id} done`); onDone(j); },
        e => { const j = update(id, { status: 'failed', error: clip(e && e.message || e, 300), end: now() }); log(`job ${id} failed: ${j && j.error}`); onDone(j); });
      return `On it, sir. ${id}: ${job.label}. I'll work on it in the background and tell you when it's done.`;
    },
    // What to say when it finishes.
    doneLine(j) {
      if (!j) return '';
      const took = j.end && j.start ? ` (took ${mins(j.end - j.start)})` : '';
      return j.status === 'done' ? `${j.id} is done${took}: ${j.label}. ${j.result || ''}`.trim()
        : `${j.id} didn't finish${took}: ${j.label}. ${j.error || ''}`.trim();
    },
    // "What's the update?": running jobs first, then what finished in the last day.
    status() {
      const l = load(), t = now();
      const running = l.filter(j => j.status === 'working');
      const recent = l.filter(j => j.status !== 'working' && j.end && t - j.end < 24 * 3600000).slice(-3).reverse();
      if (!running.length && !recent.length) return 'No background jobs today, sir. Give me one any time.';
      const parts = [];
      if (running.length) parts.push(`${running.length === 1 ? 'Still working on' : running.length + ' jobs running:'} ${joinAnd(running.map(j => `${j.id}, ${j.label} (${mins(t - j.start)} so far)`))}.`);
      for (const j of recent) parts.push(this.doneLine(j).replace(/([^.!?])$/, '$1.'));
      return parts.join(' ');
    },
    running: () => load().filter(j => j.status === 'working')
  };
}

module.exports = { createBackground, similar };
