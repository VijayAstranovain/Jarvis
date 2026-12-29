// He sets himself up (30 Dec: "a disgusting AI where I have to go to settings and do everything").
// - What he can find himself, he finds: Vijay's own websites from his hosting, his YouTube videos by the channel's name.
// - What only an account can give (a private address, a key): he opens the exact page and waits. The moment it is copied
//   there he takes it, checks it, keeps it on this PC, wipes it from the clipboard and says it is done. No settings page.
// - When something fails because a thing isn't connected, he starts connecting it instead of saying "go to Settings".
// - Every setting can be changed by just saying it.
// The clipboard is looked at only while he is waiting for one thing Vijay asked for, and only text of exactly that
// shape is taken; nothing copied is logged or sent to any brain.
const plain = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const joinAnd = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
const cap = s => s && s[0].toUpperCase() + s.slice(1);
const one = re => t => { const m = String(t || '').trim().match(re); return m ? m[0] : null; };

// What can be connected. take: the exact shape of what gets copied there.
const THINGS = {
  calendar: { name: 'calendar', words: /calendar|meetings?/, url: 'https://calendar.google.com/calendar/r/settings', key: 'calendarIcsUrl', take: one(/^https:\/\/calendar\.google\.com\/calendar\/ical\/\S+\/private-[\w-]+\/basic\.ics$/),
    tell: "I've opened your Google Calendar settings. On the left press your calendar's name, then Integrate calendar, and press the copy button beside Secret address in iCal format. I'll take it from there." },
  email: { name: 'mailbox', words: /e-?mail|mail ?box|gmail|\bmail\b/, url: 'https://myaccount.google.com/apppasswords', take: t => { const s = String(t || '').trim(); return /^[a-z]{4}(?:[ \u00a0]?[a-z]{4}){3}$/.test(s) ? s.replace(/[ \u00a0]/g, '') : null; }, needs: 'address',
    tell: "I've opened Google's app password page. Type Jarvis as the name, press Create, and copy the sixteen letters. I'll take it from there." },
  telegram: { name: 'phone', words: /telegram|(?:my )?phone|mobile/, url: 'https://t.me/BotFather', key: 'telegramToken', take: t => { const m = String(t || '').match(/\b\d{8,12}:[A-Za-z0-9_-]{35}\b/); return m ? m[0] : null; },
    tell: "I've opened BotFather in Telegram. Send it newbot, give me any name, and copy the message with the token. I'll take it from there." },
  github: { name: 'GitHub', words: /git ?hub/, url: 'https://github.com/settings/tokens/new?scopes=repo,notifications,read:org&description=Jarvis', take: one(/^(?:ghp_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})$/), tell: "I've opened GitHub with everything filled in. Press Generate token at the bottom, then copy it. I'll take it from there." },
  hostinger: { name: 'Hostinger', words: /hostinger|hosting/, url: 'https://hpanel.hostinger.com/profile/api', take: one(/^[A-Za-z0-9]{40,80}$/), tell: "I've opened Hostinger's key page. Make a new key and copy it. I'll take it from there." },
  groq: { name: 'Groq', words: /groq|grok/, url: 'https://console.groq.com/keys', key: 'groqApiKey', take: one(/^gsk_[A-Za-z0-9]{40,}$/), tell: "I've opened Groq's key page. Press Create API key and copy it. I'll take it from there." },
  openrouter: { name: 'OpenRouter', words: /open ?router/, url: 'https://openrouter.ai/settings/keys', key: 'openrouterApiKey', take: one(/^sk-or-[A-Za-z0-9-]{40,}$/), tell: "I've opened OpenRouter's key page. Create a key and copy it. I'll take it from there." },
  youtube: { name: 'YouTube', words: /you ?tube|channel/, needs: 'channel' },
  website: { name: 'website', words: /web ?sites?|domain/, needs: 'site' }
};
const which = t => { const p = String(t || '').toLowerCase(); return THINGS[p] ? p : Object.keys(THINGS).find(k => THINGS[k].words.test(p)) || ''; };
// An action failed because something isn't connected: which thing. Only messages of his own parts, never a web page's.
const NEEDS = [[/your calendar is(?:n't| not) connected|google refused the calendar address/i, 'calendar'], [/no mailbox is connected|add the mailbox in accounts/i, 'email'], [/no github account is connected|add your github account/i, 'github'], [/no hostinger account is connected/i, 'hostinger'],
  [/youtube is not connected|no social accounts are connected|add your youtube channel/i, 'youtube'], [/(?:need|add) (?:a |your )?(?:free )?groq key/i, 'groq'], [/(?:need|add) (?:an |your )?openrouter key/i, 'openrouter']];
const needFor = e => { const t = String((e && e.message) || e || ''); const n = NEEDS.find(([re]) => re.test(t)); return n ? n[1] : ''; };

// ---- settings by voice: key, what it is, and its shape. LOCKS protect him, so one yes comes first.
const SETTINGS = {
  name: ['what I call you', 'text'], wakeName: ['the name you call me by', 'text'], voiceGender: ['my voice', ['male', 'female']], language: ['the language I listen for', 'text'], humour: ['my humour', [0, 100]], speakReplies: ['speaking my answers', 'bool'], showCards: ['cards on the screen', 'bool'],
  interruptByVoice: ['cutting in while I speak', 'bool'], clap: ['waking by a clap', 'bool'], camera: ['the camera', 'bool'], presence: ['watching for you with the camera', 'bool'], greetOnReturn: ['greeting you when you are back', 'bool'], sceneTalk: ['talking about what I see', 'bool'],
  notifications: ['reading your notifications', 'bool'], speakNotifications: ['speaking your messages', 'bool'], notifyApps: ['the apps whose messages I read', 'text'], quietOnCalls: ['staying quiet on your calls', 'bool'], offerNotesOnCalls: ['offering notes on calls', 'bool'], morningBriefing: ['the morning briefing', 'bool'], briefingTime: ['the morning briefing', 'time'],
  meetingWarnMinutes: ['the warning before a meeting, in minutes', [0, 120]], meetingPrepMinutes: ['the preparation before a meeting, in minutes', [0, 240]], narrateSteps: ['saying each step', 'bool'], initiative: ['bringing things up by myself', 'bool'], waitingHours: ['how long a message may wait, in hours', [0.5, 72]], nightMail: ['your mail in the morning', 'bool'], nightMailTime: ['your mail in the morning', 'time'],
  backupBrains: ['another brain stepping in', 'bool'], followUp: ['staying in the talk after an answer', 'bool'], startWithWindows: ['starting with Windows', 'bool'],
  voiceLock: ['obeying only your voice', 'bool'], voiceApprove: ['saying yes by voice', 'bool'], askBeforeRisky: ['asking before what you did not order', 'bool'], redactSecrets: ['hiding passwords from the brain', 'bool']
};
const LOCKS = new Set(['voiceLock', 'voiceApprove', 'askBeforeRisky', 'redactSecrets']);
const YES = /^(?:on|yes|true|start|enable|1)$/i, NO = /^(?:off|no|false|stop|disable|0)$/i;
function valueOf(key, to) {
  const t = SETTINGS[key][1], s = String(to ?? '').trim();
  if (t === 'bool') { if (YES.test(s)) return true; if (NO.test(s)) return false; throw new Error('On or off?'); }
  if (t === 'time') { const m = s.match(/^(\d{1,2})(?::(\d{2}))?$/); if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw new Error('What time?'); return `${m[1].padStart(2, '0')}:${m[2] || '00'}`; }
  if (t === 'text') { if (!s) throw new Error('What should it be?'); return s.slice(0, 200); }
  if (typeof t[0] === 'string') { if (!t.includes(s.toLowerCase())) throw new Error(`${cap(t.join(' or '))}?`); return s.toLowerCase(); }
  const n = Number(s); if (!s || !Number.isFinite(n)) throw new Error('What number?'); return Math.max(t[0], Math.min(t[1], n));
}

// d: { cfg(), apply(patch), open(url), clip: { read(), clear() }, addMail(address, password), addAccount(kind, secret) -> text, checkKey(kind) -> text, channel(name) -> {id,title}|{names}, sites() -> hosts, reach(host), hasAccount(type), pairLink() -> url,
//      ask(text) -> yes?, tell(text), free(), state (file helpers) load(), save(o), log, now, wait }
function createSelfSetup(d) {
  const now = d.now || Date.now, log = d.log || (() => {}), wait = d.wait || (ms => new Promise(r => setTimeout(r, ms)));
  let waiting = null, asked = '', last = null;

  async function connect({ what = '', value = '' } = {}) {
    let kind = which(what) || (asked && value ? asked : ''); if (!kind) throw new Error('What should I connect? Your calendar, mail, phone, YouTube channel, GitHub or a website');
    const th = THINGS[kind], v = String(value || '').trim();
    if (kind === 'website') { asked = kind; if (!v) return 'Which website should I watch?'; asked = ''; return d.watchSite(v); }
    if (kind === 'youtube') {
      if (!v) { asked = kind; return "What's the channel called?"; } asked = '';
      const c = await d.channel(v); if (!c || !c.id) return c && c.names && c.names.length ? `I found ${joinAnd(c.names.slice(0, 3))}, but not ${v}. Which one is yours?` : `I can't find a channel called ${v}. Say its at-name, the one with the at sign.`;
      const have = String(d.cfg().youtubeChannels || '').split(',').map(x => x.trim()).filter(Boolean).filter(x => !x.startsWith(c.id)); have.push(`${c.id}|${String(c.title).replace(/[|,]/g, ' ')}`);
      d.apply({ youtubeChannels: have.slice(-8).join(', ') }); return `Done. I'm watching ${c.title} on YouTube, and I'll tell you when a video takes off.`;
    }
    if (kind === 'email') { const m = v.toLowerCase().replace(/\s+at\s+(?:the rate(?: of)?\s+)?/g, '@').replace(/\s+dot\s+/g, '.').replace(/\s+/g, ''); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { asked = kind; return 'Which mail address?'; } asked = ''; waiting = { address: m }; }
    if (waiting && waiting.kind === kind && now() < waiting.until) return `I'm still waiting for you to copy it. ${th.tell.replace(/^I've opened [^.]*\. /, '')}`;
    const mine = waiting = { ...(kind === 'email' ? waiting : {}), kind, until: now() + 6 * 60000 }; let before = ''; try { before = String(d.clip.read() || ''); } catch {}
    await d.open(th.url); last = watch(mine, th, before).catch(e => { log('connect: ' + e.message); }); log('connecting: ' + kind);
    return th.tell;
  }
  async function watch(mine, th, before) {
    let prev = before;
    while (waiting === mine && now() < mine.until) {
      await wait(700); let t = ''; try { t = String(d.clip.read() || ''); } catch {} if (t === prev) continue; prev = t;
      const got = t.length < 2000 ? th.take(t) : null; if (!got) continue;
      if (waiting !== mine) return; waiting = null; try { d.clip.clear(t); } catch {}
      let out; try { out = await finish(mine, th, got); } catch (e) { out = `That didn't work: ${String(e.message).replace(/\.$/, '')}. Say connect my ${th.name} and we'll do it again.`; log(`connect ${mine.kind}: ${e.message}`); }
      await d.tell(out); return;
    }
    if (waiting === mine) { waiting = null; log('connecting: nothing was copied'); }
  }
  async function finish(mine, th, got) {
    if (mine.kind === 'email') return d.addMail(mine.address, got);
    if (th.key) {
      const old = d.cfg()[th.key] || ''; d.apply({ [th.key]: got });
      try { const t = await d.checkKey(mine.kind); if (mine.kind === 'telegram') { const link = await d.pairLink(); if (link) { await d.open(link); return "Got it. One last thing: press Start in the Telegram chat I've opened, and I'm on your phone."; } } return t || `Done. Your ${th.name} is connected.`; }
      catch (e) { d.apply({ [th.key]: old }); throw e; }   // what worked before is put back
    }
    return d.addAccount(mine.kind, got);
  }

  // What is still missing, the most useful first.
  function gaps() {
    const c = d.cfg(), out = [];
    if (!d.hasAccount('email')) out.push('email'); if (!c.calendarIcsUrl) out.push('calendar'); if (!c.telegramChatId) out.push('telegram'); if (!c.youtubeChannels && !c.youtubeChannel) out.push('youtube'); return out;
  }
  const SAY = { email: 'your mail', calendar: 'your calendar', telegram: 'your phone', youtube: 'your YouTube channel' };
  function missing() { const g = gaps(); if (!g.length) return 'Everything I need is connected.'; asked = ''; return `${cap(joinAnd(g.map(k => SAY[k])))} ${g.length === 1 ? "isn't" : "aren't"} connected yet. Say "connect ${g[0] === 'youtube' ? 'my YouTube channel' : g[0] === 'telegram' ? 'my phone' : SAY[g[0]].replace('your', 'my')}" and I'll open it for you.`; }

  async function set({ setting = '', to = '' } = {}) {
    const key = SETTINGS[setting] ? setting : Object.keys(SETTINGS).find(k => plain(SETTINGS[k][0]) === plain(setting) || k.toLowerCase() === plain(setting).replace(/ /g, '')); if (!key) throw new Error("I don't have a setting for that yet");
    const v = valueOf(key, to), [say, type] = SETTINGS[key];
    if (LOCKS.has(key) && v === false && !await d.ask(`Turning off ${say} makes me less safe: ${key === 'voiceLock' ? 'anyone in the room could give me orders' : key === 'redactSecrets' ? 'passwords in what I read would reach the brain' : key === 'askBeforeRisky' ? 'I would do risky things without asking you' : 'you would have to tap yes on the screen'}. Shall I turn it off?`)) return 'Okay, it stays on.';
    d.apply({ [key]: v, ...(key === 'briefingTime' ? { morningBriefing: true } : key === 'nightMailTime' ? { nightMail: true } : {}) });
    return type === 'bool' ? `Done. ${cap(say)} is ${v ? 'on' : 'off'}.` : type === 'time' ? `Done. ${cap(say)} is at ${v} now.` : `Done. ${cap(say)} is ${v} now.`;
  }

  // Once after he is installed: what he can find by himself. Said in one breath, once.
  async function byHimself() {
    const st = d.load() || {}; if (st.done === 1) return; const news = [];
    const known = new Set(String(st.sites || '').split(',').filter(Boolean)), mine = String(d.cfg().watchSites || '').split(/[\s,]+/).filter(Boolean), fresh = [];
    for (const h of (await d.sites().catch(() => [])).slice(0, 30)) { if (known.has(h) || mine.includes(h) || fresh.length >= 12) continue; known.add(h); if (await d.reach(h).catch(() => false)) fresh.push(h); }   // only those that open now: a parked name is not "down"
    if (fresh.length) { d.apply({ watchSites: mine.concat(fresh).join(', ') }); news.push(`I found ${fresh.length === 1 ? fresh[0] : `${fresh.length} of your websites`} and I'm watching ${fresh.length === 1 ? 'it' : 'them'}`); }
    d.save({ ...st, sites: [...known].join(',') });
    for (let i = 0; i < 240 && !await d.free(); i++) await wait(30000);
    d.save({ ...st, sites: [...known].join(','), done: 1 }); const g = gaps();
    if (news.length || g.length) await d.tell(`${d.cfg().name || 'Sir'}, ${news.length ? `I've set myself up. ${joinAnd(news)}. ` : 'you don\'t need the settings page any more, just tell me. '}${g.length ? missing() : ''}`.trim());
  }
  return { connect, set, missing, gaps, byHimself, waiting: () => waiting, settled: () => last, stop: () => { waiting = null; } };
}
module.exports = { createSelfSetup, needFor, which, THINGS, SETTINGS, valueOf };
