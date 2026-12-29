// Groq's free plan takes about 8,000 tokens a minute, and Jarvis's full instructions are about 10,000. So for Groq they
// are cut to fit each request: who he is and how he talks, the everyday actions, and the actions and rules that have to
// do with what was just said. The rest is there by name. (27 Dec: OpenRouter had been hiding this by answering instead.)
const CORE = new Set(['open_app', 'open_url', 'close_window', 'operate_screen', 'agent_task', 'web_answer', 'browse', 'media', 'look', 'reminder', 'recall', 'learn_skill', 'note', 'email_triage', 'email_reply', 'email_send', 'file_find', 'file_delete', 'calendar_check', 'youtube', 'nap', 'quit', 'job_status', 'home', 'whatsapp_send', 'connect', 'notify_check', 'deep_task']);
const STOP = new Set('the and for you your his him this that with what when who how can will are was from into not only one say says said he it its is in on of to a an me my i we if or as be do does did all any out up now just please jarvis sir hey want need get give make show tell'.split(' '));
const stem = w => w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w;
const toks = s => [...new Set(String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !STOP.has(w)).map(stem))];
const ACTION = /^- ([a-z_]+) +\{/;
function shortPrompt(full, said, { room = 15500 } = {}) {
  const plain = String(said || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const lines = String(full).split('\n'), want = [...new Set([...toks(said), ...plain.slice(1).map((w, i) => stem(plain[i] + w))])];   // "shut down" is also "shutdown"
  const L = lines.map((t, i) => { const m = t.match(ACTION), names = m ? [m[1]] : /^- /.test(t) ? [...t.matchAll(/"([a-z]+(?:_[a-z]+)+)"/g)].map(x => x[1]) : []; return { t, i, act: m ? m[1] : '', names, w: new Set(toks(t.replace(/_/g, ' '))) }; });
  const seen = {}; L.forEach(l => l.w.forEach(w => { seen[w] = (seen[w] || 0) + 1; }));
  const score = l => want.reduce((n, w) => n + (l.w.has(w) ? 1 / Math.sqrt(seen[w]) * (l.act && toks(l.act.replace(/_/g, ' ')).includes(w) ? 2 : 1) : 0), 0);
  const always = l => l.act ? CORE.has(l.act) : !l.names.length;
  const keep = new Set(L.filter(always).map(l => l.i)); let used = L.filter(always).reduce((n, l) => n + l.t.length + 1, 0);
  for (const l of L.filter(l => !always(l)).map(l => ({ ...l, s: score(l) })).filter(l => l.s > 0).sort((a, b) => b.s - a.s)) { if (used + l.t.length > room) continue; keep.add(l.i); used += l.t.length + 1; }
  // The part that never changes comes first, word for word the same each time: Groq remembers it, and what it remembers
  // does not count against the limit. What this request needs comes after it.
  const last = Math.max(...L.filter(l => l.act).map(l => l.i)), names = L.filter(l => l.act && !CORE.has(l.act)).map(l => l.act), out = [];
  for (const l of L) { if (always(l)) out.push(l.t); if (l.i === last && names.length) out.push(`- More actions, by name (use one when it clearly fits; the fields of those he needs now are at the end): ${names.join(', ')}`); }
  const extra = L.filter(l => keep.has(l.i) && !always(l)).map(l => l.t);
  if (extra.length) out.push('', 'More for what he just said:', ...extra);
  return out.join('\n');
}
module.exports = { shortPrompt };
