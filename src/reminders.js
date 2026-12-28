// Reminders: kept on this PC, so a restart or an update never loses one (they used to live only in memory), and
// spoken when Jarvis is free to talk, not in the middle of another sentence that cuts them off (24 Dec: only the
// pop-up came). file: where they are kept. show(r): the card, at once. speak(r): resolves true once it was said.
const fs = require('fs');
const path = require('path');

// "08:30" and how it repeats -> the next time. No time given: a repeating one keeps the time of day it was set at.
function nextAt(at, repeat, from) {
  // "2026-12-28 09:00" for another day, "09:00" for the next time the clock says so.
  const dm = String(at || '').match(/^(\d{4})-(\d{2})-(\d{2})/), day = dm ? dm.slice(1).map(Number) : null; at = String(at || '').replace(/^\d{4}-\d{2}-\d{2}[T ]*/, '');
  const m = String(at || '').match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i); const d = new Date(from);
  if (m) { let h = Number(m[1]); if (/pm/i.test(m[3] || '') && h < 12) h += 12; if (/am/i.test(m[3] || '') && h === 12) h = 0; if (h > 23 || Number(m[2]) > 59) throw new Error('What time, sir?'); d.setHours(h, Number(m[2]), 0, 0); }
  if (day) { d.setFullYear(day[0], day[1] - 1, day[2]); if (!m) d.setHours(9, 0, 0, 0); if (d.getTime() <= from - 60000 && !repeat) throw new Error('That time has already passed, sir. When should it be?'); }
  if (d.getTime() <= from) d.setDate(d.getDate() + (m ? 1 : repeat === 'weekly' ? 7 : 1));
  if (repeat === 'weekdays') while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.getTime();
}
const following = (r, now) => { let t = r.at; const d = new Date(t); do { d.setDate(d.getDate() + (r.repeat === 'weekly' ? 7 : 1)); t = d.getTime(); } while (t <= now || (r.repeat === 'weekdays' && [0, 6].includes(d.getDay()))); return t; };
const REPEAT = r => /^(daily|weekdays|weekly)$/.test(String(r || '').toLowerCase()) ? String(r).toLowerCase() : '';

function createReminders({ file, show = () => {}, speak = async () => true, log = () => {}, now = () => Date.now(), later = setTimeout, retryMs = 3000, maxTries = 100 }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); } catch (e) { log('reminders: ' + e.message); } };
  // Said: gone, or set again for its next time.
  const drop = id => { const l = load(), r = l.find(x => x.id === id); if (!r) return; if (!r.repeat) return save(l.filter(x => x.id !== id)); const n = { ...r, at: following(r, now()) }; delete n.late; save(l.filter(x => x.id !== id).concat(n)); arm(n); };
  async function say(r, tries = 0) {
    let done = false;
    try { done = await speak(r); } catch (e) { log('reminder: ' + e.message); }
    if (done || tries >= maxTries) { if (!done) log('reminder shown but never said: ' + r.text); return drop(r.id); }
    later(() => say(r, tries + 1), retryMs);
  }
  function fire(r) { log('reminder: ' + r.text); show(r); return say(r); }
  // setTimeout can't wait longer than about 24 days: long ones are looked at again on the way.
  function arm(r) { const wait = r.at - now(); if (wait > 2e9) return later(() => arm(r), 2e9); later(() => { if (load().some(x => x.id === r.id && x.at === r.at)) fire(r); }, Math.max(0, wait)); }
  return {
    add(minutes, text, { at = '', repeat = '', do: todo = '' } = {}) {
      repeat = REPEAT(repeat);
      const m = Math.max(1, Number(minutes) || 1);
      const r = { id: 'R' + now().toString(36) + Math.random().toString(36).slice(2, 5), at: at ? nextAt(at, repeat, now()) : repeat && !(Number(minutes) > 1) ? nextAt('', repeat, now()) : now() + m * 60000, text: String(text || 'Reminder').slice(0, 300), ...(todo ? { do: String(todo).slice(0, 1500) } : {}), ...(repeat ? { repeat } : {}) };
      save(load().concat(r)); arm(r); return r;
    },
    // After a restart: the ones still to come are set again; ones that came due meanwhile are told now, as late.
    restore() { const l = load(); for (const r of l) arm(r.at < now() - 60000 ? Object.assign(r, { late: true }) : r); return l.length; },
    // The same order said again with a correction ("no, Nikams with a K") takes the place of the first one.
    same(todo, at) { const w = s => new Set(String(s || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []), n = w(todo); return load().filter(r => r.do && Math.abs(r.at - at) < 10 * 60000 && [...w(r.do)].filter(x => n.has(x)).length / Math.max(1, Math.min(n.size, w(r.do).size)) >= 0.6); },
    remove(id) { save(load().filter(r => r.id !== id)); },
    cancel(which) { const l = load(), w = String(which || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 2 && !/^(the|reminder|about|for)$/.test(x)), out = /^\s*(all|every ?thing|all of them)\s*$/i.test(which) ? l : w.length ? l.filter(r => w.every(x => r.text.toLowerCase().includes(x))) : []; save(l.filter(r => !out.includes(r))); return out; },
    list: () => load().sort((a, b) => a.at - b.at)
  };
}
module.exports = { createReminders, nextAt };
