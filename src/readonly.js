// Does a PowerShell command only look? Then it runs without a card when he asked for something (31 Dec: "why is it asking
// permission always"). The brain writes these, and it may have read a stranger's page, so this is a list of what is allowed:
// every command in it must be one that only reads, and anything not understood here counts as "it could change something".
// problem(cmd) returns '' when it only looks, otherwise what stopped it.
const READ = /^(get-[a-z]+|test-(?:path|connection|netconnection)|measure-object|measure|select-object|select|where-object|where|\?|sort-object|sort|group-object|group|format-(?:table|list)|ft|fl|out-string|out-null|write-output|write-host|echo|convertto-json|convertfrom-json|join-path|split-path|resolve-path|compare-object|new-timespan|foreach-object|foreach|%|gci|ls|dir|gi|gp|ps|gps|gsv|gcim|gwmi|systeminfo|tasklist|hostname|whoami|ipconfig|git|gh|fsutil|wmic|invoke-webrequest|iwr|invoke-restmethod|irm)$/i;
const SECRET = /^get-(credential|clipboard|content|secret\w*|variable|history|psreadline\w*|azaccesstoken)$/i;
const TYPES = /^(int|int32|int64|long|double|decimal|string|bool|datetime|timespan|version|math|regex|array|void|pscustomobject|uint64|environment)$/i;
const STATIC = /\[(?:math|datetime|environment|string|timespan)\]::(?:round|floor|ceiling|max|min|now|utcnow|today|osversion|machinename|username|getfolderpath|isnullorempty|isnullorwhitespace|join|fromseconds|frommilliseconds)\b/gi;
const METHOD = /^(tostring|trim|trimend|trimstart|split|replace|substring|startswith|endswith|contains|indexof|tolower|toupper|adddays|addhours|addminutes|touniversaltime|tolocaltime|padleft|padright)$/i;
const KEYS = /^(n|name|l|label|e|expression|k|key|logname|id|level|starttime|endtime|providername)$/i;
const ENV = /^(localappdata|appdata|userprofile|programfiles|programdata|computername|username|temp|tmp|systemroot|windir|systemdrive|homepath|onedrive|processor_architecture)$/i;
const GITHUB = /^https:\/\/(?:github\.com|api\.github\.com|raw\.githubusercontent\.com)\/[\w./?=&%-]*$/i;

