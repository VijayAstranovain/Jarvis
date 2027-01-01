// His order is the permission (24 Dec: "when I say something, it should be done. No asking."). When Vijay himself says
// "delete that file" or "reply to Ravi", Jarvis does it. He still checks when it was NOT his order: a step Jarvis
// thought of himself, or something a message or a web page asked for. Money and passwords are always checked.
const V = {
  del: /\b(delet\w*|remov\w*|eras\w*|(?<!the )trash|clear|clean|get rid|throw|discard|drop)\b/i,
  // As a verb, not the thing: "mail Ravi" sends, "read my mail" and "read his reply" don't.
  send: /\b(send|respond|forward|inform)\b|(?<!\b(?:his|her|their|the|my|your|any|a|this|that|last|latest) )\brepl(?:y|ies)\b(?! (?:from|is|was))|(?:^|[,.;] ?|\b(?:and|then|please|jarvis|you|also|just|sir|to) )(?:tell|ask|text|e-?mail|mail|message|whatsapp|write|let|answer|follow.?up)\s+(?!me\b|us\b|from\b|in\b|is\b|app\b|and\b)\w+/i,
  post: /\b(post|publish|share|schedul\w*|upload|put)\b/i,
  code: /\b(chang\w*|add|fix\w*|build|mak\w*|updat\w*|creat\w*|remov\w*|improv\w*|writ\w*|cod\w*|do|implement|develop|design)\b/i,
  ship: /\b(pull request|pr|push|ship|publish|deploy|releas\w*|merge)\b/i,
  power: /\b(shut\s?down|power off|turn off|switch off|restart|reboot|sleep|hibernate)\b/i,
  run: /\b(start|stop|restart|reboot|turn (?:it |the \S+ )?(?:on|off)|shut\s?down|deallocate|bring)\b/i,
  home: /\b(open|close|lock|unlock|turn|switch|arm|disarm|start|stop|night|home|leaving|morning|scene|set)\b/i,
  tidy: /\b(sort|organi[sz]\w*|arrang\w*|tid\w+|clean\w*|move)\b/i,
  fix: /\b(fix|updat\w*|scan|turn on|enable|protect|run|check)\b/i
};
const MONEY = /\b(pay|payment|buy|purchase|place (?:the |your )?order|order now|checkout|check out|transfer|upi|refund|subscribe|top.?up|recharge)\b|₹\s?\d|\bpassword\b|\bpasscode\b|\botp\b/i;
// A PowerShell command is written by the brain, not said by him: only one that just looks runs without a check (src/readonly.js).
const harmless = cmd => require('./readonly').onlyLooks(cmd);
const DOORS = /\b(unlock|door|garage|gate|alarm|security)\b/i;
const NEED = {
  morning_mail_send: V.send,
  whatsapp_send: new RegExp(`${V.send.source}|\\b(say|introduce|greet|wish|remind|message|whatsapp|text)\\b`, 'i'),
  file_delete: V.del, code_discard: V.del, email_send: V.send, email_reply: V.send, notify_reply: V.send, social_reply: V.send, support_send: V.send, followup_send: V.send,
  social_post: V.post, copy_post: V.post, code_change: V.code, code_pr: V.ship, lock: /\block\b/i, shutdown: V.power, azure_do: V.run, hosting_do: V.run,
  file_sort: V.tidy, guard_fix: V.fix, home: V.home, scene: V.home, deep_task: /./, keys: /./, type_text: /./
};
const words = s => (String(s || '').toLowerCase().match(/[\p{L}\d]{3,}/gu) || []).filter(w => !/^(the|and|for|from|that|this|file|files|move|recycle|bin|send|reply|with|his|her|your|you|email|message|open|click|type)$/.test(w));

