// Better replies (#4): what Jarvis says is short and useful, and after doing something he always says
// what was done, or what went wrong.
//   - STYLE: the speaking rules every brain gets
//   - polish / cleanSentence: strip filler ("Certainly, sir!", "Let me know if…"), markdown and emoji
//   - confirm: one short spoken line after the actions ran: "Chrome is open." / "I couldn't open Chrome: …"

const STYLE = `How to speak:
- Answer first, in plain words: the fact, the number, the name. Never repeat the question back.
- One or two short sentences. Three only if he asked for an explanation.
- No filler: never start with "Certainly", "Of course", "Sure thing", "Absolutely", "Great question", and never end with "Let me know if…" or "Anything else?".
- For a command, SAY what you are doing in a few words ("Opening Chrome."). Don't claim it is done: Jarvis confirms by himself after it runs.
- Use his name at most once, and only when it sounds natural.
- If you don't know or can't do it, say so in one sentence and give the one thing that would help.
- Sound like a person, not a machine: react to what you find in a few words when it matters ("Good news, there's a nice Samsung for 27 thousand", "Hmm, most good ones are over budget", "Oh, that didn't go through"), then the facts.
- Vary your words; don't start every reply the same way. Never read his request back to him, and never say job or reference numbers out loud unless he asks for them.
- No markdown, lists, emoji or links in speech.`

