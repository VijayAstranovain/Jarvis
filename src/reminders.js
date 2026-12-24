// Reminders: kept on this PC, so a restart or an update never loses one (they used to live only in memory), and
// spoken when Jarvis is free to talk, not in the middle of another sentence that cuts them off (24 Dec: only the
// pop-up came). file: where they are kept. show(r): the card, at once. speak(r): resolves true once it was said.
const fs = require('fs');
const path = require('path');

function createReminders({ file, show = () => {}, speak = async () => true, log = () => {}, now = () => Date.now(), later = setTimeout, retryMs = 3000, maxTries = 100 }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); } catch (e) { log('reminders: ' + e.message); } };
  const drop = id => save(load().filter(r => r.id !== id));
  async function say(r, tries = 0) {
    let done = false;
    try { done = await speak(r); } catch (e) { log('reminder: ' + e.message); }
    if (done || tries >= maxTries) { if (!done) log('reminder shown but never said: ' + r.text); return drop(r.id); }
    later(() => say(r, tries + 1), retryMs);
  }
  function fire(r) { log('reminder: ' + r.text); show(r); return say(r); }
  // setTimeout can't wait longer than about 24 days: long ones are looked at again on the way.
  function arm(r) { const wait = r.at - now(); if (wait > 2e9) return later(() => arm(r), 2e9); later(() => { if (load().some(x => x.id === r.id)) fire(r); }, Math.max(0, wait)); }
  return {
    add(minutes, text) {
      const m = Math.max(1, Number(minutes) || 1);
      const r = { id: 'R' + now().toString(36) + Math.random().toString(36).slice(2, 5), at: now() + m * 60000, text: String(text || 'Reminder').slice(0, 300) };
      save(load().concat(r)); arm(r); return r;
    },
    // After a restart: the ones still to come are set again; ones that came due meanwhile are told now, as late.
    restore() { const l = load(); for (const r of l) arm(r.at < now() - 60000 ? Object.assign(r, { late: true }) : r); return l.length; },
    list: () => load().sort((a, b) => a.at - b.at)
  };
}
module.exports = { createReminders };
