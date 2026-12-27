// File clerk (#16): finds, opens, renames, moves and sorts his files and downloads.
// Only inside his own folders (Downloads, Desktop, Documents, Pictures, Videos, Music, OneDrive and any he adds);
// never system folders, hidden files or app data. Nothing is ever overwritten: a clash gets " (2)".
// Every rename, move and sort is written to a journal so "undo that" puts it back.
// Deleting only ever goes to the Recycle Bin, and always asks first (the action is marked risky).
const fs = require('fs');
const path = require('path');

const KINDS = {
  pdf: ['pdf'],
  document: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages'],
  sheet: ['xls', 'xlsx', 'xlsm', 'csv', 'ods', 'numbers'],
  slides: ['ppt', 'pptx', 'odp', 'key'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp', 'svg', 'tif', 'tiff'],
  video: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'wmv', 'm4v'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz'],
  installer: ['exe', 'msi', 'msix', 'appx', 'apk', 'dmg']
};
// Spoken words for a kind ("my invoices pdf", "photos", "excel sheet") -> kind.
const KIND_WORDS = [
  [/\b(pdfs?)\b/i, 'pdf'], [/\b(photos?|pictures?|images?|screenshots?|pics?|jpe?gs?|pngs?)\b/i, 'image'],
  [/\b(videos?|movies?|clips?|recordings?)\b/i, 'video'], [/\b(songs?|music|audio|mp3s?|voice notes?)\b/i, 'audio'],
  [/\b(excel|sheets?|spreadsheets?|csvs?|xlsx?)\b/i, 'sheet'], [/\b(powerpoints?|presentations?|slides?|decks?|pptx?)\b/i, 'slides'],
  [/\b(word|docs?|documents?|docx|letters?)\b/i, 'document'], [/\b(zips?|archives?|rars?)\b/i, 'archive'],
  [/\b(installers?|setups?|exes?|msi)\b/i, 'installer']
];
// Folder each kind goes to when sorting.
const SORT_FOLDER = { pdf: 'PDFs', document: 'Documents', sheet: 'Spreadsheets', slides: 'Presentations', image: 'Images', video: 'Videos', audio: 'Music', archive: 'Archives', installer: 'Installers' };
const USER_FOLDERS = ['Downloads', 'Desktop', 'Documents', 'Pictures', 'Videos', 'Music', 'OneDrive'];
const SKIP_DIRS = /^(\.|\$|node_modules$|AppData$|Application Data$|Local Settings$|bower_components$|__pycache__$|venv$|\.venv$|My Music$|My Pictures$|My Videos$)/i;
const PARTIAL = /\.(crdownload|part|partial|download|tmp|opdownload)$/i;
const NEVER_MOVE = /^(desktop\.ini|thumbs\.db|\.ds_store)$/i;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

const ext = f => path.extname(f).slice(1).toLowerCase();
function kindOf(file) {
  const e = ext(file);
  for (const [k, list] of Object.entries(KINDS)) if (list.includes(e)) return k;
  return 'other';
}
function kindFromWords(text) {
  for (const [re, k] of KIND_WORDS) if (re.test(String(text || ''))) return k;
  return '';
}
const KIND_SAY = { pdf: 'PDF', document: 'document', sheet: 'spreadsheet', slides: 'presentation', image: 'picture', video: 'video', audio: 'audio file', archive: 'zip file', installer: 'installer', other: 'file' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[_\-.()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
// Words in a spoken request that say nothing about the file's name.
const FILLER = new Set('a an the my me find search look for where is are was file files folder called named with in on from of that this last latest recent new old show open get which and to it pdf pdfs photo photos picture pictures image images video videos document documents doc docs sheet sheets excel word downloaded download downloads desktop yesterday today week month'.split(' '));
function words(query) { return norm(query).split(' ').filter(w => w && !FILLER.has(w)); }

// "Q3 invoice: final?" -> "Q3 invoice- final" (what Windows allows in a name).
function safeName(name) {
  let n = String(name || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-').replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s.-]+$/g, '').slice(0, 150);
  if (!n || RESERVED.test(n.replace(/\..*$/, ''))) return '';
  return n;
}
// Never overwrite: "report.pdf" -> "report (2).pdf" when it already exists.
function freePath(p, exists = fs.existsSync) {
  if (!exists(p)) return p;
  const dir = path.dirname(p), e = path.extname(p), base = path.basename(p, e);
  for (let i = 2; i < 1000; i++) { const q = path.join(dir, `${base} (${i})${e}`); if (!exists(q)) return q; }
  throw new Error('Too many files with that name already.');
}
const within = (root, p) => { const r = path.relative(root, p); return r === '' || (r && !r.startsWith('..') && !path.isAbsolute(r)); };

function ago(ms, now) {
  const d = Math.floor((now - ms) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function createClerk({ home, places = {}, extra = () => [], journalFile, trash = null, openPath = null, showItem = null, now = () => Date.now() }) {
  // Windows can keep Desktop and Documents inside OneDrive: use where they really are.
  const real = f => places[f] || path.join(home, f);
  const roots = () => {
    const list = USER_FOLDERS.map(real).concat((extra() || []).map(p => path.resolve(String(p).replace(/^~(?=$|[\\/])/, home))));
    return [...new Set(list)].filter(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
  };
  // Only his own folders. A path outside them (C:\Windows, Program Files, AppData) is refused.
  const allowed = p => { const abs = path.resolve(p); return roots().some(r => within(r, abs) && !path.relative(r, abs).split(path.sep).some(s => s && SKIP_DIRS.test(s))); };
  const guard = p => { if (!allowed(p)) throw new Error("I only touch files in your own folders, like Downloads and Documents."); return path.resolve(p); };

  // Named folders he says out loud: "downloads", "desktop", "documents", or a full path inside his folders.
  function folder(name) {
    const n = String(name || '').trim();
    if (!n) return real('Downloads');
    const known = USER_FOLDERS.find(f => f.toLowerCase() === n.toLowerCase().replace(/^(my |the )/, '').replace(/ folder$/, '').replace(/^pictures?$|^photos$/, 'pictures').replace(/^download$/, 'downloads'));
    if (known) return real(known);
    if (path.isAbsolute(n) || /^~[\\/]/.test(n)) return guard(n.replace(/^~/, home));
    // A folder by name inside one of his folders ("invoices" -> Documents\Invoices if it exists).
    for (const r of roots()) { const p = path.join(r, safeName(n)); try { if (fs.statSync(p).isDirectory()) return p; } catch {} }
    return '';
  }

  // --- journal: every change, so it can be undone
  const readJournal = () => { try { const j = JSON.parse(fs.readFileSync(journalFile, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; } };
  const writeJournal = j => { if (!journalFile) return; fs.mkdirSync(path.dirname(journalFile), { recursive: true }); fs.writeFileSync(journalFile, JSON.stringify(j.slice(-20), null, 1)); };
  const record = (what, moves) => { if (!moves.length) return; const j = readJournal(); j.push({ id: 'U' + (now() % 1e8).toString(36), at: now(), what, moves }); writeJournal(j); };
  const move = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); };

  // --- what he last heard: refs D1, D2 … for "open the second one", "rename D2 to …"
  let found = [];
  const pick = ref => {
    const r = String(ref || '').trim().toLowerCase();
    if (!found.length) return null;
    if (!r || /^(that|it|this|that one|this one|the file|first|the first one|1|d1)$/.test(r)) return found[0];
    const ord = { second: 1, third: 2, fourth: 3, fifth: 4, last: found.length - 1 };
    const m = r.match(/^(?:the )?(second|third|fourth|fifth|last)(?: one)?$/);
    if (m) return found[ord[m[1]]] || null;
    const d = r.match(/^d?(\d+)$/);
    if (d) return found[Number(d[1]) - 1] || null;
    return found.find(f => norm(f.name).includes(norm(r))) || null;
  };
  const resolve = ref => {
    const s = String(ref || '').trim();
    if (s && (path.isAbsolute(s) || /^~[\\/]/.test(s))) { const p = guard(s.replace(/^~/, home)); if (!fs.existsSync(p)) throw new Error(`I can't find ${path.basename(p)}.`); return { path: p, name: path.basename(p) }; }
    const f = pick(s);
    if (!f) throw new Error(found.length ? `Which file? Say the number, like D2.` : 'Ask me to find the file first.');
    if (!fs.existsSync(f.path)) throw new Error(`${f.name} isn't there any more.`);
    return f;
  };

  // Walks his folders newest-first, within limits, so a search never hangs.
  function scan(starts, test, { depth = 6, max = 30000, ms = 5000 } = {}) {
    const t0 = Date.now(), out = [];
    let seen = 0;
    const walk = (dir, d) => {
      if (d > depth || seen > max || Date.now() - t0 > ms) return;
      let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        seen++;
        if (e.name.startsWith('.') || e.name.startsWith('~$')) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SKIP_DIRS.test(e.name)) walk(p, d + 1); continue; }
        if (!e.isFile() || NEVER_MOVE.test(e.name)) continue;
        let st; try { st = fs.statSync(p); } catch { continue; }
        const f = { path: p, name: e.name, dir, kind: kindOf(e.name), size: st.size, mtime: st.mtimeMs };
        if (test(f)) out.push(f);
      }
    };
    for (const s of starts) walk(s, 0);
    return out;
  }

  // "find my GST invoice from last week", "where's the PDF I downloaded yesterday"
  function find({ query = '', kind = '', folder: where = '', days = 0 } = {}) {
    const k = kind && KINDS[kind] ? kind : kindFromWords(query) || (kind === 'other' ? 'other' : '');
    const w = words(query);
    let d = Number(days) || 0;
    if (!d && /\byesterday\b/i.test(query)) d = 2;
    if (!d && /\btoday\b/i.test(query)) d = 1;
    if (!d && /\b(last|this) week\b/i.test(query)) d = 7;
    if (!d && /\b(last|this) month\b/i.test(query)) d = 31;
    const start = where ? folder(where) : (/\bdownload/i.test(query) ? real('Downloads') : '');
    if (where && !start) throw new Error(`I couldn't find a folder called ${where}.`);
    const since = d ? now() - d * 86400000 : 0;
    const hit = f => (!k || f.kind === k) && (!since || f.mtime >= since) && w.every(x => norm(f.name).includes(x) || norm(path.basename(f.dir)).includes(x));
    let list = scan(start ? [start] : roots(), hit);
    if (!list.length && w.length > 1) list = scan(start ? [start] : roots(), f => (!k || f.kind === k) && (!since || f.mtime >= since) && w.some(x => x.length > 2 && norm(f.name).includes(x)));
    list.sort((a, b) => b.mtime - a.mtime);
    found = list.slice(0, 8);
    if (!found.length) return `I couldn't find ${k ? 'a ' + KIND_SAY[k] : 'anything'}${w.length ? ` matching "${w.join(' ')}"` : ''}${d ? ' from then' : ''}.`;
    const top = found.slice(0, 3).map((f, i) => `D${i + 1}, ${f.name.replace(/\.[^.]+$/, '')} in ${path.basename(f.dir)}, ${ago(f.mtime, now())}`);
    return `${list.length === 1 ? 'Found one' : `Found ${list.length > 8 ? 'more than 8' : list.length}`}: ${top.join('; ')}${found.length > 3 ? `; and ${found.length - 3} more` : ''}. Say "open D1" or "show it in the folder".`;
  }

  // "what did I download today?"
  function recent({ folder: where = 'downloads', days = 1, count = 0 } = {}) {
    const start = folder(where);
    if (!start) throw new Error(`I couldn't find a folder called ${where}.`);
    const since = Number(count) === 1 ? 0 : now() - Math.max(1, Number(days) || 1) * 86400000;   // "the newest file" may be older than today
    const list = scan([start], f => f.mtime >= since, { depth: 0 }).sort((a, b) => b.mtime - a.mtime);
    found = list.slice(0, 8);
    if (!list.length) return `Nothing new in ${path.basename(start)}${Number(days) > 1 ? ` in the last ${days} days` : ' today'}.`;
// Said the way a person reads a name out: the name first, then what it is ("PNG" was all he said on 24 Dec).
    const spoken = f => `${f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || f.name}, ${/^[aeiou]/i.test(KIND_SAY[f.kind] || 'file') ? 'an' : 'a'} ${KIND_SAY[f.kind] || 'file'}`;
    if (Number(count) === 1 || list.length === 1) return `The newest file in ${path.basename(start)} is D1, ${spoken(found[0])}, from ${ago(found[0].mtime, now())}.`;
    return `${plural(list.length, 'new file')} in ${path.basename(start)}. The newest is D1, ${spoken(found[0])}. Then ${found.slice(1, 4).map((f, i) => `D${i + 2}, ${spoken(f)}`).join('; ')}${list.length > 4 ? `; and ${list.length - 4} more` : ''}.`;
  }

  async function open({ ref = '', show = false } = {}) {
    const f = resolve(ref);
    if (show || /^(true|yes|1)$/i.test(String(show))) { if (showItem) showItem(f.path); return `${f.name} is selected in its folder.`; }
    if (!openPath) throw new Error('Opening files is not available here.');
    if (KINDS.installer.includes(ext(f.name))) throw new Error(`${f.name} is an installer. I'll show it in its folder instead of running it; say "show it in the folder".`);
    const err = await openPath(f.path);
    if (err) throw new Error(err);
    return `${f.name} is open.`;
  }

  function rename({ ref = '', to = '' } = {}) {
    const f = resolve(ref);
    let name = safeName(to);
    if (!name) throw new Error('What should I call it?');
    const e = path.extname(f.name);
    if (e && path.extname(name).toLowerCase() !== e.toLowerCase()) name += e;   // keep the type: "rename to March invoice" stays a PDF
    const dest = freePath(path.join(path.dirname(f.path), name));
    guard(dest);
    move(f.path, dest);
    record(`Renamed ${f.name} to ${path.basename(dest)}`, [{ from: f.path, to: dest }]);
    Object.assign(f, { path: dest, name: path.basename(dest) });
    return `Renamed to ${path.basename(dest)}.`;
  }

  function moveTo({ ref = '', to = '' } = {}) {
    const f = resolve(ref);
    let dir = folder(to);
    if (!dir) {
      // A new folder by name next to the file: "move it to Invoices" -> Downloads\Invoices.
      const n = safeName(to);
      if (!n) throw new Error('Which folder should it go to?');
      dir = path.join(path.dirname(f.path), n);
    }
    guard(dir);
    const dest = freePath(path.join(dir, f.name));
    move(f.path, dest);
    record(`Moved ${f.name} to ${path.basename(dir)}`, [{ from: f.path, to: dest }]);
    Object.assign(f, { path: dest, dir });
    return `Moved ${f.name} to ${path.basename(dir)}.`;
  }

  // Sorting plan: top-level files of a folder into PDFs, Images … (or month folders). Shortcuts on the Desktop,
  // half-finished downloads and anything changed in the last two minutes stay put.
  function sortPlan({ folder: where = 'downloads', by = 'type', older = 0 } = {}) {
    const dir = folder(where);
    if (!dir) throw new Error(`I couldn't find a folder called ${where}.`);
    guard(dir);
    const cutoff = now() - (Number(older) > 0 ? Number(older) * 86400000 : 120000);
    const files = scan([dir], f => f.mtime < cutoff && !PARTIAL.test(f.name) && !/\.(lnk|url)$/i.test(f.name), { depth: 0 });
    const monthly = /month|date/i.test(String(by));
    const moves = files.map(f => {
      const sub = monthly ? new Date(f.mtime).toISOString().slice(0, 7) : (SORT_FOLDER[f.kind] || 'Other');
      return { from: f.path, to: path.join(dir, sub, f.name), sub };
    });
    const counts = {};
    for (const m of moves) counts[m.sub] = (counts[m.sub] || 0) + 1;
    const order = Object.keys(counts).sort((a, b) => (a === 'Other') - (b === 'Other') || counts[b] - counts[a] || a.localeCompare(b));
    const parts = order.map(k => `${counts[k]} to ${k}`);
    return { dir, moves, counts, order, text: moves.length ? `Sort ${plural(moves.length, 'file')} in ${path.basename(dir)}: ${parts.join(', ')}` : '' };
  }
  function sort(a = {}) {
    const p = sortPlan(a);
    if (!p.moves.length) return `${path.basename(p.dir)} is already tidy.`;
    const done = [];
    for (const m of p.moves) {
      try { const dest = freePath(m.to); move(m.from, dest); done.push({ from: m.from, to: dest }); } catch {}
    }
    record(`Sorted ${plural(done.length, 'file')} in ${path.basename(p.dir)}`, done);
    found = [];
    const skipped = p.moves.length - done.length;
    return `Sorted ${plural(done.length, 'file')} in ${path.basename(p.dir)} into ${joinAnd(p.order)}${skipped ? `; ${skipped} were in use and stayed` : ''}. Say "undo that" to put them back.`;
  }

  // To the Recycle Bin only, and only after his OK (the action is risky). He can restore it from the Bin.
  async function remove({ ref = '' } = {}) {
    if (!trash) throw new Error('Deleting is not available here.');
    const refs = Array.isArray(ref) ? ref : String(ref || '').split(/\s*,\s*|\s+and\s+/).filter(Boolean);
    const list = (refs.length ? refs : ['']).map(resolve);
    for (const f of list) { guard(f.path); await trash(f.path); }
    found = found.filter(f => !list.includes(f));
    return `${list.length === 1 ? list[0].name + ' is' : plural(list.length, 'file') + ' are'} in the Recycle Bin.`;
  }

  // "undo that": the last rename, move or sort goes back, without overwriting anything put there since.
  function undo({ id = '' } = {}) {
    const j = readJournal();
    const i = id ? j.findIndex(x => x.id === id) : j.length - 1;
    if (i < 0) return 'Nothing to undo.';
    const entry = j[i];
    let back = 0;
    for (const m of entry.moves.slice().reverse()) {
      try { if (fs.existsSync(m.to) && !fs.existsSync(m.from)) { move(m.to, m.from); back++; } } catch {}
      // Remove sort folders left empty.
      try { const d = path.dirname(m.to); if (d !== path.dirname(m.from) && !fs.readdirSync(d).length) fs.rmdirSync(d); } catch {}
    }
    j.splice(i, 1); writeJournal(j);
    found = [];
    return back === entry.moves.length ? `Undone: ${entry.what.charAt(0).toLowerCase() + entry.what.slice(1)}.` : `Put back ${back} of ${entry.moves.length}; the rest were moved or changed since.`;
  }

  // The file he means, for others to read: "D2", a path, words from its name, or nothing for the newest that fits.
  function locate(ref, ok = () => true) {
    const s = String(ref || '').trim();
    if (/^d\d+$/i.test(s) || path.isAbsolute(s)) return resolve(s).path;
    const w = words(s).filter(x => !/^(newest|latest|last|recording|call|the|that|this|video|audio|memo|voice)$/i.test(x));
    const list = scan(roots(), f => ok(f.name) && w.every(x => norm(f.name).includes(x))).sort((a, b) => b.mtime - a.mtime);
    return list.length ? list[0].path : '';
  }
  return {
    locate, roots, allowed, resolve, folder, find, recent, open, rename, move: moveTo, sortPlan, sort, remove, undo,
    history: () => readJournal().slice().reverse().map(e => ({ id: e.id, at: e.at, what: e.what, count: e.moves.length })),
    found: () => found.slice(),
    context: () => found.map((f, i) => `D${i + 1} · ${f.name} · ${path.basename(f.dir)}`).join('\n')
  };
}

// Before asking about "sort my downloads", work out what would move so the card shows it (and skip the
// question when there is nothing to move). Deleting shows the file names.
function expand(actions, clerk) {
  return (actions || []).map(a => {
    if (!a) return a;
    if (a.type === 'file_sort') { a = { ...a }; delete a.count; delete a.plan; }   // only the clerk's own plan decides whether it asks
    if (!clerk) return a;
    try {
      if (a.type === 'file_sort') { const p = clerk.sortPlan(a); return { ...a, count: p.moves.length, plan: p.text }; }
      if (a.type === 'file_delete' && !a.names) {
        const refs = Array.isArray(a.ref) ? a.ref : String(a.ref || '').split(/\s*,\s*|\s+and\s+/).filter(Boolean);
        const names = (refs.length ? refs : ['']).map(r => { const s = String(r).trim(); const m = s.match(/^d?(\d+)$/i); const f = clerk.found()[m ? Number(m[1]) - 1 : 0]; return path.isAbsolute(s) ? path.basename(s) : f ? f.name : s; });
        return { ...a, names };
      }
    } catch {}
    return a;
  });
}

module.exports = { createClerk, expand, kindOf, kindFromWords, safeName, freePath, words, KINDS, SORT_FOLDER };