function problem(cmd, depth = 0) {
  let c = String(cmd || '').replace(/\r/g, ''); if (!c.trim()) return 'nothing'; if (depth > 3 || c.length > 6000) return 'too long';
  if (/[`#\u2018-\u201f\u2013-\u2015\u0001]|--%|@["']|\\\\/.test(c)) return 'a character that can hide something';
  // Words in quotes are data. "$( ... )" inside double quotes is a command again.
  const lit = []; let bad = '';
  c = c.replace(/'((?:[^']|'')*)'|"((?:[^"]|"")*)"/g, (_, a, b) => {
    if (b !== undefined) {
      let rest = b;
      for (let i; (i = rest.indexOf('$(')) >= 0;) {   // up to its own closing bracket, however deep
        let n = 0, j = i + 1; for (; j < rest.length; j++) { if (rest[j] === '(') n++; else if (rest[j] === ')' && !--n) break; }
        if (j >= rest.length) { bad = bad || 'an open bracket'; break; }
        bad = bad || problem(rest.slice(i + 2, j).replace(/""/g, '"'), depth + 1); rest = rest.slice(0, i) + rest.slice(j + 1);
      }
      if (/\$\(/.test(rest)) bad = bad || 'a command inside text';
      for (const m of rest.matchAll(/\$\{?env:(\w+)/gi)) if (!ENV.test(m[1])) bad = bad || 'env:' + m[1];
    }
    lit.push(a !== undefined ? a : b); return `\u0001${lit.length - 1}\u0001`;
  });
  if (bad) return bad; if (/["']/.test(c)) return 'an open quote';
  if (lit.some(s => /^\s*(env|variable|function|alias):/i.test(s))) return 'env:';
  c = c.replace(/\b[2*]>(?:&1|\s*\$null)/g, ' ');
  if (/[>&]/.test(c)) return /&/.test(c) ? '&' : '>';
  for (const m of c.matchAll(/env:(\w*)/gi)) if (!ENV.test(m[1])) return 'env:' + m[1];
  if (/\b(variable|function|alias):/i.test(c)) return 'variable:';
  c = c.replace(STATIC, ' $x'); if (/::/.test(c)) return '::';
  for (const m of c.matchAll(/\[([a-z][\w.]*)(\[\])?\]/gi)) if (!TYPES.test(m[1])) return `[${m[1]}]`;
  for (const m of c.matchAll(/\.\s*([\w\u0001$]+)\s*\(/g)) if (!METHOD.test(m[1])) return `.${m[1]}()`;
  if (/\.\s*[({]/.test(c)) return 'a hidden name';   // .("Del"+"ete")()
  if (/@[a-z_]/i.test(c)) return '@';
  if (/(^|\s)-(outfile|infile|body|form|headers|credential|computername|cimsession|session|install\w*|acceptall|passthru|wait|online)\b/i.test(c)) return 'an option that does more than look';
  // Every place where a command can begin.
  let at = 0, m; const cut = /[;\n|{}()=]/g, parts = [];
  let start = true; const nest = [];   // '@{' holds names and values, '{' holds commands
  while ((m = cut.exec(c))) { parts.push({ s: c.slice(at, m.index), start, end: m[0], names: nest[nest.length - 1] === '@{' }); if (m[0] === '{') nest.push(c[m.index - 1] === '@' ? '@{' : '{'); else if (m[0] === '(') nest.push('('); else if (m[0] === '}' || m[0] === ')') nest.pop(); at = m.index + 1; start = m[0] !== ')'; }
  parts.push({ s: c.slice(at), start, end: '' });
  for (const p of parts) {
    if (!p.start || (p.names && p.end === '=' && /^\s*[\w\u0001]+\s*$/.test(p.s))) continue;
    const why = first(p.s, p.end, lit); if (why) return why;
  }
  return '';
}
function first(seg, end, lit) {
  let s = seg.trim();
  for (;;) { const k = s.match(/^(?:(?:if|else|elseif|try|catch|finally|return|foreach(?=\s*$)|in|!|-not\b)\s*)/i); if (!k || !k[0] || (/^\w+$/.test(k[0].trim()) && /^[\w-]/.test(s.slice(k[0].length)) && !/\s$/.test(k[0]))) break; s = s.slice(k[0].length).trim(); }
  if (!s) return '';
  const loop = s.match(/^\$\w+\s+in\s+(.*)$/is); if (loop) return first(loop[1], end, lit);
  if (/^(\$|\u0001|\d|@$|,|\[|[-+*/]\s*[\w$\u0001(]*)/.test(s) && !/^\.\S/.test(s)) return '';
  const word = s.split(/\s+/)[0], rest = s.slice(word.length).trim();
  if (end === '=' && !rest && KEYS.test(word)) return '';
  if (!READ.test(word) || SECRET.test(word)) return word.slice(0, 40);
  if (/^(foreach-object|foreach|%)$/i.test(word)) return (rest === '' || /^-process$/i.test(rest)) && (end === '{' || end === '(') ? '' : 'foreach without a block';
  if (/^(hostname|whoami|systeminfo|tasklist)$/i.test(word)) return rest ? word : '';
  if (/^ipconfig$/i.test(word)) return !rest || /^\/all$/i.test(rest) ? '' : word;
  const text = () => rest.replace(/\u0001(\d+)\u0001/g, (_, i) => lit[i]);
  if (/^test-(net)?connection$/i.test(word) && /\$/.test(text())) return word;   // a name built from his data would carry it out
  if (/^fsutil$/i.test(word)) return /^volume diskfree [a-z]:?$/i.test(rest) ? '' : word;
  if (/^wmic$/i.test(word)) return /^\w+ get [\w, ]+$/i.test(rest) ? '' : word;
  if (/^git$/i.test(word)) { const g = rest.replace(/^-C\s+\S+\s+/, ''); return /^(status|log|diff|show|rev-parse|describe|shortlog)\b/.test(g) && !/--(output|ext-diff|textconv|exec)|(^|\s)-o\b/.test(text()) || /^(branch(\s+(-a|-v|-vv|-r|--list|--show-current))*|remote\s+-v|tag|stash\s+list)$/.test(g) ? '' : 'git ' + g.split(/\s+/)[0]; }
  if (/^gh$/i.test(word)) { const g = text(); return /^(release|run|pr|issue|repo|workflow)\s+(list|view|status|checks)\b/.test(g) || (/^api\s/.test(g) && !/\$/.test(g) && !/(^|\s)-(?!-jq\b|q\b|-paginate\b)/.test(g)) ? '' : 'gh ' + g.split(/\s+/).slice(0, 2).join(' '); }
  if (/^(invoke-webrequest|iwr|invoke-restmethod|irm)$/i.test(word)) {
    // Only his GitHub pages, by an address written out in full: nothing can be carried out in it.
    const url = text().replace(/(^|\s)-(usebasicparsing|uri|method\s+(?:get|head)|timeoutsec\s+\d+|erroraction\s+\w+|maximumredirection\s+\d+)(?=\s|$)/gi, ' ').trim();
    return GITHUB.test(url) ? '' : 'a web address';
  }
  return '';
}
module.exports = { problem, onlyLooks: cmd => !problem(cmd) };
