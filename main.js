// Jarvis for Windows: an always-on orb at the edge of the screen.
// Wake it by saying "Jarvis", clapping twice, pressing Ctrl+Space, or clicking the orb.
const { app, BrowserWindow, ipcMain, globalShortcut, screen, shell, Tray, Menu, nativeImage, session, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const configStore = require('./src/config');
const brain = require('./src/brain');
const actions = require('./src/actions');
const { createSpeech } = require('./src/speech');
const { createMeeting, isStopNotes } = require('./src/meeting');
const { createLiveBrain } = require('./src/live');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
// Turns on Chromium's built-in face detector (Windows face analysis) for "Watch for me".
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
// Lets the overlay play Jarvis's voice without a click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('com.astranova.jarvis');

const REPO = { owner: 'VijayAstranovain', repo: 'jarvis' };
const scriptsDir = app.isPackaged ? path.join(process.resourcesPath, 'scripts') : path.join(__dirname, 'scripts');
const store = configStore.create(app.getPath('userData'));
let cfg = store.load();
let memory = store.loadMemory();
let win, tray, busy = false, wakeMuted = false;
let meeting = null, meetingAuto = false, onCall = [];
const pending = new Map();
let nextId = 1;
const wait = ms => new Promise(r => setTimeout(r, ms));

const log = msg => { try { fs.appendFileSync(path.join(store.dir, 'jarvis.log'), `${new Date().toISOString()} ${msg}\n`); } catch {} };
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const quiet = () => Boolean(meeting) || (cfg.quietOnCalls && onCall.length > 0);
// Natural voices play in the overlay so the face can move its mouth to the real audio.
const player = {
  play(audio) {
    const id = nextId++;
    send('play', { id, mime: audio.mime, bytes: new Uint8Array(audio.bytes) });
    return new Promise(resolve => {
      const timer = setTimeout(() => { pending.delete(id); resolve(); }, 120000);
      pending.set(id, () => { clearTimeout(timer); resolve(); });
    });
  },
  stop() { send('stop-audio'); }
};
const speech = createSpeech(scriptsDir, () => cfg, quiet, log, player);
const live = createLiveBrain({ command: brain.claudeCommand, getConfig: () => cfg, log });
const docs = (...p) => { const d = path.join(os.homedir(), 'Documents', 'Jarvis', ...p); fs.mkdirSync(d, { recursive: true }); return d; };

// ---------------------------------------------------------------- window
function createWindow() {
  // One clear, click-through layer over the whole screen, so the face can be dragged anywhere.
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height,
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: true, hasShadow: false, show: false,
    icon: path.join(__dirname, 'assets', 'icon-256.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    pushConfig(); pushMode();
    setTimeout(() => { say(`Online, ${cfg.name}.`); checkBrain(); }, 600);
  });
}
const pushConfig = () => send('config', { clap: cfg.clap, clapSensitivity: cfg.clapSensitivity, name: cfg.name, presence: Boolean(cfg.presence && cfg.camera !== false) });
const pushMode = () => { send('mode', { meeting: Boolean(meeting), quiet: quiet(), call: onCall[0] || '' }); if (tray) tray.setContextMenu(trayMenu()); };

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: `Jarvis ${app.getVersion()}`, enabled: false },
    { label: `Talk to Jarvis (${cfg.hotkey})`, click: () => wake('menu') },
    meeting ? { label: 'Stop notes and write them up', click: () => stopMeeting().then(say) }
            : { label: 'Take meeting notes', click: () => startMeeting('Meeting') },
    { label: 'Watch for me (camera stays on, nothing leaves this PC)', type: 'checkbox', checked: Boolean(cfg.presence), click: i => { cfg.presence = i.checked; store.save(cfg); pushConfig(); } },
    { label: wakeMuted ? 'Turn wake word on' : 'Mute wake word', click: () => { wakeMuted = !wakeMuted; wakeMuted ? speech.stopWake() : startWakeWord(); pushMode(); } },
    { type: 'separator' },
    { label: 'Meeting notes folder', click: () => shell.openPath(docs('meetings')) },
    { label: 'Settings (config.json)', click: () => shell.openPath(store.configPath) },
    { label: 'Reload settings', click: () => { cfg = store.load(); live.stop(); registerHotkey(); restartRadar(); setupUpdates(); pushConfig(); pushMode(); } },
    { label: 'What Jarvis remembers', click: () => { store.saveMemory(memory); shell.openPath(store.memoryPath); } },
    { label: 'Connect brain (Claude Code)', click: connectBrain },
    { label: 'Check for updates', click: () => checkUpdates(true), enabled: app.isPackaged },
    { label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, enabled: app.isPackaged, click: i => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit Jarvis', click: () => app.quit() }
  ]);
}
function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')));
  tray.setToolTip('Jarvis');
  tray.setContextMenu(trayMenu());
  tray.on('click', () => wake('tray'));
}