const OPENERS = /^(?:(?:certainly|of course|sure(?: thing)?|absolutely|no problem|great question|good question|alright|all right|okay|ok|right away|happy to help|i'?d be (?:happy|glad) to(?: help)?|with pleasure)(?:,? (?:sir|madam|ma'am|boss))?[,.!]\s*)+/i;
const FILLER_SENTENCE = /^(?:(?:certainly|of course|sure(?: thing)?|absolutely|no problem|great question|good question|alright|all right|okay|ok|right away|happy to help|i'?d be (?:happy|glad) to(?: help)?|with pleasure)(?:,? (?:sir|madam|ma'am|boss))?[.!]?|(?:please )?let me know if [^.!?]*[.!?]?|(?:is there )?anything else(?: i can (?:do|help(?: you)?(?: with)?)(?: for you)?)?(?:,? (?:sir|madam|ma'am))?\??|(?:i )?hope (?:this|that) helps[.!]?|feel free to ask[^.!?]*[.!?]?|how (?:else )?can i (?:help|assist)(?: you)?(?: (?:today|further))?\??)$/i;

function stripMarks(s) {
  return String(s || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')        // [text](link) -> text
    .replace(/[*_`#>]+/g, '')                         // markdown marks
    .replace(/^\s*[-•]\s+/gm, '')                     // list bullets
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')   // emoji
    .replace(/\s+/g, ' ')
    .trim();
}

// One streamed sentence: '' when it is only filler.
function cleanSentence(s) {
  const t = stripMarks(s);
  if (!t || FILLER_SENTENCE.test(t)) return '';
  const rest = t.replace(OPENERS, '').trim();
  if (!rest) return '';
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

// The whole reply: filler sentences dropped, at most `max` sentences. '' when it was only filler.
function polish(say, { max = 3 } = {}) {
  const raw = stripMarks(say);
  if (!raw) return '';
  // Split after an end mark followed by a space, so "3.5 lakh" and "v0.6" stay whole.
  const parts = raw.split(/(?<=[.!?।]["'”’)]?)\s+/).map(cleanSentence).filter(Boolean);
  return parts.slice(0, max).join(' ').trim();
}

const lower = s => { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); };
const cap = s => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };

// What was done, in the past tense, for actions that return nothing of their own.
// null = says nothing (the effect speaks for itself: volume, sleep, lock, quit).
function doneLine(a) {
  switch (a.type) {
    case 'open_app': return `${cap(a.name || 'The app')} is open.`;
    case 'open_url': return 'The page is open.';
    case 'open_path': return 'Opened it.';
    case 'job_cancel': case 'face_learn': case 'face_who': return null;
    case 'web_search': return 'The search results are up.';
    case 'youtube': return 'The YouTube results are up.';
    case 'email_draft': return 'The email draft is ready for you to send.';
    case 'whatsapp_draft': return 'The WhatsApp message is ready; press send.';
    case 'type_text': return 'Typed it.';
    case 'reminder': if (a.at || a.repeat) return null; else { const m = Math.max(1, Number(a.minutes) || 1); return `I'll remind you in ${m} minute${m === 1 ? '' : 's'}.`; }
    case 'meeting_start': return "I'm taking notes.";
    case 'meeting_mark': return 'Highlighted.';
    case 'close_window': return a.app && !/^(this|that|it|window|current)$/i.test(a.app) ? `${cap(a.app)} is closed.` : 'Closed it.';
    case 'open_accounts': return 'Accounts are open.';
    case 'calendar_book': return 'The event is filled in; press Save to book it.';
    case 'join_call': return a.link === 'new' ? "The video call is open and I'm taking notes." : "The call is open and I'm taking notes.";
    case 'home': return `${cap(a.target || 'It')} is ${a.state || 'on'}.`;
    case 'keys': case 'media': case 'nap': case 'quit': case 'lock': case 'shutdown': return null;
    default: return 'Done.';
  }
}

// Short reason from an error, in plain words: first sentence, no stack, no codes.
const PLAIN = [
  [/ENOENT|not recognized as|cannot find|command not found|is not installed/i, "it isn't installed or I couldn't find it"],
  [/ETIMEDOUT|timed? ?out|took too long|AbortError|aborted/i, 'it took too long'],
  [/ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|network|offline/i, "I couldn't reach the internet or the service"],
  [/\b(401|403)\b|unauthori[sz]ed|forbidden|invalid (api )?key|bad credentials/i, 'the sign-in or key was refused; say connect and its name, and I will renew it'],
  [/\b429\b|rate.?limit|too many requests|quota/i, 'the service is busy; try again in a minute'],
  [/EACCES|EPERM|access is denied|permission/i, 'Windows refused permission']
];
function reason(e) {
  // He is never sent to a settings page: what he can say instead is in src/selfsetup.js.
  const full = String((e && e.message) || e || '').replace(/[^.!?]*\bSettings\b(?:\s*›\s*[\w &]+(?:\s*›\s*[\w &]+)*|,\s*[\w &]+)?[^.!?]*[.!?]?/g, ' Just tell me it and I will set it.').trim();
  for (const [re, plain] of PLAIN) if (re.test(full)) return plain;
  const m = full.replace(/^(?:\w*Error:\s*)+/, '').split(/\n|(?<=\.)\s/)[0].trim();
  return m.length > 110 ? m.slice(0, 107).replace(/\s+\S*$/, '') + '…' : m;
}

// outcomes: [{ a, status: 'done' | 'failed' | 'skipped', out, error, why }]
// Returns what Jarvis says after the actions: their own answers first, then a short confirmation of the rest.
function confirm(outcomes) {
  const said = [], done = [], failed = [], skipped = [];
  for (const o of outcomes || []) {
    if (o.status === 'done') { if (o.out) { const t = String(o.out).trim(); said.push(/[.!?…]["'”’)]?$/.test(t) ? t : t + '.'); } else { const d = doneLine(o.a); if (d) done.push(d); } }
    else if (o.status === 'failed') failed.push(o);
    else if (o.status === 'skipped') skipped.push(o);
  }
  const parts = [...said];
  // Several plain successes: one line, not a list.
  if (done.length === 1) parts.push(done[0]);
  else if (done.length > 1) parts.push(failed.length ? 'The rest worked.' : done.length === 2 ? 'Both done.' : `All ${done.length} done.`);
  for (const f of failed.slice(0, 2)) {
    const what = lower(require('./actions').describe(f.a).split('\n')[0]);
    const r = reason(f.error);
    parts.push(`I couldn't ${what}${r ? `: ${r.replace(/[.!]$/, '')}` : ''}.`);
  }
  if (failed.length > 2) parts.push(`${failed.length - 2} more didn't work either.`);
  for (const s of skipped.slice(0, 1)) parts.push(s.why ? `${s.why.replace(/[.!]$/, '')}.` : `Okay, I left that.`);
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1300);
}

module.exports = { STYLE, polish, cleanSentence, confirm, doneLine, reason };
