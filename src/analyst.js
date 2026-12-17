// Data analyst (#32): reads his sheets and reports, answers questions about them, makes charts.
// - "Open my sales sheet" (an Excel or CSV file in his folders, D2 from the file clerk, the GST sheet, or a Google
//   Sheet shared by link), then "total sales by client", "which month was best", "average order value in November",
//   "how many orders are unpaid", "chart sales by month".
// - The brain never does the sums. It only turns his question into a small plan (sum of Amount by Client, only
//   Status = Paid …); Jarvis works the numbers out from every row of the sheet, so they are exact.
// - Charts are drawn on the PC and saved as pictures in Documents\Jarvis\charts (C1, C2 …). Reads only: his
//   files are never changed.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MAX_ROWS = 50000;
const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---- reading files -----------------------------------------------------------
// CSV with commas, semicolons or tabs; quoted cells with commas and line breaks inside.
function parseCSV(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; if (rows.length > MAX_ROWS) break; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// The files inside an .xlsx (a zip). Only what is asked for is unpacked.
function unzip(buf, want) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That file isn't a real Excel file.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extra + comment;
    if (!want(name)) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    out[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null;
  }
  return out;
}
const xmlText = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const attr = (s, k) => (String(s).match(new RegExp(`\\b${k}="([^"]*)"`)) || [])[1];
const DATE_FMT_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const serialDate = n => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)); return d.toISOString().slice(0, n % 1 ? 16 : 10).replace('T', ' '); };