// ---------------------------------------------------------------- cards that ask you something
function ask({ title, text, yes = 'Yes', no = 'No', ttl = 120000 }) {
  const id = nextId++;
  send('ask', { id, title, text, yes, no });
  return new Promise(resolve => {
    const timer = setTimeout(() => { pending.delete(id); send('ask-closed', id); resolve(false); }, ttl);
    pending.set(id, ok => { clearTimeout(timer); resolve(ok); });
  });
}

// ---------------------------------------------------------------- talking
function setState(s) { send('state', { state: s }); }
async function say(text) { if (!text) return; send('reply', text); if (!quiet()) setState('speaking'); await speech.speak(text); if (!busy) setState('idle'); }

async function wake(source) {
  if (busy) { if (source !== 'wake-word') speech.stopSpeaking(); return; }
  // In meeting mode the transcript itself carries "Jarvis, …" commands. Just cut the current clip short so it's heard fast.
  if (meeting && source === 'wake-word') { if (speech.hasWhisper()) send('meeting-flush'); return; }
  speech.stopSpeaking();
  setState('listening');
  log(`wake via ${source}`);
  if (speech.hasWhisper()) { send('record'); return; }
  try { handle(await speech.listenOffline()); }
  catch (e) { setState('idle'); send('error', 'I could not hear you. Check the microphone, or type instead.'); log(e.message); }
}

const execute = actions.createExecutor({
  openExternal: url => shell.openExternal(url),
  schedule: (minutes, text) => setTimeout(() => { send('alert', { title: 'Reminder', detail: text, level: 'amber' }); say(`${cfg.name}, a reminder: ${text}`); }, minutes * 60000),
  deepTask: (task, dir) => { send('working', `Working on it: ${task}`); return brain.deepTask(task, cfg, dir); },
  look,
  nap: () => send('nap'),
  meeting: { start: title => startMeeting(title || 'Meeting'), stop: () => stopMeeting(), mark: text => { if (meeting) meeting.mark(text); } }
});

async function handle(text, { force = false } = {}) {
  text = String(text || '').trim();
  if (!text) { setState('idle'); return; }
  if (/^(stop|cancel|never ?mind|shut up)\.?$/i.test(text)) { speech.stopSpeaking(); setState('idle'); return; }
  if (busy) { send('error', 'Still on the last thing. Say it again in a moment.'); return; }
  busy = true;
  send('heard', text);
  setState('thinking');
  let notForMe = false;
  try {
    // The fast brain hands over what to say as soon as it's written, so Jarvis starts talking while it finishes the plan.
    let early = null;
    const plan = await brain.think(text, cfg, memory, { onCall: onCall[0] || '', meeting: meeting ? meeting.tail() : '' },
      { live, log, onSay: s => { if (!early) early = { text: s, done: say(s) }; } });
    if (!plan.addressed && !force) { if (early) speech.stopSpeaking(); notForMe = true; return; }
    memory.history.push({ role: 'user', text }, { role: 'jarvis', text: plan.say });
    if (plan.remember) memory.facts.push(plan.remember);
    store.saveMemory(memory);

    const speaking = early ? early.done : say(plan.say);
    const list = actions.normalize(plan.actions);
    const results = [];
    if (list.length) setState('acting');
    for (const a of list) {
      if (a.type === 'look' && !cfg.camera && a.source !== 'screen') { send('step', { label: actions.describe(a), status: 'skipped', detail: 'Camera is off in settings' }); continue; }
      if (a.risky && cfg.askBeforeRisky) {
        const ok = await ask({ title: 'NEEDS YOUR OK', text: actions.describe(a), yes: 'Allow', no: 'Skip' });
        if (!ok) { send('step', { label: actions.describe(a), status: 'skipped' }); continue; }
      }
      send('step', { label: actions.describe(a), status: 'running' });
      try {
        const out = await execute(a);
        send('step', { label: actions.describe(a), status: 'done', detail: a.type === 'look' ? '' : (out || '') });
        if (out) results.push(out);
      } catch (e) {
        send('step', { label: actions.describe(a), status: 'failed', detail: e.message });
        log(`action ${a.type} failed: ${e.message}`);
      }
    }
    await speaking;
    if (results.length) await say(results.join(' ').slice(0, 600));
  } catch (e) {
    log('brain error: ' + e.message);
    const hint = /ENOENT|not recognized|not found|cannot find/i.test(e.message)
      ? `My brain isn't connected yet. Right-click my tray icon and choose Connect brain.`
      : `Sorry ${cfg.name}, something went wrong: ${e.message}`;
    send('error', hint); speech.speak(hint);
  } finally {
    busy = false; setState('idle');
  }
  if (notForMe) {
    const ok = await ask({ title: 'Were you talking to me?', text: `“${text}”`, yes: 'Yes, do it', no: 'No' });
    if (ok) handle(text, { force: true });
  }
}

