// Like me (#84): Jarvis thinks, writes and decides the way Vijay does.
// - About him: who he is, his company and products, the people who matter, his hours and priorities (he writes it,
//   or tells Jarvis by voice).
// - His style: a short profile of how he writes, learned from messages he has already sent (his sent mail, plus
//   anything he pastes or dictates). Every draft, reply, follow-up and post is written in it.
// - His choices: each yes or no he gives on a card. Next time the same kind of thing comes up, the card says what he
//   did before ("You said yes the last 3 times"), so most decisions take one tap. It never answers for him: risky
//   actions still wait for his own yes.
// Everything is kept in one file on this PC; Settings › Like me shows it and can wipe it.
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const MAX_SAMPLES = 60, MAX_DECISIONS = 400;

// What a decision is "about", so like things are compared: the kind of action and who or what it touches.
function decisionKey(a = {}) {
  const who = a.to || a.name || a.app || a.target || a.repo || a.platform || a.kind || a.mode || '';
  const norm = String(who).toLowerCase().replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}@. ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const kind = a.type === 'azure_do' || a.type === 'hosting_do' || a.type === 'github_do' ? `${a.type}:${a.kind || ''}` : a.type;
  return `${kind}|${norm}`.slice(0, 120);
}
const KIND_SAY = {
  email_send: 'sending this kind of email', email_reply: 'replies like this', notify_reply: 'replies like this', followup_send: 'follow-ups like this',
  social_reply: 'comment replies like this', social_post: 'posts like this', run_command: 'commands like this', file_delete: 'deleting files like this',
  github_do: 'this on GitHub', azure_do: 'this on Azure', hosting_do: 'this on Hostinger', shutdown: 'this', lock: 'locking the PC', deep_task: 'big jobs like this'
};

// Sent mail -> plain sentences he wrote: quoted replies, signatures and forwarded parts cut away.
function ownWords(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) continue;
    if (/^\s*(on .+wrote:|-----\s*original message|from: .+|sent from my |-- ?$|begin forwarded message)/i.test(l)) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function createTwin({ file, now = () => Date.now() }) {
  const empty = () => ({ about: '', style: '', samples: [], decisions: [], learnedAt: 0 });
  const load = () => { try { return { ...empty(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return empty(); } };
  const save = d => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  const edit = fn => { const d = load(); fn(d); save(d); return d; };

  function habit(a) {
    const key = decisionKey(a);
    const past = load().decisions.filter(d => d.key === key).slice(-5);
    if (!past.length) return null;
    const last = past[past.length - 1];
    const streak = past.slice().reverse().findIndex(d => d.ok !== last.ok);
    const n = streak === -1 ? past.length : streak;
    const what = KIND_SAY[a.type] || 'this';
    const text = n >= 2 ? `You said ${last.ok ? 'yes' : 'no'} to ${what} the last ${n} times.` : `Last time you said ${last.ok ? 'yes' : 'no'} to ${what}.`;
    return { ok: last.ok, n, text };
  }

  return {
    data: () => { const d = load(); return { about: d.about, style: d.style, samples: d.samples.length, decisions: d.decisions.length, learnedAt: d.learnedAt }; },
    ready: () => { const d = load(); return Boolean(d.about || d.style); },
    setAbout: text => edit(d => { d.about = String(text || '').slice(0, 4000).trim(); }).about,
    // "Remember that I never take calls before 10" -> one more line about him.
    addAbout: line => edit(d => { const l = clip(line, 300); if (l && !d.about.includes(l)) d.about = (d.about ? d.about + '\n' : '') + '- ' + l; }).about,
    setStyle: text => edit(d => { d.style = String(text || '').slice(0, 3000).trim(); }).style,
    addSamples(texts) {
      const add = [].concat(texts || []).map(t => ownWords(t)).map(t => t.slice(0, 1500)).filter(t => t.split(/\s+/).length >= 4);
      return edit(d => { for (const t of add) if (!d.samples.includes(t)) d.samples.push(t); d.samples = d.samples.slice(-MAX_SAMPLES); }).samples.length;
    },
    // His writing -> a short style profile, written by his brain. Needs a few real messages to go on.
    async learn(summarize) {
      const d = load();
      if (d.samples.length < 3) throw new Error('I need a few of your own messages first: connect a mailbox in Accounts, or paste some in Settings, Like me.');
      const text = d.samples.slice(-40).map((s, i) => `--- message ${i + 1}\n${s}`).join('\n');
      const style = String(await summarize(text)).trim();
      if (!style) throw new Error("I couldn't work out your style from those messages.");
      edit(x => { x.style = style.slice(0, 3000); x.learnedAt = now(); });
      return style;
    },
    record(a, ok) { if (!a || !a.type) return; edit(d => { d.decisions.push({ key: decisionKey(a), type: a.type, ok: Boolean(ok), at: now() }); d.decisions = d.decisions.slice(-MAX_DECISIONS); }); },
    habit,
    forgetChoices: () => edit(d => { d.decisions = []; }).decisions.length,
    // What the brain is told, every time.
    context(name = 'sir') {
      const d = load();
      const parts = [];
      if (d.about) parts.push(`About ${name} (think the way he would):\n${clip(d.about, 2500)}`);
      if (d.style) parts.push(`How ${name} writes (write every draft, reply, follow-up and post in this style, as him; your own spoken replies stay as Jarvis):\n${clip(d.style, 1500)}`);
      const tally = {};
      for (const x of d.decisions.slice(-200)) { const t = tally[x.type] || (tally[x.type] = { yes: 0, no: 0 }); t[x.ok ? 'yes' : 'no']++; }
      const habits = Object.entries(tally).filter(([, t]) => t.yes + t.no >= 3).map(([k, t]) => `${k}: yes ${t.yes}, no ${t.no}`);
      if (habits.length) parts.push(`His past choices on actions that needed his OK (to suggest what he would do; never to skip asking): ${habits.join('; ')}`);
      return parts.join('\n\n');
    }
  };
}

// The instruction his brain gets to turn his messages into a style profile.
const STYLE_PROMPT = 'Describe how this person writes, so someone else can write exactly like him. Six to ten short lines starting with "- ": greeting and sign-off he uses, length, tone (formal or casual), words and phrases he repeats, how he asks for things and says no, languages he mixes (English, Telugu, Hindi), emoji and punctuation habits. Base it only on the messages; no names, numbers or private details from them.';

module.exports = { createTwin, decisionKey, ownWords, STYLE_PROMPT };
