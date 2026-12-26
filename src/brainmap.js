// His second brain as something to look at (26 Dec): everything Jarvis knows as a slowly turning cloud of points.
// "Show me your memory", "pull up everything about RankPulse": the ones that match light up and come closer.
// Built from what is already on this PC; the page has no internet and nothing leaves.
const fs = require('fs');
const path = require('path');
const { tokens } = require('./life');
const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Notes, meeting notes and designs he and Jarvis made: names, and the first lines of text files.
function readFolder(dir, kind, { max = 250 } = {}) {
  const out = []; const walk = (d, depth) => {
    let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of l) { if (out.length >= max) return; const p = path.join(d, e.name); if (e.isDirectory()) { if (depth < 2) walk(p, depth + 1); continue; } if (e.name.startsWith('.')) continue;
      let text = ''; if (/\.(md|txt)$/i.test(e.name)) { try { const h = fs.openSync(p, 'r'), b = Buffer.alloc(1500), n = fs.readSync(h, b, 0, 1500, 0); fs.closeSync(h); text = b.toString('utf8', 0, n); } catch {} }
      out.push({ kind, label: clip(e.name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]+/g, ' '), 70), text: clip(text, 600), path: p }); }
  }; walk(dir, 0); return out;
}
// Points with a word in common are joined; words everything shares join nothing.
function build(items, { max = 900 } = {}) {
  const nodes = items.filter(i => i && i.label).slice(-max).map((n, id) => ({ id, kind: n.kind, label: clip(n.label, 90), text: clip(n.text || '', 600), path: n.path || '' }));
  const idx = new Map(); nodes.forEach(n => new Set(tokens(`${n.label} ${n.text}`)).forEach(w => { if (w.length > 2) { if (!idx.has(w)) idx.set(w, []); idx.get(w).push(n.id); } }));
  const w2 = new Map(); for (const ids of idx.values()) { if (ids.length < 2 || ids.length > Math.max(16, nodes.length * 0.06)) continue; for (let i = 0; i < ids.length && i < 14; i++) for (let j = i + 1; j < ids.length && j < 14; j++) { const k = ids[i] + '-' + ids[j]; w2.set(k, (w2.get(k) || 0) + 1 / ids.length); } }
  const deg = {}, links = []; for (const [k] of [...w2].sort((a, b) => b[1] - a[1])) { const [a, b] = k.split('-').map(Number); if ((deg[a] || 0) >= 5 || (deg[b] || 0) >= 5) continue; deg[a] = (deg[a] || 0) + 1; deg[b] = (deg[b] || 0) + 1; links.push([a, b]); if (links.length > 2200) break; }
  return { nodes, links };
}
function matches(map, about) {
  const q = tokens(about); if (!q.length) return [];
  const s = map.nodes.map(n => { const T = tokens(`${n.label} ${n.text}`), L = new Set(tokens(n.label)); return { id: n.id, s: q.filter(w => T.some(t => t === w || (w.length > 3 && t.startsWith(w)))).length * 2 + q.filter(w => L.has(w)).length }; }).filter(x => x.s >= Math.max(2, q.length));
  return s.sort((a, b) => b.s - a.s).slice(0, 40).map(x => x.id);
}
module.exports = { readFolder, build, matches };