// An .xlsx -> { sheets: names, name: the sheet read, rows }. Dates come out as 2026-11-30.
function readXlsx(buf, wantSheet = '') {
  const files = unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const wb = String(files['xl/workbook.xml'] || '');
  const rels = String(files['xl/_rels/workbook.xml.rels'] || '');
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => ({ name: xmlText(attr(m[0], 'name')), rid: attr(m[0], 'r:id') }));
  if (!sheets.length) throw new Error("That Excel file has no sheets I can read.");
  const w = String(wantSheet || '').trim().toLowerCase();
  const pick = (w && (sheets.find(s => s.name.toLowerCase() === w) || sheets.find(s => s.name.toLowerCase().includes(w)))) || sheets[0];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(r => attr(r, 'Id') === pick.rid);
  const target = rel ? attr(rel, 'Target').replace(/^\/?(xl\/)?/, 'xl/') : 'xl/worksheets/sheet1.xml';
  const xml = String(files[target] || '');
  const shared = [...String(files['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => xmlText(t[1])).join(''));
  // Which cell styles are dates.
  const styles = String(files['xl/styles.xml'] || '');
  const custom = {}; for (const m of styles.matchAll(/<numFmt\b[^>]*>/g)) custom[+attr(m[0], 'numFmtId')] = attr(m[0], 'formatCode') || '';
  const xfs = ((styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/) || [])[1] || '').match(/<xf\b[^>]*>/g) || [];
  const isDate = xfs.map(x => { const id = +attr(x, 'numFmtId'); return DATE_FMT_IDS.has(id) || (custom[id] && /[dy]/i.test(custom[id].replace(/"[^"]*"|\[[^\]]*\]/g, ''))); });
  const rows = [];
  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const r = +(attr(rm[1] || rm[3] || '', 'r')) || rows.length + 1;
    const row = [];
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1], body = cm[2] || '';
      const ref = attr(a, 'r') || '';
      const col = ref ? ref.replace(/\d+/g, '').split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
      const t = attr(a, 't'), v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = '';
      if (t === 's') val = shared[+v] ?? '';
      else if (t === 'inlineStr') val = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => xmlText(x[1])).join('');
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      else if (t === 'str' || t === 'e') val = xmlText(v);
      else if (v != null) { const n = Number(v); val = isDate[+attr(a, 's')] && n > 0 && n < 2958466 ? serialDate(n) : n; }
      row[col] = val;
    }
    rows[r - 1] = Array.from(row, x => x ?? '');
    if (rows.length > MAX_ROWS) break;
  }
  return { sheets: sheets.map(s => s.name), name: pick.name, rows: Array.from(rows, x => x || []) };
}

// Rows -> a table: the first row with two or more filled cells is the header.
function toTable(rows) {
  const filled = r => (r || []).filter(c => String(c ?? '').trim() !== '').length;
  const h = rows.findIndex(r => filled(r) >= 2);
  if (h < 0) throw new Error("That sheet looks empty.");
  const width = Math.max(...rows.slice(h, h + 200).map(r => (r || []).length));
  const seen = {};
  const headers = Array.from({ length: width }, (_, i) => {
    let n = String((rows[h] || [])[i] ?? '').replace(/\s+/g, ' ').trim() || `Column ${String.fromCharCode(65 + (i % 26))}`;
    if (seen[n.toLowerCase()]) n += ' ' + (++seen[n.toLowerCase()]); else seen[n.toLowerCase()] = 1;
    return n;
  });
  const body = rows.slice(h + 1).filter(r => filled(r) > 0 && !/^(grand )?total$/i.test(String((r || [])[0] ?? '').trim())).map(r => headers.map((_, i) => (r || [])[i] ?? ''));
  return { headers, rows: body };
}

// ---- values ------------------------------------------------------------------
// "₹1,20,000", "12.5%", "(1,000)", "Rs. 450/-" -> numbers. Anything else -> null.
function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').trim();
  if (!s || /^[-–—]$/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
  s = s.replace(/^\(|\)$/g, '').replace(/^-/, '').replace(/(₹|rs\.?|inr|usd|\$|€|eur|\/-)/gi, '').replace(/[,\s%]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return (neg ? -1 : 1) * Number(s);
}
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
// Dates as written in India: 30/11/2026, 30-11-2026, 30 Nov 2026, Nov 30, 2026, 2026-11-30 -> '2026-11-30'.
function date(v) {
  const s = String(v ?? '').trim();
  let m;
  const ok = (y, mo, d) => (y > 1900 && y < 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/))) return ok(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return +m[2] > 12 && +m[1] <= 12 ? ok(y, +m[1], +m[2]) : ok(y, +m[2], +m[1]); }
  if ((m = s.match(/^(\d{1,2})[ -]([a-z]{3,9})\.?[ -,]*(\d{4})$/i)) && MON[m[2].slice(0, 3).toLowerCase()]) return ok(+m[3], MON[m[2].slice(0, 3).toLowerCase()], +m[1]);
  if ((m = s.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i)) && MON[m[1].slice(0, 3).toLowerCase()]) return ok(+m[3], MON[m[1].slice(0, 3).toLowerCase()], +m[2]);
  if ((m = s.match(/^([a-z]{3,9})[ -](\d{4})$/i)) && MON[m[1].slice(0, 3).toLowerCase()]) return ok(+m[2], MON[m[1].slice(0, 3).toLowerCase()], 1);
  return null;
}
// What kind each column is: number, date or text (80% of its filled cells decide).
function columns(t) {
  return t.headers.map((name, i) => {
    const vals = t.rows.map(r => r[i]).filter(v => String(v ?? '').trim() !== '');
    const n = vals.filter(v => num(v) !== null).length, d = vals.filter(v => typeof v !== 'number' && date(v)).length;
    const type = !vals.length ? 'text' : d >= vals.length * 0.8 ? 'date' : n >= vals.length * 0.8 ? 'number' : 'text';
    return { name, i, type, filled: vals.length };
  });
}
// "amount", "total sales", "Client name" -> the best matching column.
function findCol(cols, name, type) {
  const w = String(name || '').toLowerCase().trim();
  if (!w) return null;
  const pool = type ? cols.filter(c => c.type === type) : cols;
  const words = w.split(/[^a-z0-9]+/).filter(x => x.length > 1);
  return pool.find(c => c.name.toLowerCase() === w) || pool.find(c => c.name.toLowerCase().includes(w) || w.includes(c.name.toLowerCase()))
    || pool.map(c => [c, words.filter(x => c.name.toLowerCase().includes(x)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null;
}

// Indian style: 1,20,000 and at most two decimals.
const fmt = n => n == null || !Number.isFinite(n) ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: n % 1 ? 2 : 0 });
const period = (iso, p) => p === 'year' ? iso.slice(0, 4) : p === 'day' ? iso : p === 'quarter' ? `${iso.slice(0, 4)} Q${Math.ceil(+iso.slice(5, 7) / 3)}` : iso.slice(0, 7);
const periodSay = (k, p) => p === 'month' && /^\d{4}-\d{2}$/.test(k) ? `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : p === 'day' ? (([y, m, d]) => `${+d} ${MONTHS[m - 1]} ${y}`)(k.split('-').map(Number)) : k;

// ---- working it out ----------------------------------------------------------
const OPS = ['sum', 'avg', 'count', 'min', 'max', 'share', 'distinct'];
// A plan: { op, value: column, by: column, period: month|quarter|year|day, filter: [{col, is|not|has|gt|lt|from|to}], sort, limit }.
function run(table, plan = {}) {
  const cols = columns(table);
  const op = OPS.includes(plan.op) ? plan.op : plan.op === 'average' || plan.op === 'mean' ? 'avg' : plan.op === 'total' ? 'sum' : plan.value ? 'sum' : 'count';
  const valCol = plan.value ? findCol(cols, plan.value, op === 'distinct' || op === 'count' ? null : 'number') || findCol(cols, plan.value) : null;
  if (plan.value && !valCol) throw new Error(`There's no column like "${plan.value}". The columns are ${cols.map(c => c.name).join(', ')}.`);
  if (['sum', 'avg', 'min', 'max', 'share'].includes(op) && (!valCol || valCol.type !== 'number')) throw new Error(valCol ? `${valCol.name} isn't a column of numbers.` : 'Which column should I add up?');
  const byCol = plan.by ? findCol(cols, plan.by) : null;
  if (plan.by && !byCol) throw new Error(`There's no column like "${plan.by}". The columns are ${cols.map(c => c.name).join(', ')}.`);
  const per = byCol && byCol.type === 'date' ? (['day', 'month', 'quarter', 'year'].includes(plan.period) ? plan.period : 'month') : '';
  let rows = table.rows;
  const used = [];
  for (const f of (Array.isArray(plan.filter) ? plan.filter : plan.filter ? [plan.filter] : []).slice(0, 6)) {
    const c = findCol(cols, f.col);
    if (!c) throw new Error(`There's no column like "${f.col}".`);
    const val = r => c.type === 'date' ? date(r[c.i]) : c.type === 'number' ? num(r[c.i]) : String(r[c.i] ?? '').trim().toLowerCase();
    const want = x => c.type === 'date' ? (date(x) || String(x)) : c.type === 'number' ? num(x) : String(x ?? '').trim().toLowerCase();
    if (f.is != null) { const w = [].concat(f.is).map(want); rows = rows.filter(r => w.includes(val(r))); used.push(`${c.name} ${[].concat(f.is).join(' or ')}`); }
    if (f.not != null) { const w = [].concat(f.not).map(want); rows = rows.filter(r => !w.includes(val(r))); used.push(`${c.name} not ${[].concat(f.not).join(' or ')}`); }
    if (f.has != null) { const w = String(f.has).toLowerCase(); rows = rows.filter(r => String(r[c.i] ?? '').toLowerCase().includes(w)); used.push(`${c.name} with "${f.has}"`); }
    if (f.empty != null) { rows = rows.filter(r => (String(r[c.i] ?? '').trim() === '') === Boolean(f.empty)); used.push(`${c.name} ${f.empty ? 'empty' : 'filled'}`); }
    if (f.gt != null) { rows = rows.filter(r => val(r) != null && val(r) > want(f.gt)); used.push(`${c.name} over ${f.gt}`); }
    if (f.lt != null) { rows = rows.filter(r => val(r) != null && val(r) < want(f.lt)); used.push(`${c.name} under ${f.lt}`); }
    if (f.from != null) { rows = rows.filter(r => val(r) != null && val(r) >= want(f.from)); used.push(`from ${c.type === 'date' && date(f.from) ? periodSay(date(f.from), 'day') : f.from}`); }
    if (f.to != null) { const t = want(f.to); rows = rows.filter(r => val(r) != null && val(r) <= (c.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t + '\uffff' : t)); used.push(`to ${c.type === 'date' && date(f.to) ? periodSay(date(f.to), 'day') : f.to}`); }
  }
  const agg = list => {
    const v = valCol ? list.map(r => num(r[valCol.i])).filter(x => x !== null) : [];
    switch (op) {
      case 'count': return valCol ? list.filter(r => String(r[valCol.i] ?? '').trim() !== '').length : list.length;
      case 'distinct': return new Set(list.map(r => String(r[(valCol || byCol || cols[0]).i] ?? '').trim().toLowerCase()).filter(Boolean)).size;
      case 'avg': return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      case 'min': return v.length ? Math.min(...v) : null;
      case 'max': return v.length ? Math.max(...v) : null;
      default: return v.reduce((a, b) => a + b, 0);
    }
  };
  const base = { op, value: valCol ? valCol.name : '', by: byCol ? byCol.name : '', period: per, filters: used, rowsUsed: rows.length, rowsAll: table.rows.length };
  if (!byCol) {
    const out = { ...base, total: agg(rows), groups: [] };
    // "the biggest order": which row it was.
    if ((op === 'max' || op === 'min') && valCol && rows.length) {
      const r = rows.find(x => num(x[valCol.i]) === out.total);
      const label = cols.find(c => c.type === 'text' && c.i !== valCol.i), when = cols.find(c => c.type === 'date');
      out.row = [label ? r[label.i] : '', when && date(r[when.i]) ? periodSay(date(r[when.i]), 'day') : ''].filter(Boolean).join(', ');
    }
    return out;
  }
  const groups = new Map();
  for (const r of rows) {
    let k = byCol.type === 'date' ? date(r[byCol.i]) : String(r[byCol.i] ?? '').trim();
    if (!k) continue;
    if (per) k = period(k, per);
    const key = byCol.type === 'date' ? k : k.toLowerCase();
    if (!groups.has(key)) groups.set(key, { label: per ? periodSay(k, per) : k, key: k, rows: [] });
    groups.get(key).rows.push(r);
  }
  let g = [...groups.values()].map(x => ({ label: x.label, key: x.key, value: agg(x.rows), n: x.rows.length }));
  const total = op === 'share' || op === 'sum' || op === 'count' ? g.reduce((a, b) => a + (b.value || 0), 0) : agg(rows);
  if (op === 'share') g = g.map(x => ({ ...x, pct: total ? x.value / total * 100 : 0 }));
  const time = Boolean(per);
  const dir = plan.sort === 'asc' ? 1 : plan.sort === 'desc' ? -1 : time ? 0 : -1;
  if (dir) g.sort((a, b) => dir * ((a.value ?? -Infinity) - (b.value ?? -Infinity)) || a.label.localeCompare(b.label));
  else g.sort((a, b) => a.key.localeCompare(b.key));
  const limit = Math.max(1, Math.min(60, Number(plan.limit) || (time ? 60 : 12)));
  return { ...base, total, groups: g.slice(0, limit), more: Math.max(0, g.length - limit), time };
}

