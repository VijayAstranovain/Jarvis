// The trust policy (docs/ASSISTANT.md): what Jarvis may just do, and what waits for Vijay's OK.
// Reading and looking: just done. Speaking for him, spending, or anything that can't be undone: asks first.
// He widens it with his own rules, one per line in Settings, "action: where", like
//   notify_reply: Marketing group      (answer that WhatsApp group without asking)
//   email_reply: ravi@astranovain.com
//   code_change                        (change his code without asking; the pull request still asks)
// Some things never widen, whatever a rule says.

const NEVER_WIDEN = new Set(['shutdown', 'run_command', 'github_do', 'azure_do', 'hosting_do', 'code_pr', 'code_discard', 'file_delete', 'deep_task', 'email_send']);

function parseRules(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => {
    const m = l.match(/^([a-z_]+)\s*(?::\s*(.+))?$/i);
    return m ? { action: m[1].toLowerCase(), where: String(m[2] || '').trim().toLowerCase() } : null;
  }).filter(Boolean);
}

// Every place an action points at, as words a rule can match: the chat, the person, the ref, the repo …
const targetOf = a => [a.to, a.chat, a.ref, a.name, a.app, a.title, a.repo, a.project, a.account, a.target].filter(Boolean).join(' ').toLowerCase();

// a: a normalized action (has .risky). Returns { ask: boolean, why }.
function decide(a, rules = []) {
  if (!a) return { ask: true, why: 'unknown' };
  if (!a.risky) return { ask: false, why: 'reads or looks' };
  if (NEVER_WIDEN.has(a.type)) return { ask: true, why: 'always asks' };
  if (/\b(pay|payment|transfer|delete|unlock|password)\b/i.test(JSON.stringify(a))) return { ask: true, why: 'always asks' };
  const t = targetOf(a);
  const rule = rules.find(r => r.action === a.type && (!r.where || t.includes(r.where)));
  return rule ? { ask: false, why: `your rule "${rule.action}${rule.where ? ': ' + rule.where : ''}"` } : { ask: true, why: 'speaks for you or changes something' };
}

module.exports = { parseRules, decide, NEVER_WIDEN };