// ---------------------------------------------------------------- vision
function captureCamera() {
  const id = nextId++;
  send('capture', { id });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('The camera did not respond')); }, 15000);
    pending.set(id, frame => { clearTimeout(timer); frame && frame.data ? resolve(Buffer.from(frame.data, 'base64')) : reject(new Error(frame?.error || 'No camera found')); });
  });
}
async function captureScreen() {
  const d = screen.getPrimaryDisplay();
  const w = Math.min(1920, Math.round(d.size.width * d.scaleFactor));
  const size = { width: w, height: Math.round(w * d.size.height / d.size.width) };
  win.hide();
  try {
    await wait(220);
    const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    if (!src) throw new Error('Could not capture the screen');
    return src.thumbnail.toJPEG(85);
  } finally { win.showInactive(); }
}
async function look(source, question) {
  setState('looking');
  const jpeg = source === 'screen' ? await captureScreen() : await captureCamera();
  setState('thinking');
  const answer = await brain.see(question, jpeg, cfg, source);
  if (meeting) meeting.add('jarvis', `(looked at the ${source}) ${answer}`);
  return answer;
}

// ---------------------------------------------------------------- meeting mode
let transcribeQueue = Promise.resolve();
function startMeeting(title, { auto = false } = {}) {
  if (meeting) return;
  meeting = createMeeting({ title, app: onCall[0] || '' });
  meetingAuto = auto;
  speech.stopSpeaking();
  const basic = !speech.hasWhisper();
  if (basic) speech.startLiveDictation(text => onTranscript('room', text, Date.now()));
  send('meeting', { on: true, title, basic, callAudio: cfg.captureCallAudio !== false });
  log(`meeting started (${basic ? 'basic' : 'whisper'})`);
  pushMode();
}
async function stopMeeting() {
  if (!meeting || meeting.closing) return meeting ? '' : 'No meeting notes are running.';
  const m = meeting;
  m.closing = true;
  send('meeting', { on: false });            // the overlay sends its last clips now
  speech.stopLiveDictation();
  await wait(2500);
  await transcribeQueue;
  meeting = null; meetingAuto = false; pushMode();
  if (!m.lines.length) return "I didn't hear anything to take notes on.";
  send('working', 'Writing up the meeting notes…');
  let notes;
  try { notes = await brain.meetingNotes(m, cfg); }
  catch (e) { notes = `# ${m.title}\n\n_Could not write a summary: ${e.message}_`; log('notes failed: ' + e.message); }
  const when = new Date(m.start);
  const name = `${when.toISOString().slice(0, 10)} ${String(when.getHours()).padStart(2, '0')}${String(when.getMinutes()).padStart(2, '0')} ${m.title.replace(/[^\w\- ]+/g, '').slice(0, 50) || 'Meeting'}.md`;
  const file = path.join(docs('meetings'), name);
  fs.writeFileSync(file, `${notes}\n\n---\n\n## Full transcript\n\n${m.text().split('\n').map(l => '    ' + l).join('\n')}\n`);
  shell.openPath(file);
  return 'Meeting notes are ready. I opened them for you.';
}
function onSegment(source, bytes, t) {
  transcribeQueue = transcribeQueue.then(async () => {
    try { onTranscript(source, await speech.transcribe(Buffer.from(bytes)), t); }
    catch (e) { log(`transcribe ${source} failed: ${e.message}`); }
  });
}
async function onTranscript(source, text, t) {
  const m = meeting;
  if (!m || !text) return;
  const c = m.classify(source, text, t);
  if (c.note) m.add(source, c.note, t);
  send('meeting-line', { source, text: c.note || '' });
  if (m.closing || c.kind === 'note') return;
  if (c.kind === 'command') {
    if (isStopNotes(c.command)) { say(await stopMeeting()); return; }
    handle(c.command);
  } else if (c.kind === 'ask') {
    const ok = await ask({
      title: c.reason === 'echo' ? 'That also came through the call. Was it you?' : 'Were you talking to me?',
      text: `“${c.command}”`, yes: 'Yes, do it', no: 'No', ttl: 60000
    });
    if (ok) { if (isStopNotes(c.command)) say(await stopMeeting()); else handle(c.command, { force: true }); }
    else m.add(source, c.command, t);
  }
}