// The numbers -> one or two spoken sentences.
function answer(r, { question = '' } = {}) {
  const what = { sum: `Total ${r.value}`, avg: `Average ${r.value}`, count: r.value ? `Rows with ${r.value}` : 'Rows', min: `Lowest ${r.value}`, max: `Highest ${r.value}`, share: `${r.value} split`, distinct: `Different ${r.value || r.by}` }[r.op];
  const cond = r.filters.length ? ` (${r.filters.join(', ')})` : '';
  const v = x => r.op === 'count' || r.op === 'distinct' ? `${fmt(x)}` : fmt(x);
  if (!r.rowsUsed) return `No rows match${cond}.`;
  if (!r.by) {
    if (r.op === 'count') return `${fmt(r.total)} ${r.total === 1 ? 'row' : 'rows'}${cond}${r.rowsUsed !== r.rowsAll ? ` out of ${fmt(r.rowsAll)}` : ''}.`;
    return `${what}${cond}: ${v(r.total)}${r.row ? ` (${r.row})` : ''}${r.op === 'avg' ? `, over ${fmt(r.rowsUsed)} rows` : ''}.`;
  }
  const list = r.groups;
  if (!list.length) return `Nothing to group by ${r.by}${cond}.`;
  const item = x => `${x.label} ${r.op === 'share' ? Math.round(x.pct) + '%' : v(x.value)}`;
  const totalSay = ['sum', 'count'].includes(r.op) && list.length > 1 ? ` All together ${v(r.total)}.` : '';
  if (r.time && list.length > 4) {
    const best = list.reduce((a, b) => (b.value > a.value ? b : a)), worst = list.reduce((a, b) => (b.value < a.value ? b : a)), last = list[list.length - 1];
    return `${what} by ${r.period}${cond}: best ${item(best)}, lowest ${item(worst)}, latest ${item(last)}, over ${list.length} ${r.period}s.${totalSay}`;
  }
  const top = list.slice(0, 5).map(item);
  const said = top.length > 1 ? top.slice(0, -1).join(', ') + ' and ' + top[top.length - 1] : top[0];
  const rest = list.length + (r.more || 0) - top.length;
  return `${what} by ${r.time ? r.period : r.by}${cond}: ${said}${rest > 0 ? `, and ${rest} more` : ''}.${totalSay}`;
}