// "Should I delete it?" and "don't delete it" are not orders.
function isOrder(said, verb) {
  const all = String(said || '').replace(/\b(?:and )?(?:don'?t|do not|never|without) (?:ask\w*|check\w*|confirm\w*|bother\w*)(?: (?:me|again|first|anything))*/gi, ' ').trim();
  return all.split(/(?<=[.?!])\s+/).some(s => orderIn(s.trim(), verb));
}
// "You ..." is him talking to Jarvis ("you just send it"), and so is "I'm telling you ...": never a promise.
const PROMISE = /\b(?:i|we|he|she|they)(?:(?:['’]?ll| will| shall| would|['’]?ve| have|['’]?d| had|['’]?m| am|['’]?re| are|['’]?s| is| was| were| can| could| might| may)(?: (?:not|also|just|already|only|now|then|definitely|surely|going to|gonna|about to|been))*| just| already)\s+(?:send|sent|sending|respond\w*|forward\w*|inform\w*|repl(?:y|ied|ying)|tell\w*(?! you\b)|told(?! you\b)|text\w*|e-?mail\w*|mail\w*|messag\w*|whatsapp\w*|writ\w*|answer\w*|post\w*|publish\w*|shar\w*|upload\w*|delet\w*|remov\w*)\b(?:(?!\s(?:and|but|so|then)\b)[^,.;!?])*/gi;
function orderIn(s, verb) {
  if (!s) return false;
  if (/^(?:hey |ok(?:ay)? )?(?:jarvis[, ]+)?(?:should|shall|is it|was|were|why|how|did|do you|have you|what|when|where|who|which|if)\b/i.test(s)) return false;
  if (/\b(don'?t|do not|never|not to|without)\b/i.test(s)) return false;
  // "Haan Ravi, I will send you the file after lunch" is his promise to someone, not an order (30 Dec). "Tell Ravi I will
  // send it" still is one: only the promise itself is taken out.
  return verb.test(s.replace(PROMISE, ' '));
}
// said: his own words. a: the action. label: what the card would say. step: true for a step Jarvis picked himself
// inside a longer task: it must also be about something he named. owner: his own voice was recognised, or he typed.
// loose: probably him (a talk he began, his voice from further away). Enough to send a message or open something, not for
// what can't be taken back.
const SURE = /^(file_delete|code_discard|shutdown|github_do|azure_do|hosting_do|code_pr|guard_fix|run_command|deep_task|social_post)$/;
function allows(said, a, { label = '', step = false, owner = false, loose = false } = {}) {
  if (!said || !a) return false;
  if (loose && SURE.test(a.type) && !(a.type === 'run_command' && harmless(a.command))) return false;
  const all = `${JSON.stringify(a)} ${label}`;
  // Text he dictates may mention money ("tell Ravi I will pay tomorrow"): only what the action does counts.
  const does = /^(email_send|email_reply|notify_reply|social_reply|whatsapp_send|morning_mail_send|support_send|followup_send|type_text|code_change|deep_task)$/.test(a.type) ? '' : all;
  if (MONEY.test(does)) return false;
  if (/^(home|scene)$/.test(a.type) && DOORS.test(all) && !owner) return false;
  if (a.type === 'run_command') return harmless(a.command) && !/^\W*(?:no\b|don'?t|do not|never|stop)/i.test(said);   // looking is also how a question is answered
  let need = NEED[a.type];
  if (a.type === 'github_do') need = { merge: /\bmerge\b/i, close: /\bclose\b/i, comment: V.send, issue: /\b(issue|report|creat\w*|open|add|file)\b/i }[a.kind];
  // A click in an app or on a website he told Jarvis to work in: the same verbs, read from the button.
  if (a.type === 'screen_step') {
    const own = label.match(/\b(uninstall|format|overwrite|replace|empty|accept|agree|approve|withdraw|donate|subscribe|unsubscribe|cancel|deactivate|close account|register|sign ?up|create account|log ?out|sign ?out|restart|shut ?down)\b/i);
    need = /\b(delete|remove|erase|discard)\b/i.test(label) ? V.del
      : /\b(send|reply|submit|post|publish|share|tweet|comment|upload|book|reserve)\b/i.test(label) ? new RegExp(`${V.send.source}|${V.post.source}|\\b(submit|fill|book|reserve|apply|comment|tweet)\\b`, 'i')
      : own ? new RegExp(own[0].replace(/\s+/g, '\\s*'), 'i') : /./;
  }
  if (!need || !isOrder(said, need)) return false;
  if (step && /^(file_delete|morning_mail_send|whatsapp_send|email_send|email_reply|notify_reply|social_reply|social_post|code_discard|github_do|azure_do|hosting_do|deep_task|type_text|keys)$/.test(a.type)) {
    const named = new Set(words(said));
    return words(`${[a.to, a.ref, a.name, a.chat, a.repo, a.project, a.group, a.request].filter(Boolean).join(' ')} ${(a.names || []).join(' ')}`).some(w => named.has(w));
  }
  return true;
}
// "Yes, go ahead" stands for what was just talked about: his request before it, or what Jarvis offered.
const BARE = /^(?:(?:yes|yeah|yep|ok(?:ay)?|sure|go ahead|do it|do that|please|go on|just do it|jarvis|sir|now|right)[\s,.!]*)+$/i;
function saidNow(text, history = []) {
  if (!BARE.test(String(text || '').trim())) return String(text || '');
  const h = history.filter(x => x && !/^\[what I did/.test(x.text || ''));
  const mine = [...h].reverse().find(x => x.role === 'user' && !BARE.test(String(x.text).trim()));
  const last = h.length && h[h.length - 1].role === 'jarvis' ? String(h[h.length - 1].text) : '';
  const offer = (last.match(/\b(?:shall i|should i|do you want me to|want me to|would you like me to)\s+([^?]+)\?/i) || [])[1] || '';
  return [mine ? mine.text : '', offer].filter(Boolean).map(t => t.replace(/[.\s]*$/, '.')).join(' ');
}
// A message he ordered that didn't go out is still his order: "yes, go ahead, it's right there" means that one (31 Dec: he
// was asked again and again). Three minutes, the same kind of action, and never after a "no".
function createUnsent({ now = () => Date.now(), ms = 180000 } = {}) {
  let last = null;
  const NO = /\b(don'?t|do not|no|never|not now|stop|cancel|leave it|forget it|later)\b/i, GO = /^(?:(?:jarvis|okay|ok|sir|now|please|just|and|but|so|see|i said(?: to you)?)[\s,.!]*)*(?:yes|yeah|yep|sure|go ahead|do it|send|try|again|once more|check|look|it'?s|it is|that'?s|that is|there|right)\b/i;
  return {
    failed(type, said) { if (said) last = { type, said, at: now() }; },
    done(type) { if (last && last.type === type) last = null; },
    join(text, said) {
      if (!last || !said) return said; if (now() - last.at > ms) { last = null; return said; }
      if (NO.test(text)) { last = null; return said; }
      return GO.test(String(text).trim()) ? `${said.replace(/[.\s]*$/, '.')} ${last.said}` : said;
    }
  };
}
module.exports = { createUnsent, allows, isOrder, saidNow, harmless, MONEY };
