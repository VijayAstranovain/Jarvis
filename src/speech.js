// Voice in and out: wake word, listening, transcription, speaking, and call detection.
const { spawn, execFile } = require('child_process');
const path = require('path');
const { synthesize, genderOf } = require('./voice');
const { splitSentences } = require('./lag');
const lang = require('./lang');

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
const OWN = /electron\.exe$|jarvis|powershell|pwsh|python|audiodg|voiceaccess|soundrecorder/i;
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

// onTalking(kind): 'natural' or 'windows' while his voice plays, null when it stops (the overlay listens for you talking over him).
function createSpeech(scriptsDir, getConfig, isQuiet, log, player = null, onTalking = () => {}) {
  let speaker = null, wake = null, live = null, speakId = 0, wakeHandler = null, epoch = 0;

  function windowsVoice(text) {
    return new Promise(resolve => {
      const cfg = getConfig();
      speaker = psFile(scriptsDir, 'speak.ps1', { JARVIS_GENDER: genderOf(cfg), ...(cfg.voice ? { JARVIS_VOICE: cfg.voice } : {}) });
      speaker.on('close', () => { speaker = null; resolve(); });
      speaker.on('error', () => resolve());
      speaker.stdin.end(text, 'utf8');
    });
  }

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
      const parts = splitSentences(text);
      const make = s => synthesize(s, cfg).catch(e => e);
      let next = make(parts[0]), i = 0;
      for (; i < parts.length; i++) {
        const audio = await next;
        if (id !== speakId) return used;                  // something newer started meanwhile
        if (!audio || audio instanceof Error) { if (audio) { used.fallback = audio.message; log('natural voice failed, using the Windows voice: ' + audio.message); } break; }
        if (i === 0) { used.provider = audio.provider; used.voice = audio.voice; }
        next = i + 1 < parts.length ? make(parts[i + 1]) : null;
        begin();
        talking('natural');
        await player.play(audio);
        if (id !== speakId) return used;
      }
      if (i >= parts.length) { if (id === speakId) talking(null); return used; }
      if (i > 0) used.provider += ' + windows';
      text = parts.slice(i).join(' ');
    }
    begin();
    talking('windows');
    await windowsVoice(text);
    if (id === speakId) talking(null);
    return used;
  }
  let talkingNow = null;
  function talking(kind) { if (kind === talkingNow) return; talkingNow = kind; try { onTalking(kind); } catch {} }
  function cut() { talking(null); speakId++; if (speaker) { speaker.kill(); speaker = null; } if (player) player.stop(); }
  // "stop" from outside: also ends any sentences still waiting their turn.
  function stopSpeaking() { epoch++; cut(); }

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
  async function whisper(buffer, { name, type }, language) {
    const cfg = getConfig();
    const groq = Boolean(cfg.groqApiKey) && cfg.transcription !== 'openai';
    const url = groq ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions';
    const form = new FormData();
    form.append('file', new Blob([buffer], { type }), name);
    form.append('model', groq ? 'whisper-large-v3' : 'whisper-1');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (language) form.append('language', language);
    const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${groq ? cfg.groqApiKey : cfg.openaiApiKey}` }, body: form });
    if (!res.ok) throw new Error(`Transcription failed (${res.status})`);
    const data = await res.json();
    // Barks, claps, music and the TV come back as "Woo-hoo!" or "Thank you.": drop the parts Whisper itself says aren't speech.
    if (Array.isArray(data.segments) && data.segments.length) {
      const real = data.segments.filter(sg => !(sg.no_speech_prob > 0.5 && sg.avg_logprob < -0.6) && !(sg.avg_logprob < -1.2));
      if (real.length < data.segments.length) data.text = real.map(sg => sg.text || '').join('').trim();
    }
    if (notSpeech(data.text)) { if (data.text) log('ignored noise: ' + JSON.stringify(String(data.text).slice(0, 60))); data.text = ''; }
    return { text: String(data.text || '').trim(), language: lang.codeOf(data.language) || language || '', confidence: lang.confidenceOf(data) };
  }
  async function transcribe(buffer, { name = 'speech.webm', type = 'audio/webm' } = {}) {
    const cfg = getConfig();
    const file = { name, type };
    if (cfg.language && cfg.language !== 'auto') return (await whisper(buffer, file, cfg.language)).text;
    const first = await whisper(buffer, file, '');
    if (!first.text) return '';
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
  const hasWhisper = () => { const c = getConfig(); return Boolean(c.groqApiKey || c.openaiApiKey) && c.transcription !== 'windows'; };

  // Which call apps are holding the microphone right now?
  function micUsers() {
    return new Promise(resolve => {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptsDir, 'mic-users.ps1')],
        { windowsHide: true, timeout: 15000 }, (err, stdout) => resolve(err ? [] : callAppsFrom(stdout.split(/\r?\n/))));
    });
  }

  return { speak, stopSpeaking, epoch: () => epoch, startWake, stopWake, startLiveDictation, stopLiveDictation, listenOffline, transcribe, hasWhisper, lastLanguage: () => lastLanguage, micUsers };
}

module.exports = { createSpeech, callAppsFrom };
