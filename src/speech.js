// Voice in and out: wake word, listening, transcription, speaking, and call detection.
const { spawn, execFile } = require('child_process');
const path = require('path');
const { synthesize, genderOf } = require('./voice');
const { splitSentences, speakParts } = require('./lag');
const lang = require('./lang');
const { order: hearingOrder } = require('./localhear');

function psFile(scriptsDir, name, env) {
  return spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptsDir, name)],
    { windowsHide: true, env: { ...process.env, ...env } });
}

function lineReader(proc, onLine) {
  let buf = '';
  proc.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine(line); }
  });
}

// Friendly names for apps that hold the microphone. Jarvis's own processes are ignored.
const CALL_APPS = [
  [/whatsapp/i, 'WhatsApp'], [/teams/i, 'Teams'], [/zoom/i, 'Zoom'], [/skype/i, 'Skype'], [/discord/i, 'Discord'],
  [/slack/i, 'Slack'], [/webex/i, 'Webex'], [/telegram/i, 'Telegram'], [/phoneexperiencehost|yourphone|phonelink/i, 'Phone Link'],
  [/chrome|msedge|firefox|brave|opera/i, 'browser']
];
const OWN = /electron\.exe$|jarvis|powershell|pwsh|python|audiodg|voiceaccess|soundrecorder|claude|anthropic|chatgpt|openai|copilot/i;   // talking to another assistant is not a call with people (24 Dec)
function callAppsFrom(lines) {
  const apps = new Set();
  for (const raw of lines) {
    const name = String(raw).trim();
    if (!name || OWN.test(name)) continue;
    const hit = CALL_APPS.find(([re]) => re.test(name));
    apps.add(hit ? hit[1] : path.basename(name.replace(/#/g, '\\')).replace(/\.exe$/i, ''));
  }
  return [...apps];
}

// Another assistant holding the microphone: Claude, ChatGPT, Copilot (not Jarvis himself).
const assistantIn = lines => lines.some(l => /claude|anthropic|chatgpt|openai|copilot/i.test(l));

// onTalking(kind): 'natural' or 'windows' while his voice plays, null when it stops (the overlay listens for you talking over him).
function createSpeech(scriptsDir, getConfig, isQuiet, log, player = null, onTalking = () => {}, local = null) {
  let assistant = false, speaker = null, wake = null, live = null, speakId = 0, wakeHandler = null, epoch = 0;

  function windowsVoice(text) {
    return new Promise(resolve => {
      const cfg = getConfig();
      speaker = psFile(scriptsDir, 'speak.ps1', { JARVIS_GENDER: genderOf(cfg), ...(cfg.voice ? { JARVIS_VOICE: cfg.voice } : {}) });
      speaker.on('close', () => { speaker = null; resolve(); });
      speaker.on('error', () => resolve());
      speaker.stdin.end(text, 'utf8');
    });
  }

  // Voices made ahead: the small things he says all the time are kept, and an answer's first words are made while
  // the "Hmm" before them still plays.
  const kept = new Map(), ahead = new Map(), keyOf = (s, cfg) => `${cfg.voiceProvider || 'auto'}|${genderOf(cfg)}|${s}`;
  const make = (s, cfg) => {
    const k = keyOf(s, cfg); if (kept.has(k)) return Promise.resolve(kept.get(k));
    const a = ahead.get(k); if (a) { ahead.delete(k); return a; } return synthesize(s, cfg, { log }).catch(e => e);
  };
  function prepare(text) { const cfg = getConfig(), s = player && cfg.speakReplies && !isQuiet() && speakParts(text)[0]; if (!s) return; const k = keyOf(s, cfg); if (kept.has(k) || ahead.has(k)) return; if (ahead.size > 6) ahead.clear(); ahead.set(k, synthesize(s, cfg, { log }).catch(e => e)); }
  async function keep(list) { for (const s of list) { const cfg = getConfig(), k = keyOf(s, cfg); if (!player || kept.has(k) || cfg.voiceProvider && !/^(auto|pc)$/.test(cfg.voiceProvider)) continue; const a = await synthesize(s, cfg, { log }).catch(() => null); if (a && a.bytes) { if (kept.size > 60) kept.clear(); kept.set(k, a); } } }   // free voice only: nothing paid is made ahead
  const isKept = s => kept.has(keyOf(s, getConfig()));

  // Natural voice when one is set up (played in the overlay, which moves the mouth to it); Windows voice otherwise.
  // One sentence at a time: the next sentence's voice is made while this one plays, so the first word comes sooner.
  // Returns what was used: { provider, voice, fallback } (fallback: why the natural voice wasn't used).
  // force: speak even when replies are off or he's keeping quiet (the Preview button).
  async function speak(text, { onStart, force = false } = {}) {
    cut();
    const cfg = getConfig();
    if (!text || (!force && (!cfg.speakReplies || isQuiet()))) return null;
    const used = { provider: 'windows', voice: genderOf(cfg) + ' Windows voice', fallback: '' };
    const id = ++speakId;
    let started = false;
    const begin = () => { if (!started) { started = true; onStart && onStart(used); } };
    if (player) {
      const parts = speakParts(text);
      let next = make(parts[0], cfg), i = 0;
      for (; i < parts.length; i++) {
        saying = { id, parts, i };
        const audio = await next;
        if (id !== speakId) return used;                  // something newer started meanwhile
        if (!audio || audio instanceof Error) { if (audio) { used.fallback = audio.message; log('natural voice failed, using the Windows voice: ' + audio.message); } break; }
        if (i === 0) { used.provider = audio.provider; used.voice = audio.voice; }
        next = i + 1 < parts.length ? make(parts[i + 1], cfg) : null;
        begin();
        if (paused) await paused.done;
        if (id !== speakId) return used;
        talking('natural');
        await player.play(audio);
        if (id !== speakId) return used;
      }
      if (i >= parts.length) { if (id === speakId) { talking(null); saying = null; } return used; }
      if (i > 0) used.provider += ' + windows';
      text = parts.slice(i).join(' ');
    }
    begin();
    talking('windows');
    saying = { id, parts: [text], i: 0 };
    await windowsVoice(text);
    if (id === speakId) { talking(null); saying = null; }
    return used;
  }
  // What he was in the middle of saying when someone made him stop: that sentence and the rest.
  let saying = null, unsaid = { text: '', at: 0 };
  let talkingNow = null;
  function talking(kind) { if (kind === talkingNow) return; talkingNow = kind; try { onTalking(kind); } catch {} }
  // Someone made a sound while he talks: he holds his breath, and goes on from the same word if it wasn't his boss.
  // Only the natural voice can pause; the Windows voice has to stop.
  let paused = null;
  function pauseSpeaking() { if (paused) return true; if (talkingNow !== 'natural' || !player || !player.pause) return false; let end; const done = new Promise(r => { end = r; }); paused = { done, end }; player.pause(); return true; }
  function resumeSpeaking() { if (!paused) return false; const p = paused; paused = null; player.resume(); p.end(); return true; }
  function cut() { talking(null); speakId++; if (paused) { const p = paused; paused = null; p.end(); } if (speaker) { speaker.kill(); speaker = null; } if (player) player.stop(); }
  // "stop" from outside: also ends any sentences still waiting their turn.
  function stopSpeaking() { epoch++; if (saying && saying.id === speakId) unsaid = { text: saying.parts.slice(saying.i).join(' '), at: Date.now() }; saying = null; cut(); }

  function startWake(onWake, name = 'Jarvis') {
    stopWake();
    wakeHandler = onWake;
    let restarts = 0;
    const launch = () => {
      wake = psFile(scriptsDir, 'wake.ps1', { JARVIS_WAKE_NAME: String(name || 'Jarvis').replace(/[^\p{L} '-]/gu, '').trim() || 'Jarvis' });
      lineReader(wake, line => {
        if (line.startsWith('WAKE')) onWake(parseFloat(line.slice(5)) || undefined);
        else if (line.startsWith('READY')) log('wake word listening (' + line.slice(6) + ')');
        else if (line.startsWith('NEAR')) log('wake word: almost (' + line.slice(5) + ')');
        else if (line.startsWith('ERROR')) log('Wake word unavailable: ' + line.slice(6));
      });
      if (wake.stderr) wake.stderr.on('data', d => log('wake word error: ' + String(d).trim().slice(0, 300)));
      wake.on('close', code => { log('wake word listener stopped (' + code + ')'); if (wake && code !== null && code !== 2 && restarts++ < 5) setTimeout(launch, 3000); });
    };
    launch();
  }
  function stopWake() { if (wake) { const w = wake; wake = null; w.kill(); } }

  // Meeting notes without a Whisper key: continuous Windows dictation from the mic.
  function startLiveDictation(onLine) {
    stopLiveDictation();
    live = psFile(scriptsDir, 'dictate-live.ps1');
    lineReader(live, line => {
      if (line.startsWith('LINE ')) onLine(line.slice(5));
      else if (line.startsWith('ERROR')) log('Live dictation failed: ' + line.slice(6));
    });
  }
  function stopLiveDictation() { if (live) { const l = live; live = null; l.kill(); } }

  // Offline fallback: Windows dictation for one sentence.
  // The wake-word listener and this one would fight over the microphone, so the wake word pauses while you talk.
  function listenOffline() {
    const hadWake = Boolean(wake);
    if (hadWake) stopWake();
    return listenOnce().finally(() => { if (hadWake && wakeHandler) startWake(wakeHandler); });
  }
  function listenOnce() {
    return new Promise((resolve, reject) => {
      const p = psFile(scriptsDir, 'listen.ps1');
      let out = '', err = '';
      p.stdout.on('data', d => { out += d; });
      p.stderr.on('data', d => { err += d; });
      p.on('close', code => code === 0 ? resolve(out.trim()) : reject(new Error(err.trim() || 'Could not listen')));
    });
  }

  // Whisper transcription (Groq or OpenAI). Handles English, Telugu, Hindi and mixed speech.
  // On Auto the language is detected per clip and checked (src/lang.js): a doubtful guess is heard again
  // with the language used last, so English stays English. Never translated.
  let lastLanguage = 'en';
  // Only sounds, no words: woo-hoo, woof, ha ha, hmm, [music], or Whisper's stock filler for silence.
  function notSpeech(t) {
    const x = String(t || '').toLowerCase().replace(/[\[\(].*?[\]\)]/g, ' ').replace(/[^a-z\u0900-\u0d7f' ]+/g, ' ').trim();
    if (!x) return true;
    if (/^(thank you|thanks for watching|thank you for watching|you|bye|subtitles by.*)$/.test(x)) return true;
    return x.split(/\s+/).every(w => /^(woo+|hoo+|woof+|wo+f|ruff|arf|bark+|bow|wow+|ha+|ah+|oh+|uh+|um+|hm+|mm+|huh|whoa|yay|la+|na+|o+|a+|ooh|aah|hey)$/.test(w));
  }
  // Which online hearing engines to try, in order: Groq whisper-large-v3, then whisper-large-v3-turbo (Groq counts
  // its limit separately), then OpenAI when there's a key (never for wake clips: those are every sound near the PC
  // and would cost him money). An engine that answered 429 rests until Groq says it's free again.
  const resting = {};
  let lastEngine = '';
  const available = (purpose, now = Date.now()) => hearingEngines(getConfig(), purpose).filter(e => !(resting[e.id] > now));
  async function whisperWith(engine, buffer, { name, type }, language) {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type }), name);
    form.append('model', engine.model);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (language) form.append('language', language);
    const res = await fetch(engine.url, { method: 'POST', headers: { Authorization: `Bearer ${engine.key}` }, body: form });
    if (!res.ok) {
      const err = new Error(`Transcription failed (${res.status})`);
      err.status = res.status;
      const after = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : NaN);
      err.retryMs = restMs(res.status, after);
      throw err;
    }
    return res.json();
  }
  async function whisper(buffer, file, language, purpose = 'command') {
    const tries = available(purpose);
    if (!tries.length) throw restingError();
    let data = null, failures = [];
    for (const engine of tries) {
      try { data = await whisperWith(engine, buffer, file, language); lastEngine = engine.id; break; }
      catch (e) {
        failures.push(e);
        if (e.retryMs) { resting[engine.id] = Date.now() + e.retryMs; log(`hearing: ${engine.id} is rate-limited (${e.status}); resting it for ${Math.round(e.retryMs / 1000)} s`); }
        else log(`hearing: ${engine.id} failed: ${e.message}`);
      }
    }
    if (!data) throw failures.every(e => e.retryMs) ? restingError() : failures[failures.length - 1];
    // Barks, claps, music and the TV come back as "Woo-hoo!" or "Thank you.": drop the parts Whisper itself says aren't speech.
    if (Array.isArray(data.segments) && data.segments.length) {
      const real = data.segments.filter(sg => !(sg.no_speech_prob > 0.5 && sg.avg_logprob < -0.6) && !(sg.avg_logprob < -1.2));
      if (real.length < data.segments.length) data.text = real.map(sg => sg.text || '').join('').trim();
    }
    if (notSpeech(data.text)) { if (data.text) log('ignored noise: ' + JSON.stringify(String(data.text).slice(0, 60))); data.text = ''; }
    return { text: String(data.text || '').trim(), language: lang.codeOf(data.language) || language || '', confidence: lang.confidenceOf(data) };
  }
  function restingError() {
    const e = new Error('Online hearing is resting (429)');
    e.code = 'RESTING'; e.status = 429;
    return e;
  }
  // purpose 'wake': a clip checked for his name. Groq only, and heard once (no language re-check): half the calls.
  // pcm (16 kHz samples of the same clip) lets hearing on this PC take it: first for wake checks, and whenever
  // online hearing is rate-limited, failing or has no key (src/localhear.js).
  const localReady = pcm => Boolean(local && pcm && pcm.length && local.isReady() && getConfig().localHearing !== false);
  async function transcribe(buffer, { name = 'speech.webm', type = 'audio/webm', purpose = 'command', pcm = null } = {}) {
    const cfg = getConfig();
    const plan = hearingOrder(cfg, purpose, { onlineUsable: hasKey() && available(purpose).length > 0, localReady: localReady(pcm) });
    if (!plan.includes('local')) return transcribeOnline(buffer, { name, type, purpose });
    let last = null;
    for (const step of plan) {
      try {
        if (step === 'online') return await transcribeOnline(buffer, { name, type, purpose });
        const t0 = Date.now();
        let text = await local.transcribe(pcm);
        if (notSpeech(text)) { if (text) log('ignored noise: ' + JSON.stringify(text.slice(0, 60))); text = ''; }
        lastEngine = 'this PC (parakeet)';
        if (purpose !== 'wake') log(`hearing: heard on this PC in ${Date.now() - t0} ms`);
        return text;
      } catch (e) { last = e; log(`hearing: ${step === 'local' ? 'this PC' : 'online'} failed: ${e.message}`); }
    }
    throw last || restingError();
  }
  async function transcribeOnline(buffer, { name, type, purpose }) {
    const cfg = getConfig();
    const file = { name, type };
    if (cfg.language && cfg.language !== 'auto') return (await whisper(buffer, file, cfg.language, purpose)).text;
    const first = await whisper(buffer, file, '', purpose);
    if (!first.text || purpose === 'wake') return first.text;
    const again = lang.recheck(first, lastLanguage);
    let heard = first;
    if (again) {
      const second = await whisper(buffer, file, again.language).catch(e => { log('language re-check failed: ' + e.message); return null; });
      heard = lang.choose(first, second, again.why);
      log(`language: ${again.why}; heard again as ${again.language}; kept ${heard === first ? 'the first' : 'the re-check'}`);
    }
    if (lang.ALLOWED.includes(heard.language)) lastLanguage = heard.language;
    return heard.text;
  }
  const hasKey = () => { const c = getConfig(); return Boolean(c.groqApiKey || c.openaiApiKey) && c.transcription !== 'windows'; };
  // Online hearing is usable now: a key is set and at least one engine isn't resting after a 429.
  const hasWhisper = () => (hasKey() && available('command').length > 0) || localReady([0]);
  // Every online engine is rate-limited: Windows' offline listener hears him until restUntil().
  const isResting = (purpose = 'command') => !localReady([0]) && hasKey() && hearingEngines(getConfig(), purpose).length > 0 && available(purpose).length === 0;
  const restUntil = (purpose = 'command') => Math.min(...hearingEngines(getConfig(), purpose).map(e => resting[e.id] || 0));

  // Which call apps are holding the microphone right now?
  function micUsers() {
    return new Promise(resolve => {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptsDir, 'mic-users.ps1')],
        { windowsHide: true, timeout: 15000 }, (err, stdout) => { const l = err ? [] : stdout.split(/\r?\n/); assistant = assistantIn(l); resolve(callAppsFrom(l)); });
    });
  }

  return { prepare, keep, isKept, speak, stopSpeaking, pauseSpeaking, resumeSpeaking, epoch: () => epoch, lastUnsaid: () => unsaid, startWake, stopWake, startLiveDictation, stopLiveDictation, listenOffline, transcribe, hasWhisper, isResting, restUntil, lastEngine: () => lastEngine, lastLanguage: () => lastLanguage, micUsers, assistantOnMic: () => assistant };
}

// The online hearing engines for this config, best first. purpose 'wake' never uses OpenAI (paid).
function hearingEngines(cfg = {}, purpose = 'command') {
  if (cfg.transcription === 'windows') return [];
  const list = [];
  if (cfg.groqApiKey && cfg.transcription !== 'openai') {
    const url = 'https://api.groq.com/openai/v1/audio/transcriptions';
    list.push({ id: 'groq whisper-large-v3', model: 'whisper-large-v3', url, key: cfg.groqApiKey });
    list.push({ id: 'groq whisper-large-v3-turbo', model: 'whisper-large-v3-turbo', url, key: cfg.groqApiKey });
  }
  if (cfg.openaiApiKey && purpose !== 'wake') list.push({ id: 'openai whisper-1', model: 'whisper-1', url: 'https://api.openai.com/v1/audio/transcriptions', key: cfg.openaiApiKey });
  return list;
}
// How long an engine rests after it says no: 429 (rate limit) rests for Retry-After (20 s to 1 hour, 60 s if not given).
// Other failures (a blip, a refused key) don't rest it: 0.
function restMs(status, retryAfterSeconds) {
  if (status !== 429) return 0;
  const s = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : 60;
  return Math.round(Math.min(3600, Math.max(20, s)) * 1000);
}

module.exports = { createSpeech, assistantIn, callAppsFrom, hearingEngines, restMs };