// ---- the brain's part: question -> plan --------------------------------------
function describeTable(t, { file = '', sheet = '', sheets = [] } = {}) {
  const cols = columns(t);
  const lines = cols.map(c => {
    const vals = t.rows.map(r => r[c.i]).filter(v => String(v ?? '').trim() !== '');
    if (c.type === 'number') { const n = vals.map(num).filter(x => x !== null); return `- ${c.name} (number): ${fmt(Math.min(...n))} to ${fmt(Math.max(...n))}`; }
    if (c.type === 'date') { const d = vals.map(date).filter(Boolean).sort(); return `- ${c.name} (date): ${d[0]} to ${d[d.length - 1]}`; }
    const uniq = [...new Set(vals.map(v => String(v).trim()))];
    return `- ${c.name} (text, ${uniq.length} different): ${uniq.slice(0, 8).map(v => `"${clip(v, 30)}"`).join(', ')}${uniq.length > 8 ? ' …' : ''}`;
  });
  return `${file}${sheet ? ` (sheet ${sheet}${sheets.length > 1 ? `; others: ${sheets.filter(s => s !== sheet).slice(0, 6).join(', ')}` : ''})` : ''}: ${t.rows.length} rows.\nColumns:\n${lines.join('\n')}`;
}
function prompt({ question = '', about = '', today = '' }) {
  return [
    'You turn a question about a spreadsheet into a plan. You never do the arithmetic yourself.',
    about,
    `Today is ${today}.`,
    `Question: ${question}`,
    'Answer with JSON only: {"op": "sum | avg | count | min | max | share | distinct", "value": "the number column (empty for count)", "by": "column to group by, or empty", "period": "month | quarter | year | day, when grouping by a date column", "filter": [{"col": "column", "is": "value"} | {"col": "…", "not": "…"} | {"col": "…", "has": "word"} | {"col": "…", "gt": 1000} | {"col": "…", "lt": 50} | {"col": "a date column", "from": "2026-11-01", "to": "2026-11-30"} | {"col": "…", "empty": true}], "sort": "desc | asc", "limit": 5, "chart": "bar | line | pie | none", "title": "a short chart title"}',
    'Use the exact column names above. "Best month" = sum by the date column with period month, sort desc. "Unpaid" means a filter on the status column with a value that appears above. Write filter values the way they appear in the sheet. Chart: line for time, pie only for a share of a whole with under 7 parts, otherwise bar; "none" unless a chart was asked for or a trend is asked about.',
    'If the sheet cannot answer it, answer {"op": "none", "why": "short reason"}.'
  ].filter(Boolean).join('\n');
}