// ---------------------------------------------------------------- calls: stay quiet, offer notes
let polling = false;
async function pollCalls() {
  if (!cfg.detectCalls || polling) return;
  polling = true;
  const apps = await speech.micUsers().catch(() => []);
  polling = false;
  const was = onCall.length > 0, now = apps.length > 0;
  onCall = apps;
  if (now === was) return;
  pushMode();
  log(now ? `call started: ${apps.join(', ')}` : 'call ended');
  if (now && !meeting && cfg.offerNotesOnCalls) {
    const ok = await ask({ title: `You're on a ${apps[0]} call`, text: 'Want me to take notes quietly? I will only act when you say “Jarvis”.', yes: 'Take notes', no: 'No thanks', ttl: 45000 });
    if (ok && onCall.length) startMeeting(`${apps[0]} call`, { auto: true });
  }
  if (!now && meeting && meetingAuto) say(await stopMeeting());
}

// ---------------------------------------------------------------- brain + updates
function brainInstalled() {
  if (cfg.brain !== 'claude-code') return true;
  if (fs.existsSync(path.join(os.homedir(), '.local', 'bin', 'claude.exe'))) return true;
  return spawnSync('where', ['claude'], { windowsHide: true }).status === 0;
}
function connectBrain() {
  spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', path.join(scriptsDir, 'connect-brain.ps1')], { windowsHide: true, detached: true }).unref();
}
async function checkBrain() {
  if (brainInstalled()) return;
  const ok = await ask({ title: 'My brain is not connected yet', text: 'I think with your Claude plan through Claude Code. Set it up now? It takes about two minutes.', yes: 'Connect now', no: 'Later', ttl: 300000 });
  if (ok) connectBrain();
}

let updater = null, updateTimer = null;
function setupUpdates() {
  if (!app.isPackaged) return;
  try { updater = updater || require('electron-updater').autoUpdater; } catch (e) { log('updater missing: ' + e.message); return; }
  if (!cfg.updateToken) { log('auto-update off: add updateToken to config.json'); return; }
  updater.logger = { info: log, warn: log, error: log, debug() {} };
  updater.autoDownload = true;
  updater.setFeedURL({ provider: 'github', owner: REPO.owner, repo: REPO.repo, private: true, token: cfg.updateToken });
  if (!updater.listenerCount('update-downloaded')) {
    updater.on('update-downloaded', async info => {
      const ok = await ask({ title: 'Update ready', text: `Jarvis ${info.version} is downloaded. Restart now to install it?`, yes: 'Restart now', no: 'Later', ttl: 600000 });
      if (ok) updater.quitAndInstall(true, true);
    });
    updater.on('error', e => log('update error: ' + e.message));
  }
  clearInterval(updateTimer);
  setTimeout(() => checkUpdates(false), 30000);
  updateTimer = setInterval(() => checkUpdates(false), 6 * 3600 * 1000);
}
async function checkUpdates(manual) {
  if (!updater || !cfg.updateToken) { if (manual) send('error', 'Updates need an updateToken in settings. See the README.'); return; }
  try {
    const r = await updater.checkForUpdates();
    if (manual && (!r || !r.isUpdateAvailable)) say(`You're on the latest version, ${app.getVersion()}.`);
  } catch (e) { log('update check failed: ' + e.message); if (manual) send('error', 'Could not check for updates: ' + e.message); }
}

// ---------------------------------------------------------------- inputs
function registerHotkey() {
  globalShortcut.unregisterAll();
  try { globalShortcut.register(cfg.hotkey || 'Control+Space', () => wake('hotkey')); } catch (e) { log('hotkey failed: ' + e.message); }
}
function startWakeWord() { if (cfg.wakeWord && !wakeMuted) speech.startWake(() => wake('wake-word')); }

