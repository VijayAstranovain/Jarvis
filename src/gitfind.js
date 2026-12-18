// Finding things across all his GitHub accounts, said in plain words: "where is the Astranova website code?",
// "what's new in astraconnect?". Pure helpers (tested); the GitHub calls live in services/github.js and hub.js.

// Words that are about asking, not about what to find.
const FILLER = new Set(('a an the my our your me i you can could would please list show tell find search look for where which what is are was it its ' +
  'exist exists existing located location kept code codes source repo repos repository repositories project projects git github gits in on of at ' +
  'all three two both accounts account across every any one some do does have has hey okay ok and or to from that this there').split(' '));

// "Hey Javis, can you find Astronomer website code git, where it exists?" -> ['astronomer', 'website']
function keywords(text) {
  return String(text || '').toLowerCase().replace(/^\s*(?:hey|hi|ok|okay)?[\s,]*(?:jarvis|javis|jarvees|jervis)\b[\s,.!]+(?=\S)/, '').replace(/[^a-z0-9.\- ]+/g, ' ').split(/\s+/)
    .map(w => w.replace(/^[.-]+|[.-]+$/g, '')).filter(w => w.length > 1 && !FILLER.has(w)).slice(0, 6);
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// A spoken word against a repo name's parts: exact, inside, or close enough ("astronomer" ~ "astranova" is not;
// "astranova" ~ "astronova" is). Returns 0..1.
function wordScore(word, parts, joined) {
  if (parts.includes(word)) return 1;
  if (joined.includes(word) || parts.some(p => p.length >= 4 && word.includes(p))) return 0.8;
  // Close spellings, and what Whisper makes of a name it doesn't know ("Astronomer" for "Astranova"): same first
  // four letters and not too different.
  const near = parts.some(p => p.length >= 5 && word.length >= 5 && (editDistance(p, word) <= Math.max(1, Math.floor(Math.min(p.length, word.length) / 4)) ||
    (p.slice(0, 4) === word.slice(0, 4) && editDistance(p, word) <= Math.ceil(Math.min(p.length, word.length) / 2))));
  return near ? 0.6 : 0;
}

// The repositories that best match what he said, best first. repos: [{ full, name, description, pushed, account }]
function matchRepos(repos, text, { max = 5 } = {}) {
  const words = keywords(text);
  if (!words.length) return [];
  const scored = (repos || []).map(r => {
    const parts = String(r.name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const joined = parts.join('');
    const desc = String(r.description || '').toLowerCase();
    let s = 0;
    for (const w of words) s += Math.max(wordScore(w, parts, joined), desc.includes(w) ? 0.6 : 0);
    return { r, s: s / words.length };
  }).filter(x => x.s >= 0.5);
  const seen = new Set();
  return scored.sort((a, b) => b.s - a.s || String(b.r.pushed).localeCompare(String(a.r.pushed)))
    .filter(x => !seen.has(x.r.full) && seen.add(x.r.full)).slice(0, max).map(x => x.r);
}

function ago(iso, now = Date.now()) {
  const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 60) return m <= 1 ? 'just now' : `${m} minutes ago`;
  const h = Math.round(m / 60); if (h < 24) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24); if (d < 31) return d === 1 ? 'yesterday' : `${d} days ago`;
  const mo = Math.round(d / 30); return mo < 12 ? `${mo} month${mo === 1 ? '' : 's'} ago` : `over a year ago`;
}
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];

// One answer for "where is …": the matching repositories (with the account each is in), then files whose contents match.
function spokenSearch(what, repos, files, { now = Date.now(), failed = [] } = {}) {
  const parts = [];
  if (repos.length) parts.push(`${repos.length === 1 ? 'It is in' : `Found ${repos.length} repositories:`} ${joinAnd(repos.map(r => `${r.full}${r.account ? ` (${r.account}${r.pushed ? ', changed ' + ago(r.pushed, now) : ''})` : ''}`))}.`);
  if (files.length) {
    const byRepo = {};
    for (const f of files) (byRepo[f.repo] = byRepo[f.repo] || []).push(f.path);
    parts.push(`${repos.length ? 'Files that mention it' : 'No repository is named that, but files mention it'}: ${joinAnd(Object.entries(byRepo).slice(0, 3).map(([r, ps]) => `${r}: ${joinAnd(ps.slice(0, 3))}`))}.`);
  }
  if (!parts.length) parts.push(`I couldn't find "${what}" in any of your GitHub accounts.`);
  if (failed.length) parts.push(`${joinAnd(failed)} couldn't be searched.`);
  return parts.join(' ');
}

// "What's new in astraconnect": last change, open pull requests, last release, whether its tests pass.
function spokenNews(full, n, { now = Date.now() } = {}) {
  const out = [`${full}:`];
  if (n.commits.length) { const c = n.commits[0]; out.push(`last change ${ago(c.date, now)}${c.author ? ' by ' + c.author : ''}: "${String(c.message).split("\n")[0].slice(0, 90)}".`); }
  else out.push('no changes yet.');
  out.push(n.pulls.length ? `${n.pulls.length === 1 ? 'One open pull request' : n.pulls.length + ' open pull requests'}: ${joinAnd(n.pulls.slice(0, 3).map(p => `#${p.number} ${p.title.slice(0, 60)}`))}.` : 'No open pull requests.');
  if (n.release) out.push(`Latest release ${n.release.tag}, ${ago(n.release.date, now)}.`);
  if (n.run) out.push(n.run.status !== 'completed' ? `Tests are running on ${n.run.branch}.` : n.run.conclusion === 'success' ? `Last test run passed.` : `Last test run on ${n.run.branch} ${n.run.conclusion === 'failure' ? 'FAILED' : 'ended ' + n.run.conclusion}.`);
  return out.join(' ');
}

module.exports = { keywords, matchRepos, editDistance, ago, spokenSearch, spokenNews };