// ---- charts ------------------------------------------------------------------
// A chart page (SVG) for the renderer: bar, line or pie, his numbers on it, readable at 1600×900.
function chartHtml(r, { kind = 'bar', title = '', source = '' } = {}) {
  const W = 1600, H = 900, pad = { l: 150, r: 60, t: 170, b: 150 };
  const g = r.groups.filter(x => x.value != null && Number.isFinite(x.value));
  const pal = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#84cc16'];
  const head = `<text x="${pad.l}" y="70" font-size="40" font-weight="700" fill="#0f172a">${esc(clip(title || answerTitle(r), 70))}</text>
<text x="${pad.l}" y="110" font-size="22" fill="#64748b">${esc(clip([r.filters.join(', '), `${fmt(r.rowsUsed)} rows`, source].filter(Boolean).join(' · '), 120))}</text>`;
  let body = '';
  if (kind === 'pie' && g.length > 1 && g.length <= 7 && g.every(x => x.value >= 0)) {
    const tot = g.reduce((a, b) => a + b.value, 0) || 1, cx = 560, cy = 520, rad = 300;
    let a0 = -Math.PI / 2;
    body = g.map((x, i) => {
      const a1 = a0 + x.value / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, rr = rad) => `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
      const s = g.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${pal[0]}"/>` : `<path d="M${cx},${cy} L${p(a0)} A${rad},${rad} 0 ${big} 1 ${p(a1)} Z" fill="${pal[i % pal.length]}" stroke="#fff" stroke-width="3"/>`;
      a0 = a1;
      return s + `<rect x="980" y="${260 + i * 64}" width="34" height="34" rx="6" fill="${pal[i % pal.length]}"/><text x="1030" y="${287 + i * 64}" font-size="28" fill="#0f172a">${esc(clip(x.label, 24))} · ${fmt(x.value)} (${Math.round(x.value / tot * 100)}%)</text>`;
    }).join('');
  } else {
    const vals = g.map(x => x.value), hi = Math.max(0, ...vals) * 1.08, lo = Math.min(0, ...vals) * 1.08;
    // Round steps on the axis: 0, 2,500, 5,000 … not 0, 3,510, 7,020.
    const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v || 1))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
    const stepV = nice((hi - lo) / 4 || 1), max = Math.ceil(hi / stepV) * stepV || stepV, min = Math.floor(lo / stepV) * stepV;
    const span = max - min || 1, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const y = v => pad.t + ih - (v - min) / span * ih;
    const ticks = Array.from({ length: Math.round(span / stepV) + 1 }, (_, i) => min + stepV * i);
    const grid = ticks.map(t => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#e2e8f0" stroke-width="2"/><text x="${pad.l - 16}" y="${(y(t) + 8).toFixed(1)}" font-size="22" fill="#64748b" text-anchor="end">${fmt(t)}</text>`).join('');
    const step = iw / Math.max(1, g.length);
    const every = Math.ceil(g.length / 14);
    const labels = g.map((x, i) => i % every ? '' : `<text x="${(pad.l + step * (i + 0.5)).toFixed(1)}" y="${H - pad.b + 40}" font-size="${g.length > 8 ? 20 : 24}" fill="#334155" text-anchor="${g.length > 8 ? 'end' : 'middle'}"${g.length > 8 ? ` transform="rotate(-35 ${(pad.l + step * (i + 0.5)).toFixed(1)} ${H - pad.b + 40})"` : ''}>${esc(clip(x.label, 18))}</text>`).join('');
    if (kind === 'line' && g.length > 1) {
      const pts = g.map((x, i) => `${(pad.l + step * (i + 0.5)).toFixed(1)},${y(x.value).toFixed(1)}`);
      body = grid + `<polyline points="${pts.join(' ')}" fill="none" stroke="${pal[0]}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>` + pts.map((p, i) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="8" fill="#fff" stroke="${pal[0]}" stroke-width="4"/>${g.length <= 14 ? `<text x="${p.split(',')[0]}" y="${(+p.split(',')[1] - 20).toFixed(1)}" font-size="20" fill="#0f172a" text-anchor="middle">${fmt(g[i].value)}</text>` : ''}`).join('') + labels;
    } else {
      const bw = Math.min(140, step * 0.7);
      body = grid + g.map((x, i) => { const x0 = pad.l + step * (i + 0.5) - bw / 2, top = y(Math.max(0, x.value)), h = Math.abs(y(x.value) - y(0)); return `<rect x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="6" fill="${x.value < 0 ? '#ef4444' : pal[0]}"/>${g.length <= 16 ? `<text x="${(x0 + bw / 2).toFixed(1)}" y="${(top - 12).toFixed(1)}" font-size="${g.length > 10 ? 18 : 22}" fill="#0f172a" text-anchor="middle">${fmt(x.value)}</text>` : ''}`; }).join('') + labels;
    }
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>drawing</title><style>html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#fff;font-family:"Segoe UI",Arial,sans-serif}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">${head}${body}</svg>
<script>document.title = 'ready'</script></body></html>`;
}
const answerTitle = r => `${{ sum: 'Total', avg: 'Average', count: 'Count of', min: 'Lowest', max: 'Highest', share: 'Share of', distinct: 'Different' }[r.op] || ''} ${r.value || 'rows'}${r.by ? ` by ${r.time ? r.period : r.by}` : ''}`.trim();

// ---- the data_* actions ------------------------------------------------------
// deps: file (data.json), think(prompt) → text, render(html, w, h, file), dir (Documents\Jarvis\charts),
//   locate(ref) → a file path ('' when it has to be searched), search(words) → a file path or '', fetchText(url) → text,
//   openPath(file), today() 'YYYY-MM-DD', now().
const SHEET = /\.(xlsx|xlsm|csv|tsv|txt)$/i;
function createAnalyst({ file, think, render, dir, locate = () => '', search = () => '', fetchText = async () => { throw new Error('Not available here.'); }, openPath = async () => {}, today = () => new Date().toISOString().slice(0, 10), now = () => Date.now() }) {
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { n: 0, current: null, charts: [], ...d }; } catch { return { n: 0, current: null, charts: [] }; } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  let cache = null;   // { key, table, sheets, sheet }

  async function read(src) {
    if (src.url) {
      const text = await fetchText(src.url);
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error("That Google Sheet isn't shared with \"anyone with the link\". Share it that way, or download it as Excel and say open it.");
      return { table: toTable(parseCSV(text)), sheets: [], sheet: '' };
    }
    if (!fs.existsSync(src.path)) throw new Error(`${path.basename(src.path)} isn't there any more.`);
    const st = fs.statSync(src.path);
    if (st.size > 40 * 1024 * 1024) throw new Error(`${path.basename(src.path)} is too big for me to read (over 40 MB).`);
    const key = `${src.path}|${src.sheet || ''}|${st.mtimeMs}`;
    if (cache && cache.key === key) return cache;
    let out;
    if (/\.(xlsx|xlsm)$/i.test(src.path)) { const x = readXlsx(fs.readFileSync(src.path), src.sheet); out = { table: toTable(x.rows), sheets: x.sheets, sheet: x.name }; }
    else out = { table: toTable(parseCSV(fs.readFileSync(src.path, 'utf8'))), sheets: [], sheet: '' };
    cache = { key, ...out };
    return cache;
  }
  const name = src => src.url ? 'the Google Sheet' : path.basename(src.path);
  const current = () => { const c = load().current; if (!c) throw new Error('Which sheet? Say "open my sales sheet" or "analyse D2" first.'); return c; };

  async function open({ file: ref = '', sheet = '' } = {}) {
    const r = String(ref || '').trim();
    if (!r) throw new Error('Which sheet should I open?');
    let src;
    const g = r.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})(?:[^#]*#gid=(\d+))?/);
    if (g) src = { url: `https://docs.google.com/spreadsheets/d/${g[1]}/export?format=csv${g[2] ? `&gid=${g[2]}` : ''}` };
    else {
      const p = locate(r) || search(r);
      if (!p) throw new Error(`I couldn't find a sheet like "${r}". Say "find my ${r} excel" first, or give me the file.`);
      if (/\.xls$|\.ods$|\.numbers$/i.test(p)) throw new Error(`${path.basename(p)} is an old or non-Excel format. Save it as .xlsx or .csv and I can read it.`);
      if (!SHEET.test(p)) throw new Error(`${path.basename(p)} isn't a sheet. I read Excel (.xlsx) and CSV files.`);
      src = { path: p, sheet };
    }
    const t = await read(src);
    const d = load(); d.current = { ...src, sheet: t.sheet || '', at: now() }; save(d);
    const cols = columns(t.table);
    return `${name(src)}${t.sheet && t.sheets.length > 1 ? `, sheet ${t.sheet} (also ${t.sheets.filter(s => s !== t.sheet).slice(0, 3).join(', ')})` : ''}: ${fmt(t.table.rows.length)} rows, columns ${cols.slice(0, 8).map(c => c.name).join(', ')}${cols.length > 8 ? ` and ${cols.length - 8} more` : ''}. Ask me anything about it.`;
  }

  async function drawChart(r, { kind = 'bar', title = '', src }) {
    if (!r.groups || r.groups.length < 2) return null;
    const d = load();
    const id = 'C' + (++d.n);
    fs.mkdirSync(dir, { recursive: true });
    const t = clip(title || answerTitle(r), 70);
    let f = path.join(dir, `${today()} ${t.replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)}.png`);
    for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( v\d+)?\.png$/, ` v${i}.png`);
    const k = ['bar', 'line', 'pie'].includes(kind) ? kind : r.time ? 'line' : 'bar';
    await render(chartHtml(r, { kind: k, title: t, source: name(src) }), 1600, 900, f);
    d.charts = [...(d.charts || []), { id, title: t, file: f, at: now() }].slice(-60);
    save(d);
    await openPath(f);
    return id;
  }

  async function ask({ question = '', chart = false, kind = '' } = {}) {
    question = String(question || '').trim();
    if (!question) throw new Error('What would you like to know about it?');
    const src = current();
    const t = await read(src);
    const raw = await think(prompt({ question, about: describeTable(t.table, { file: name(src), sheet: t.sheet, sheets: t.sheets }), today: today() }));
    let plan = raw;
    if (typeof raw === 'string') { try { plan = require('./brain').extractJSON(raw); } catch { plan = null; } }
    if (!plan || typeof plan !== 'object') throw new Error("I couldn't work out how to answer that from the sheet. Try naming the columns.");
    if (plan.op === 'none') return `The sheet can't answer that${plan.why ? `: ${clip(plan.why, 120)}` : ''}.`;
    const r = run(t.table, plan);
    let said = answer(r, { question });
    const want = chart || (plan.chart && plan.chart !== 'none');
    if (want) {
      const id = await drawChart(r, { kind: kind || plan.chart, title: plan.title, src });
      said += id ? ` The chart is open, saved as ${id}.` : chart ? ' There is only one number, so no chart.' : '';
    }
    return said;
  }

  // A first look: size, totals of the number columns, the busiest text column.
  async function summary() {
    const src = current();
    const t = await read(src);
    const cols = columns(t.table);
    const nums = cols.filter(c => c.type === 'number').slice(0, 3);
    const dates = cols.find(c => c.type === 'date');
    const parts = [`${name(src)} has ${fmt(t.table.rows.length)} rows`];
    if (dates) { const d = t.table.rows.map(r => date(r[dates.i])).filter(Boolean).sort(); if (d.length) parts.push(`from ${periodSay(d[0], 'day')} to ${periodSay(d[d.length - 1], 'day')}`); }
    const said = [parts.join(' ') + '.'];
    for (const c of nums) said.push(`${c.name} adds up to ${fmt(run(t.table, { op: 'sum', value: c.name }).total)}.`);
    const cat = cols.find(c => c.type === 'text' && c.filled && new Set(t.table.rows.map(r => String(r[c.i]).trim().toLowerCase())).size <= Math.max(12, t.table.rows.length / 3));
    if (cat && nums[0]) { const r = run(t.table, { op: 'sum', value: nums[0].name, by: cat.name, limit: 3 }); if (r.groups.length) said.push(`Biggest ${cat.name}: ${r.groups.map(g => `${g.label} ${fmt(g.value)}`).join(', ')}.`); }
    return said.join(' ');
  }

  return {
    open, ask, summary,
    chart: a => ask({ ...a, chart: true }),
    async openChart({ ref = '' } = {}) {
      const l = load().charts || [];
      const c = /^(that|it|the chart|last|)$/i.test(String(ref).trim()) ? l[l.length - 1] : l.find(x => x.id.toLowerCase() === String(ref).trim().toLowerCase());
      if (!c || !fs.existsSync(c.file)) throw new Error(`${ref || 'That chart'} isn't one I made.`);
      await openPath(c.file);
      return `${c.id} is open.`;
    },
    state() { const d = load(); return { current: d.current ? { name: name(d.current), sheet: d.current.sheet || '', file: d.current.path || '' } : null, charts: (d.charts || []).slice(-8).reverse().map(c => ({ id: c.id, title: c.title, file: c.file })) }; },
    removeChart(id) { const d = load(); d.charts = (d.charts || []).filter(c => c.id !== id); save(d); },
    // For the brain: the sheet he has open, so "which month was best" goes to data_ask.
    context() {
      const d = load();
      if (!d.current) return '';
      let cols = '';
      try { if (cache && cache.key.startsWith(`${d.current.path}|`)) cols = columns(cache.table).map(c => `${c.name} (${c.type})`).join(', '); } catch {}
      return `Open sheet: ${name(d.current)}${d.current.sheet ? ` (${d.current.sheet})` : ''}${cols ? `; columns ${cols}` : ''}`;
    }
  };
}

module.exports = { parseCSV, unzip, readXlsx, toTable, num, date, columns, findCol, run, answer, describeTable, prompt, chartHtml, fmt, createAnalyst };