let radarTimer = null;
function restartRadar() {
  clearInterval(radarTimer);
  if (!cfg.radar.enabled) return;
  const scan = async () => {
    if (busy || meeting) return;
    try {
      const alerts = await brain.radar(cfg, memory);
      for (const al of alerts) send('alert', al);
      if (alerts.length) say(`${cfg.name}, radar: ${alerts[0].title}.`);
    } catch (e) { log('radar failed: ' + e.message); }
  };
  radarTimer = setInterval(scan, Math.max(15, cfg.radar.everyMinutes) * 60000);
  setTimeout(scan, 60000);
}

ipcMain.on('mouse', (_e, interactive) => { if (!win) return; win.setIgnoreMouseEvents(!interactive, { forward: true }); if (interactive) win.focus(); });
ipcMain.on('wake', (_e, source) => wake(source || 'orb'));
ipcMain.on('text', (_e, text) => handle(text));
ipcMain.on('decision', (_e, { id, ok }) => { const r = pending.get(id); if (r) { pending.delete(id); r(Boolean(ok)); } });
ipcMain.on('frame', (_e, frame) => { const r = pending.get(frame?.id); if (r) { pending.delete(frame.id); r(frame); } });
ipcMain.on('audio', async (_e, bytes) => {
  try { setState('thinking'); handle(await speech.transcribe(Buffer.from(bytes))); }
  catch (e) { setState('idle'); send('error', e.message); log(e.message); }
});
ipcMain.on('audio-empty', () => setState('idle'));
ipcMain.on('segment', (_e, s) => { if (meeting && s && s.bytes) onSegment(s.source === 'call' ? 'call' : 'you', s.bytes, s.t || Date.now()); });
ipcMain.on('meeting-stop', () => stopMeeting().then(say));
ipcMain.on('meeting-toggle', () => { if (meeting) stopMeeting().then(say); else startMeeting('Meeting'); });
ipcMain.on('open-settings', () => shell.openPath(store.configPath));
ipcMain.on('notice', (_e, msg) => log('overlay: ' + msg));
ipcMain.on('played', (_e, id) => { const r = pending.get(id); if (r) { pending.delete(id); r(); } });
// You sat back down after a while away: a short greeting, unless you're on a call or it's quiet time.
let lastGreet = 0;
ipcMain.on('presence', (_e, p) => {
  if (!p || !p.present) { log('presence: away'); return; }
  log(`presence: back after ${Math.round((p.awayMs || 0) / 60000)} min`);
  if (cfg.greetOnReturn === false || quiet() || busy || (p.awayMs || 0) < 10 * 60000 || Date.now() - lastGreet < 30 * 60000) return;
  lastGreet = Date.now();
  const h = new Date().getHours();
  say(`${h < 12 ? 'Good morning' : h < 17 ? 'Welcome back' : 'Good evening'}, ${cfg.name}.`);
});

// ---------------------------------------------------------------- lifecycle
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media' || permission === 'display-capture'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'display-capture');
  // Lets meeting mode hear the other people on a call: Windows "loopback" audio of whatever plays through the speakers.
  session.defaultSession.setDisplayMediaRequestHandler((_req, callback) => {
    desktopCapturer.getSources({ types: ['screen'] })
      .then(sources => callback({ video: sources[0], audio: 'loopback' }))
      .catch(() => callback({}));
  });
  const firstRun = path.join(store.dir, '.first-run-done');
  if (app.isPackaged && !fs.existsSync(firstRun)) { app.setLoginItemSettings({ openAtLogin: true }); fs.writeFileSync(firstRun, ''); }
  createWindow();
  createTray();
  registerHotkey();
  startWakeWord();
  restartRadar();
  setupUpdates();
  setInterval(pollCalls, 10000);
  if (cfg.brain === 'claude-code' && cfg.fastBrain !== false && brainInstalled()) setTimeout(() => live.warm(), 3000);   // ready before you speak
});
app.on('second-instance', () => wake('relaunch'));
screen.on('display-metrics-changed', () => { if (!win) return; const { workArea } = screen.getPrimaryDisplay(); win.setBounds(workArea); });
app.on('will-quit', () => { live.stop(); globalShortcut.unregisterAll(); speech.stopWake(); speech.stopLiveDictation(); speech.stopSpeaking(); });
app.on('window-all-closed', e => e.preventDefault());
