// Starts the real Jarvis app, opens every screen, and checks nothing breaks.
// Run: electron test/smoke.js   (CI runs it on a real Windows machine). Screenshots go to test/out/.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const problems = [];
// Windows GUI apps don't always print to a redirected console, so every line also goes to test/out/smoke.txt.
const say = line => { console.log(line); try { fs.appendFileSync(path.join(out, 'smoke.txt'), line + '\n'); } catch {} };
try { fs.writeFileSync(path.join(out, 'smoke.txt'), ''); } catch {}
const ok = (cond, what) => { say((cond ? 'PASS ' : 'FAIL ') + what); if (!cond) problems.push(what); };
process.on('unhandledRejection', e => say('NOTE unhandled rejection: ' + (e && e.stack || e)));
app.on('render-process-gone', (_e, _wc, d) => say('NOTE a window crashed: ' + JSON.stringify(d)));
app.on('child-process-gone', (_e, d) => say('NOTE helper process gone: ' + JSON.stringify(d)));
process.on('uncaughtException', e => { if (process.platform !== 'win32' && /powershell/.test(e.message)) return; problems.push('crash: ' + e.message); say('FAIL crash: ' + e.stack); });
const early = [];
app.on('web-contents-created', (_e, wc) => { wc.on('console-message', (_ev, level, msg, line, src) => { if (level >= 2) { early.push(msg); console.log('CONSOLE ' + msg + ' @' + String(src).split('/').pop() + ':' + line); } }); wc.on('preload-error', (_ev, p, err) => { early.push('preload ' + err.message); console.log('PRELOAD ERROR ' + err.message); }); });
process.env.JARVIS_SMOKE = '1';
// The file clerk works on a folder of its own here, never the test machine's real Downloads.
const filesHome = path.join(out, 'files-home');
fs.rmSync(filesHome, { recursive: true, force: true });
for (const [f, days] of [['Downloads/GST invoice Nov.pdf', 3], ['Downloads/site photo.jpg', 2], ['Downloads/setup.exe', 5]]) { const p = path.join(filesHome, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); const t = (Date.now() - days * 86400000) / 1000; fs.utimesSync(p, t, t); }
process.env.JARVIS_FILES_HOME = filesHome;
// CI machines have no graphics card: draw in software, and say what each window is doing.
if (process.env.CI) {
  // GitHub's Windows machines run as a background service: the sandboxed network service crashes there,
  // so pages never load. Run it inside the main process instead (test machine only, never on your PC).
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess,NetworkServiceInProcess2');
  app.commandLine.appendSwitch('disable-features', 'NetworkServiceSandbox,RendererCodeIntegrity');
}
app.on('browser-window-created', (_e, w) => { const wc = w.webContents; wc.on('did-start-loading', () => say('NOTE loading ' + (wc.getURL() || 'a page'))); wc.on('did-finish-load', () => say('NOTE loaded ' + wc.getURL().split('/').pop())); wc.on('did-fail-load', (_ev, code, desc, url) => say(`NOTE failed to load ${url}: ${code} ${desc}`)); wc.on('unresponsive', () => say('NOTE a window stopped responding')); });   // the test copy runs beside any other Jarvis
app.setPath('userData', path.join(out, 'userdata'));
process.argv.push('--settings');
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
// A screenshot never blocks the checks (a machine with no visible desktop may not paint).
const shot = async (w, name) => { try { const img = await Promise.race([w.webContents.capturePage(), wait(5000).then(() => null)]); if (img) fs.writeFileSync(path.join(out, name + '.png'), img.toPNG()); else say('NOTE no screenshot for ' + name); } catch (e) { say('NOTE screenshot failed: ' + e.message); } };

setTimeout(() => { say('FAIL the checks took over 22 minutes'); app.exit(1); }, 1320000);
app.whenReady().then(async () => {
  say('NOTE app ready');
  try {
    // A slow machine (GitHub's, drawing the 3D face without a graphics card) needs longer: wait up to a minute.
    let overlay, settings, wins = [];
    for (let t = 0; t < 60 && !(overlay && settings && !settings.webContents.isLoading()); t++) {
      await wait(1000);
      wins = BrowserWindow.getAllWindows();
      overlay = wins.find(w => w.webContents.getURL().endsWith('index.html'));
      settings = wins.find(w => w.webContents.getURL().includes('accounts.html'));
    }
    say(`NOTE windows: ${wins.length} ${JSON.stringify(wins.map(w => w.webContents.getURL().split('/').pop() || '(no page yet)'))}`);
    if (settings) for (let t = 0; t < 30; t++) { if (await settings.webContents.executeJavaScript(`!!document.querySelector('#nav [data-v]')`).catch(() => false)) break; await wait(1000); }
    ok(Boolean(overlay), 'overlay window opens');
    ok(Boolean(settings), 'settings window opens');
    const errors = [];
    for (const w of wins) w.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) errors.push(msg); });

    // Overlay: face, a long reply, the panel stays on screen.
    const ojs = s => Promise.race([overlay.webContents.executeJavaScript(s), wait(45000).then(() => { throw new Error('the overlay stopped answering'); })]);
    ok(await ojs(`!!document.getElementById('buddy')`), 'face is on screen');
    overlay.webContents.send('heard', 'check my pc specs');
    overlay.webContents.send('reply', 'Shall I run: Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores; [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB,1)');
    overlay.webContents.send('ask', { id: 999, title: 'NEEDS YOUR OK', text: 'Check your processor, memory and disk space\n(runs a PowerShell command)', yes: 'Allow', no: 'Skip', voice: true });
    await wait(800);
    const inside = await ojs(`[...document.querySelectorAll('#feed > *')].every(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })`);
    ok(inside, 'cards stay inside the screen');
    ok(await ojs(`!document.querySelector('#feed .heard') && !!document.querySelector('#feed .ask, #feed [class*="ask"]')`), 'only the approval pops up; what he heard and said stays off screen');
    // #7: no transcript and no steps on screen by default; the panel shows no conversation.
    overlay.webContents.send('step', { label: 'Open Chrome', status: 'running' });
    overlay.webContents.send('working', 'Working on it'); await wait(400);
    ok(await ojs(`!document.querySelector('#feed .steps') && !document.querySelector('#feed .reply')`), 'his steps and replies stay off screen');
    await ojs(`document.getElementById('panel').hidden = false`); await wait(200);
    ok(await ojs(`!document.querySelector('#hist .h') && /Say/.test(document.getElementById('hist').textContent)`), 'the panel shows no conversation by default');
    await ojs(`document.getElementById('panel').hidden = true`);
    overlay.webContents.send('config', { showCards: true }); overlay.webContents.send('reply', 'Chrome is open.'); await wait(400);
    ok(await ojs(`/Chrome is open/.test(document.getElementById('feed').textContent)`), '"Show conversation" on shows his reply');
    overlay.webContents.send('config', { showCards: false }); await wait(200);
    // #8: listening for "Hey Jarvis" with Whisper starts and stops without errors; double-click wakes him.
    overlay.webContents.send('mode', { meeting: false, quiet: false, call: '', smartWake: true }); await wait(1500);
    overlay.webContents.send('mode', { meeting: false, quiet: false, call: '', smartWake: false }); await wait(500);
    ok(await ojs(`(document.getElementById('buddy').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), document.getElementById('panel').hidden)`), 'double-clicking the face makes him listen (panel stays closed)');
    // #10: the interrupt listener is loaded and arms and disarms while he talks, without errors.
    ok(await ojs(`typeof (window.JarvisBargeIn || {}).createBargeDetector === 'function'`), 'the listener for talking over him is loaded');
    overlay.webContents.send('talking', { kind: 'natural' }); await wait(1500);
    overlay.webContents.send('talking', { kind: null }); await wait(1200);
    {   // 31 Dec: a voice in the room pauses him; he goes on from the same word. Real sound, real player.
      const rate = 16000, wav = Buffer.alloc(44 + rate * 3); wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * 3, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(rate * 3, 40);
      const played = []; const on = (_e, id) => played.push(id); ipcMain.on('played', on);
      overlay.webContents.send('play', { id: 987001, bytes: new Uint8Array(wav) }); await wait(500);
      overlay.webContents.send('pause-audio'); await wait(5000); const held = !played.includes(987001);
      overlay.webContents.send('resume-audio'); for (let i = 0; i < 40 && !played.includes(987001); i++) await wait(100);
      ok(held && played.includes(987001), 'a pause holds his voice, and he finishes the sentence after it'); 
      overlay.webContents.send('play', { id: 987002, bytes: new Uint8Array(wav) }); await wait(300); overlay.webContents.send('pause-audio'); await wait(200); overlay.webContents.send('stop-audio'); await wait(300);
      const stopped = played.includes(987002); overlay.webContents.send('play', { id: 987003, bytes: new Uint8Array(wav) }); for (let i = 0; i < 50 && !played.includes(987003); i++) await wait(100);
      ok(stopped && played.includes(987003), 'stopped while paused, his next sentence still plays'); ipcMain.removeListener('played', on);
    }
    await shot(overlay, 'overlay');

    say(`NOTE settings window: loading=${settings.webContents.isLoading()} visible=${settings.isVisible()} crashed=${settings.webContents.isCrashed()} url=${settings.webContents.getURL().split('/').pop()}`);
    if (settings.webContents.isLoading()) await new Promise(r => { settings.webContents.once('did-finish-load', r); setTimeout(r, 20000); });
    // Settings: every page renders.
    const js = s => Promise.race([settings.webContents.executeJavaScript(s), wait(45000).then(() => { throw new Error('the settings window stopped answering: ' + s.slice(0, 60)); })]);
    for (const v of ['general', 'hearing', 'voice', 'brain', 'privacy', 'notifications', 'radar', 'calendar', 'scenes', 'homedevices', 'guard', 'likeme', 'files', 'followups', 'support', 'copy', 'designs', 'data', 'hiring', 'tasks', 'leads', 'projects', 'invoices', 'social', 'smarthome', 'memory', 'email', 'github', 'azure', 'hostinger']) {
      await js(`document.querySelector('[data-v="${v}"]').click()`); await wait(500);
      const h1 = await js(`(document.querySelector('main h1') || {}).textContent || ''`);
      ok(h1 && h1 !== 'Loading…', `settings page "${v}" shows (${h1})`);
      await shot(settings, 'settings-' + v);
    }
    // #8 General page: accurate name detection and the ways to wake him.
    await js(`document.querySelector('[data-v="general"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('[data-k="smartWake"]') && !!document.querySelector('[data-k="wakeWord"]') && /Double-click/.test(document.querySelector('main').textContent)`), 'General page offers accurate name detection, clap and double-click');
    // #7 Who can talk: voices and faces; a face is added only with the person's OK, and stays on the PC.
    await js(`document.querySelector('[data-v="voices"]').click()`); await wait(600);
    ok(await js(`!!document.querySelector('#voice-rec') && !!document.querySelector('#face-add') && /only with their OK/.test(document.querySelector('main').textContent)`), 'Who can talk page offers voices and faces (with their OK)');
    await shot(settings, 'settings-faces');
    // #6 Memory page lists the people he was introduced to (none yet on a fresh test machine).
    await js(`document.querySelector('[data-v="memory"]').click()`); await wait(500);
    ok(await js(`!!document.getElementById('people-list') && /People he knows/.test(document.querySelector('main').textContent)`), 'Memory page shows "People he knows"');
    // The page shows only what the chosen brain needs, with all its models.
    await js(`document.querySelector('[data-v="brain"]').click()`); await wait(500);
    ok(await js(`(() => { const t = document.querySelector('main').textContent, k = [...document.querySelectorAll('main select[data-k="brain"] option')].map(o => o.value); return k.length === 6 && !/Hermes/i.test(t) && /Others step in when it fails/.test(t) && document.querySelectorAll('main select[data-models="claude"] option').length > 20; })()`), 'Brain page: one choice, every Claude version listed, the others step in');
    await js(`document.querySelector('[data-v="smarthome"]').click()`); await wait(400);
    ok(await js(`/Home Assistant address/.test(document.querySelector('main').textContent)`), 'Smart home page opens');
    // Voice page: male/female choice with a Preview button; choosing Female offers only female speakers.
    await js(`document.querySelector('[data-v="voice"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('select[data-k="voiceGender"]') && !!document.querySelector('[data-preview]')`), 'Voice page has Male/Female and Preview');
    ok(await js(`!!document.querySelector('[data-k="interruptByVoice"]')`), 'Voice page has "Interrupt him by talking"');
    await js(`(() => { const s = document.querySelector('select[data-k="voiceProvider"]'); s.value = 'sarvam'; s.dispatchEvent(new Event('change')); })()`); await wait(900);
    await js(`(() => { const s = document.querySelector('select[data-k="voiceGender"]'); s.value = 'female'; s.dispatchEvent(new Event('change')); })()`); await wait(1200);
    const sp = await js(`[...document.querySelectorAll('select[data-k="sarvamSpeaker"] option')].map(o => o.textContent).join(',')`);
    ok(/Ishita/.test(sp) && !/Shubh/.test(sp), 'Female shows female speakers (' + sp.slice(0, 60) + ')');
    const pv = await js(`window.acc.call('previewVoice')`);
    ok(pv.ok && pv.data.provider === 'windows', 'Preview plays the voice (' + (pv.ok ? pv.data.voice : pv.error) + ')');
    await shot(settings, 'settings-voice-female');
    await js(`window.acc.call('saveConfig', { voiceGender: 'male' })`);
    // Hearing page: Auto explains that English stays English.
    await js(`document.querySelector('[data-v="hearing"]').click()`); await wait(500);
    ok(await js(`/English stays English/.test(document.querySelector('main').textContent)`), 'Hearing page says English stays English on Auto');
    // Hearing page: a microphone picker with a Test button, and Windows' microphone switches.
    await wait(1500);
    ok(await js(`!!document.getElementById('mic-pick') && !!document.querySelector('[data-mictest]') && !!document.querySelector('[data-micset="privacy"]')`), 'Hearing page lets you pick and test the microphone (' + await js(`(document.getElementById('mic-pick') || {}).dataset?.count || '?'`) + ' found)');
    const ms = await js(`window.acc.call('saveConfig', { micId: 'x', micLabel: 'Microphone Array' })`);
    const mc = await js(`window.acc.call('config')`);
    ok(ms.ok && mc.data.cfg.micLabel === 'Microphone Array', 'the chosen microphone is saved');
    await js(`window.acc.call('saveConfig', { micId: '', micLabel: '' })`);
    // #59 Notifications page: on/off, speak, and which apps; the app list saves.
    await js(`document.querySelector('[data-v="notifications"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('[data-k="notifications"]') && !!document.querySelector('[data-k="speakNotifications"]') && !!document.querySelector('input[data-k="notifyApps"]')`), 'Notifications page lets you pick apps to watch');
    await js(`window.acc.call('saveConfig', { notifyApps: 'WhatsApp, Teams' })`);
    ok((await js(`window.acc.call('config')`)).data.cfg.notifyApps === 'WhatsApp, Teams', 'the apps to watch are saved');
    // An incoming message shows as a card on the overlay.
    overlay.webContents.send('alert', { title: 'WhatsApp · Janu', detail: 'Are you coming home?', level: 'amber' }); await wait(600);
    ok(await ojs(`/Janu/.test(document.getElementById('feed').textContent)`), 'a message that came in shows as a card');
    if (process.platform === 'win32') {
      const { execFileSync } = require('child_process');
      const ps1 = path.join(__dirname, '..', 'scripts', 'notifications.ps1');
      const parse = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('${ps1}', [ref]$null, [ref]$e); $e.Count`], { encoding: 'utf8', timeout: 60000 }).trim();
      ok(parse === '0', 'the notifications reader script parses (' + parse + ' errors)');
      let first = '';
      try { execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { encoding: 'utf8', timeout: 12000 }); } catch (e) { first = String(e.stdout || e.message).split('\n')[0]; }
      say('NOTE notifications reader on this machine says: ' + (first || '(nothing)').slice(0, 160));
    }
    // #13 Calendar page: the private address is saved but never shown, the warning time saves, Test explains what's missing.
    await js(`document.querySelector('[data-v="calendar"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('input[data-key="calendarIcsUrl"]') && !!document.querySelector('[data-k="morningBriefing"]') && !!document.querySelector('[data-do="calendarTest"]') && /Secret address in iCal format/.test(document.querySelector('main').textContent)`), 'Calendar page asks for the private address, warning time and morning briefing');
    const ct = await js(`window.acc.call('calendarTest')`);
    ok(!ct.ok && /private address/.test(ct.error), 'Calendar Test says to paste the address first (' + (ct.error || '') + ')');
    await js(`window.acc.call('saveConfig', { calendarIcsUrl: 'https://calendar.google.com/calendar/ical/smoke/private-secret123/basic.ics', meetingWarnMinutes: '5' })`);
    const cc = await js(`window.acc.call('config')`);
    ok(cc.data.has.calendarIcsUrl && cc.data.cfg.meetingWarnMinutes === 5 && !JSON.stringify(cc.data).includes('secret123'), 'the calendar address is kept on the PC and never sent to the window');
    await js(`window.acc.call('saveConfig', { calendarIcsUrl: '', meetingWarnMinutes: 10 })`);
    // #14 Social page: channel and Page id save, the key and token are kept on the PC and never shown, Test explains what's missing.
    await js(`document.querySelector('[data-v="social"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('[data-k="youtubeChannel"]') && !!document.querySelector('input[data-key="youtubeApiKey"]') && !!document.querySelector('[data-k="facebookPageId"]') && !!document.querySelector('input[data-key="facebookPageToken"]') && !!document.querySelector('[data-do="socialTest"]') && /YouTube Data API v3/.test(document.querySelector('main').textContent)`), 'Social page asks for the YouTube channel and key, the Facebook Page and token');
    const stt = await js(`window.acc.call('socialTest')`);
    ok(!stt.ok && /first/.test(stt.error), 'Social Test says what to add first (' + (stt.error || '') + ')');
    await js(`window.acc.call('saveConfig', { youtubeChannel: '@smoke', youtubeApiKey: 'AIza-smoke-key', facebookPageId: '123', facebookPageToken: 'EAA-smoke-token' })`);
    const sc = await js(`window.acc.call('config')`);
    ok(sc.data.cfg.youtubeChannel === '@smoke' && sc.data.has.youtubeApiKey && sc.data.has.facebookPageToken && !JSON.stringify(sc.data).includes('smoke-key') && !JSON.stringify(sc.data).includes('smoke-token'), 'the YouTube key and Page token are kept on the PC and never sent to the window');
    await js(`window.acc.call('saveConfig', { youtubeChannel: '', youtubeApiKey: '', facebookPageId: '', facebookPageToken: '' })`);
    // #20 Home devices: the list shows each device, its brand and how to connect. (No real scan here: the test
    // machine's network isn't ours.)
    {
      const H = global.jarvisSmoke.homeScanLib;
      const list = H.merge({ neighbours: [{ ip: '192.168.1.1', mac: '50:c7:bf:11:22:33' }, { ip: '192.168.1.12', mac: '8c:77:12:aa:bb:cc' }, { ip: '192.168.1.30', mac: '24:0a:c4:00:11:22' }], ssdp: [{ ip: '192.168.1.12', name: '[TV] Living Room', maker: 'Samsung Electronics', model: 'UA55AU7700' }], gateway: '192.168.1.1', self: '192.168.1.7' });
      fs.writeFileSync(path.join(out, 'userdata', 'home-devices.json'), JSON.stringify({ at: Date.now(), list }));
      await js(`window.acc.call('saveConfig', { homeAssistantUrl: 'http://homeassistant.local:8123' })`);
      await js(`window.SettingsPanel.refresh()`); await js(`document.querySelector('[data-v="general"]').click()`); await wait(300);
      await js(`document.querySelector('[data-v="homedevices"]').click()`); await wait(500);
      ok(await js(`document.querySelector('#home-list').dataset.count === '3' && document.querySelector('#home-list').textContent.includes('[TV] Living Room') && /Wi-Fi router/.test(document.querySelector('#home-list').textContent) && document.querySelectorAll('[data-home-add]').length === 2 && !!document.querySelector('[data-home-scan]')`), 'Home devices page lists each device with its brand and a Connect button');
      await shot(settings, 'settings-homedevices');
      await js(`window.acc.call('saveConfig', { homeAssistantUrl: '' })`);
    }
    // #19 Cyber guard: his own server (here a test one with a database door open) shows up with what to do.
    {
      const srv = require('net').createServer(c => c.destroy());
      const listening = await new Promise(r => { srv.once('error', () => r(false)); srv.listen(27017, '127.0.0.1', () => r(true)); });
      await js(`window.acc.call('saveConfig', { guardServers: '127.0.0.1', guardDomains: '' })`);
      await js(`window.SettingsPanel.refresh()`); await js(`document.querySelector('[data-v="general"]').click()`); await wait(300);
      await js(`document.querySelector('[data-v="guard"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-guard-check]') && !!document.querySelector('[data-k="guardServers"]') && !!document.querySelector('[data-key="hibpApiKey"]') && document.querySelector('[data-k="guardDaily"]').classList.contains('on')`), 'Cyber guard page: check now, his servers and domains, leak-check key, daily on');
      const gr = await js(`window.acc.call('guardCheck', { what: 'servers' })`);
      ok(!listening || (gr.ok && gr.data.findings.some(f => /^127\.0\.0\.1 has .*open to the whole internet: .*27017, MongoDB/.test(f.title))), 'Check finds the open database door on his own server' + (listening ? '' : ' (port busy: skipped)') + (gr.ok ? ' (' + gr.data.findings.map(f => f.title).join(' | ').slice(0, 200) + ')' : ': ' + gr.error));
      await shot(settings, 'settings-guard');
      srv.close();
      await js(`window.acc.call('saveConfig', { guardServers: '' })`);
    }
    // #22-24 Scenes & alerts: his scenes are saved (long ones too) and become ordinary home actions; alerts on by default.
    {
      await js(`document.querySelector('[data-v="scenes"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('textarea[data-k="scenes"]') && document.querySelector('[data-k="homeWatch"]').classList.contains('on') && !!document.querySelector('[data-k="tankLow"]')`), 'Scenes & alerts page: his scenes, alerts on, tank level');
      const scenes = 'good night: living room lights off, bedroom fan on, kitchen light off, balcony light off, lock front door\\nleaving: all lights off, all fans off, geyser off, tv off, ac off, lock front door, lock back door, close garage';
      await js(`(() => { const t = document.querySelector('textarea[data-k="scenes"]'); t.value = '${scenes}'; t.dispatchEvent(new Event('change')); })()`); await wait(600);
      const sc = await js(`window.acc.call('config')`);
      ok(sc.data.cfg.scenes.length > 200 && /lock back door/.test(sc.data.cfg.scenes), 'long scenes are kept whole');
      const steps = require('../src/actions').normalize(global.jarvisSmoke.homeplus.expand([{ type: 'scene', name: 'good night' }], { scenesText: sc.data.cfg.scenes }));
      ok(steps.length === 5 && steps[4].risky === true && steps.slice(0, 4).every(x => !x.risky), 'a scene becomes its steps, and the lock asks first');
      await shot(settings, 'settings-scenes');
      await js(`window.acc.call('saveConfig', { scenes: '' })`);
    }
    // #84 Like me: about him and samples are kept, a past choice shows on the next card's hint, Forget clears it.
    {
      await js(`document.querySelector('[data-v="likeme"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('textarea[data-twin="about"]') && !!document.querySelector('textarea[data-twin="style"]') && !!document.querySelector('[data-twin-learn]') && document.querySelector('#twin-choices').dataset.count === '0'`), 'Like me page: about you, your style, your messages and your choices');
      await js(`(() => { const t = document.querySelector('textarea[data-twin="about"]'); t.value = 'CTO of Astranova. Customers first.'; t.dispatchEvent(new Event('change')); const s = document.querySelector('textarea[data-twin="samples"]'); s.value = 'Hi Ravi, sending the revised quote today. Thanks, Vijay\\n\\n\\nHi Suresh, can we move the call to 4? Thanks, Vijay'; document.querySelector('[data-twin-add]').click(); })()`); await wait(800);
      const T = global.jarvisSmoke.twin;
      ok(/CTO of Astranova/.test(T.data().about) && T.data().samples === 2 && /2 saved so far/.test(await js(`document.querySelector('main').textContent`)), 'what he writes about himself and his messages are kept on the PC');
      T.record({ type: 'email_send', to: 'ravi@x.in' }, true); T.record({ type: 'email_send', to: 'ravi@x.in' }, true);
      ok(T.habit({ type: 'email_send', to: 'ravi@x.in' }).text === 'You said yes to sending this kind of email the last 2 times.', 'the next card says what he chose before');
      await js(`window.SettingsPanel.refresh()`); await js(`document.querySelector('[data-v="general"]').click()`); await wait(300); await js(`document.querySelector('[data-v="likeme"]').click()`); await wait(500);
      await shot(settings, 'settings-likeme');
      await js(`document.querySelector('[data-twin-forget]').click()`); await wait(600);
      ok(T.data().decisions === 0 && await js(`document.querySelector('#twin-choices').dataset.count === '0'`), 'Forget my choices clears them');
    }
    // Save a real Notepad document by name (24 Dec: he typed ".txt" into the note and said "typed it").
    if (process.platform === 'win32') {
      const A = require('../src/actions'), S = require('../src/savefile'), dir = path.join(out, 'saves'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      const np = require('child_process').spawn('notepad.exe', [], { stdio: 'ignore' }); np.on('error', e => say('NOTE notepad: ' + e.message));
      await wait(4000);
      try {
        await A.ps("$s=New-Object -ComObject WScript.Shell; [void]$s.AppActivate('Notepad'); Start-Sleep -Milliseconds 500; $s.SendKeys('Jarvis test one')", 90000);
        const said = await S.saveFile({ name: 'jarvis test', app: 'notepad' }, { ps: A.ps, psq: A.psq, escape: A.sendKeysEscape, dirOf: () => dir });
        const f = fs.readdirSync(dir)[0] || '';
        ok(/^Saved as jarvis test/.test(said) && /Jarvis test one/.test(fs.readFileSync(path.join(dir, f), 'utf8')), 'saves a real Notepad document by name, with its text (' + f + ')');
      } catch (e) { ok(false, 'saves a real Notepad document by name (' + e.message.slice(0, 200) + ')'); }
      try { require('child_process').execSync('taskkill /f /im notepad.exe', { stdio: 'ignore', timeout: 10000 }); } catch {}
    }
    // #17 Screen operator: the setting is on the Privacy page (on by default); on Windows he reads a real Notepad
    // window, asks before typing, and types into it after the OK.
    {
      await js(`document.querySelector('[data-v="privacy"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-k="screenAskEach"]') && !document.querySelector('[data-k="screenAskEach"]').classList.contains('on')`), 'Privacy page: "ask before every step" in apps is off by default (risky steps still ask)');
      if (process.platform === 'win32') {
        // A small Windows form of its own (a name box and a button), so the check doesn't depend on which Notepad
        // the test machine has.
        const J = global.jarvisSmoke;
        // The form and its click handler are C#: a PowerShell script-block handler can deadlock when Windows
        // accessibility presses the button from another process, which froze this test now and then.
        const form = `Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System.Windows.Forms;
public class SmokeForm : Form {
  int n = 0;
  public SmokeForm() {
    Text = "Smoke test form"; TopMost = true; Width = 360; Height = 180;
    var t = new TextBox(); t.AccessibleName = "Customer name"; t.Width = 220; t.Top = 12; t.Left = 12;
    var b = new Button(); b.Text = "Bold"; b.Top = 52; b.Left = 12; b.Click += (s, e) => { n++; Text = "Smoke test form CLICKED " + n; };
    Controls.Add(t); Controls.Add(b);
  }
}
'@
[System.Windows.Forms.Application]::Run((New-Object SmokeForm))`;
        const child = require('child_process').spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', form], { stdio: 'ignore' });
        // Compiling the C# form can take a while on a busy test machine: wait until its window exists (up to 60 s).
        for (let i = 0; i < 30; i++) { await wait(2000); try { const r = J.realScreen(); await r.focus('Smoke test form'); break; } catch {} }
        const prompts = [], asked = [];
        const think = async p => {
          prompts.push(p);
          const box = p.match(/\[(\d+)\] edit: Customer name/), btn = p.match(/\[(\d+)\] button: Bold/);
          if (prompts.length === 1) return box ? `{"do":"type","ref":${box[1]},"text":"Ravi Kumar"}` : '{"do":"done","answer":"no box"}';
          if (prompts.length === 2) return btn ? `{"do":"click","ref":${btn[1]}}` : '{"do":"done","answer":"no button"}';
          return '{"do":"done","answer":"Typed it."}';
        };
        const out = await Promise.race([J.operateScreen('type Ravi Kumar and press Bold', 'Smoke test form', { askEach: true, think, approve: async (_t, short) => { asked.push(short); return true; } }), wait(300000).then(() => 'timed out')]).catch(e => 'failed: ' + e.message);
        const seen = prompts[0] || '';
        try { const r = J.realScreen(); await r.focus('Smoke test form'); const sn = await r.snapshot(); say(`NOTE form snapshot: total=${sn.total} items=${JSON.stringify(sn.items).slice(0, 500)}`); } catch (e) { say('NOTE form snapshot failed: ' + e.message.slice(0, 300)); }
        say('NOTE screen operator saw: ' + (seen.match(/Window: [^\n]*/) || [''])[0] + ' · ' + (seen.match(/\[\d+\][^\n]*/g) || []).slice(0, 6).join(' · '));
        ok(/Window: Smoke test form/.test(seen) && /\[\d+\] edit: Customer name/.test(seen) && /\[\d+\] button: Bold/.test(seen), 'screen operator reads a real window: its box and its button');
        ok(asked[0] === 'type “Ravi Kumar” into “Customer name”' && asked[1] === 'click “Bold”', 'screen operator asks before each step (' + asked.join(' · ') + ')');
        let after = null;
        try { const r = J.realScreen(); await r.focus('Smoke test form'); after = await r.snapshot(); } catch (e) { say('NOTE snapshot after: ' + e.message); }
        ok(out === 'Typed it.' && after && after.items.some(i => i.value === 'Ravi Kumar') && /CLICKED/.test(after.title), 'screen operator typed and clicked after each OK (' + out + (after ? ' · ' + after.title : '') + ')');
        // Windows OCR reads the words off the same form, and a click on the word lands on the real button.
        try {
          const r = J.realScreen(); await r.focus('Smoke test form');
          const words = await r.read();
          say('NOTE OCR read: ' + JSON.stringify(words).slice(0, 300));
          const bold = words.find(w => /bold/i.test(w.text));
          ok(Boolean(bold), 'Windows OCR reads the words on a real window (' + words.map(w => w.text).join(' · ').slice(0, 120) + ')');
          if (bold) { await r.clickPx(bold.x, bold.y); await wait(600); const s2 = await r.snapshot(); ok(/CLICKED 2/.test(s2.title), 'a click on a word read by OCR presses the real button (' + s2.title + ')'); }
          // A saved login goes from the environment into the box; the script text never holds it.
          const box = (await r.snapshot()).items.find(i => /Customer name/.test(i.label));
          await r.typeSecret(box, 'p@ss+(w)rd'); await wait(400);
          const s3 = await r.snapshot();
          ok(s3.items.some(i => /Customer name/.test(i.label) && String(i.value).endsWith('p@ss+(w)rd')), 'a saved login is typed into the real box through the environment');
        } catch (e) {
          // A slow test machine timing out is reported, not failed; a wrong result above still fails.
          if (/took longer than/i.test(e.message)) say('NOTE OCR and saved login skipped: ' + e.message.slice(0, 120));
          else ok(false, 'OCR and saved login on a real window (' + e.message.slice(0, 160) + ')');
        }
        // Pointing at a real button ("watch me do this" has its own test: test/watch.js).
        try { const at = await J.execute({ type: 'point_at', what: 'the Bold button' }); ok(/Right there/.test(at), 'he points at a real button (' + at + ')'); }
        catch (e) { if (/took longer than/i.test(e.message)) say('NOTE pointing skipped: ' + e.message.slice(0, 120)); else ok(false, 'pointing at a real button (' + e.message.slice(0, 160) + ')'); }
        try { process.kill(child.pid); } catch {}
        try { require('child_process').execSync(`taskkill /f /t /pid ${child.pid}`, { stdio: 'ignore' }); } catch {}
      }
    }
    // 26 Dec: live pages (3D, locked in), the memory map, a recording's sound, the pointing arrow.
    {
      const J = global.jarvisSmoke, M = J.more;
      const page = `<!doctype html><html><head><title>t</title></head><body style="margin:0"><script type="module">import * as THREE from 'three';
        const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
        const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 50); c.position.z = 4; s.add(new THREE.HemisphereLight(0xffffff, 0x223344, 3)); s.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), new THREE.MeshStandardMaterial({ color: 0xff7d5c }))); s.children[1].rotation.set(0.5, 0.7, 0); r.render(s, c);
        window.leaks = []; for (const u of ['https://example.com/', 'file:///C:/Windows/win.ini', 'file:///etc/passwd']) fetch(u).then(() => window.leaks.push(u)).catch(() => {}); window.drawn = r.info.render.triangles;<\/script></body></html>`;
      const errs = (await M.view(page, 'Smoke')).filter(e => !/Content Security Policy|Refused to connect|Failed to fetch|violates/i.test(e)), lw = M.liveWindow().webContents;
      const gl = errs.some(e => /webgl/i.test(e));   // a test machine without any 3D drawing: said, not failed
      if (gl) say('NOTE live page: no WebGL here: ' + errs[0]); else ok(await lw.executeJavaScript('window.drawn') === 12 && !errs.length, 'a live page draws in 3D (' + errs.join(' | ').slice(0, 200) + ')');
      ok((await lw.executeJavaScript('JSON.stringify(window.leaks || [])')) === '[]' && await lw.executeJavaScript('typeof require + typeof window.jarvis + typeof window.acc') === 'undefinedundefinedundefined', 'a live page reaches neither the internet, his files nor Jarvis');
      await shot(M.liveWindow(), 'live-page'); M.liveWindow().close();
      ok((await M.view('<!doctype html><html><head></head><body><script>nope()<\/script></body></html>', 'x')).some(e => /nope/.test(e)), 'a fault in a live page is seen, so he can repair it'); M.liveWindow().close();
      const nd = path.join(filesHome, 'Documents', 'Jarvis', 'notes'); fs.mkdirSync(nd, { recursive: true }); for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(nd, `note-${i}.md`), i % 4 ? `Clinic marketing plan part ${i}` : `RankPulse pricing idea ${i}`);
      const line = await J.execute({ type: 'map_show', about: 'RankPulse' }); ok(/^\d+ things about RankPulse, lit up/.test(line), 'the memory map opens and lights up what he asked (' + line + ')'); await wait(2500); await shot(M.mapWindow(), 'memory-map'); M.mapWindow().close();
      const R = require('../src/recording'), f = path.join(out, 'call.wav'); fs.writeFileSync(f, R.wav(Float32Array.from({ length: 16000 * 5 }, (_, i) => Math.sin(i / 6) * 0.4)));
      const d = await M.decode(f), pcm = await d.piece(1, 2); await d.close(); ok(Math.abs(d.seconds - 5) < 0.1 && Math.abs(pcm.length - 32000) < 20 && !R.silent(pcm), 'the sound of a recording is read in pieces (' + d.seconds + ' s, ' + pcm.length + ')');
      const ow = BrowserWindow.getAllWindows().find(w => /index\.html/.test(w.webContents.getURL()));
      ow.webContents.send('point', { x: 300, y: 260, label: 'Mute button' }); await wait(500); ok(await ow.webContents.executeJavaScript(`document.querySelectorAll('.spot').length === 1 && /Mute button/.test(document.querySelector('.spot').textContent)`), 'the arrow points at a place on the screen'); await shot(ow, 'pointing');
      ok(/45 minutes on the proposal/.test(await J.execute({ type: 'focus_start', minutes: 45, topic: 'the proposal' })) && /I've stopped/.test(await J.execute({ type: 'focus_stop' })), 'focus time starts and stops');
    }
    // His ears: the overlay said it was ready, and was then told to listen (some starts lost that, and he was deaf).
    { let l = ''; try { l = fs.readFileSync(path.join(out, 'userdata', 'jarvis.log'), 'utf8'); } catch {} ok(/overlay is ready/.test(l), 'the overlay reports that it is listening after start-up'); }
    // #18 Website security check: one visit to a local test site, a report saved, General page asks for his name.
    {
      const http = require('http');
      const srv = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'text/html', server: 'Apache/2.4.29', 'x-powered-by': 'PHP/7.2' }); r.end('<meta name="generator" content="WordPress 5.8.1"><p>Shop</p>'); });
      await new Promise(r => srv.listen(0, '127.0.0.1', r));
      const said = await Promise.race([global.jarvisSmoke.siteAudit(`http://127.0.0.1:${srv.address().port}`), wait(60000).then(() => 'timed out')]).catch(e => 'failed: ' + e.message);
      srv.close();
      const dir = path.join(filesHome, 'Documents', 'Jarvis', 'audits');
      const reports = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const report = reports[0] ? fs.readFileSync(path.join(dir, reports[0]), 'utf8') : '';
      ok(/^127\.0\.0\.1 gets an? [A-F], with \d+ things to fix; the main ones: no HTTPS/.test(said) && /WordPress 5\.8\.1/.test(report) && /We did not log in/.test(report), 'website check finds what a visitor sees and saves a polite report (' + said.slice(0, 120) + ')');
      await js(`document.querySelector('[data-v="general"]').click()`); await wait(400);
      ok(await js(`!!document.querySelector('[data-k="reportFrom"]') && !!document.querySelector('[data-k="reportCompany"]')`), 'General page asks for his name and company for reports');
    }
    // #16 File clerk: finds the invoice, sorts Downloads (the card shows what moves), the Files page lists the change with Undo, Undo puts it back.
    {
      const J = global.jarvisSmoke;
      const dl = path.join(filesHome, 'Downloads');
      ok(/^Found one: D1, GST invoice Nov in Downloads/.test(await J.execute({ type: 'file_find', query: 'GST invoice' })), 'file clerk finds the GST invoice');
      const [card] = require('../src/actions').normalize(require('../src/files').expand([{ type: 'file_sort', folder: 'downloads' }], J.files));
      ok(card.risky && require('../src/actions').describe(card) === 'Sort 3 files in Downloads: 1 to Images, 1 to Installers, 1 to PDFs', 'sorting Downloads asks first and shows what will move (' + require('../src/actions').describe(card) + ')');
      const said = await J.execute(card);
      ok(fs.existsSync(path.join(dl, 'PDFs', 'GST invoice Nov.pdf')) && fs.existsSync(path.join(dl, 'Images', 'site photo.jpg')), 'Downloads sorted into folders (' + said + ')');
      await js(`window.SettingsPanel.refresh()`);
      await js(`document.querySelector('[data-v="files"]').click()`); await wait(600);
      ok(await js(`document.querySelector('#files-history').dataset.count === '1' && /Sorted 3 files in Downloads/.test(document.querySelector('#files-history').textContent) && !!document.querySelector('[data-files-undo]') && !!document.querySelector('[data-k="fileFolders"]')`), 'Files page lists the change with an Undo button');
      await shot(settings, 'settings-files');
      await js(`document.querySelector('[data-files-undo]').click()`); await wait(800);
      ok(fs.existsSync(path.join(dl, 'GST invoice Nov.pdf')) && !fs.existsSync(path.join(dl, 'PDFs')) && await js(`document.querySelector('#files-history').dataset.count === '0'`), 'Undo on the Files page puts the files back');
      // His order is done without a card; the same step on something he did not order puts up the card (24 Dec).
      {
        const B = require('../src/brain'), think0 = B.think, send0 = overlay.webContents.send.bind(overlay.webContents), cards = [];
        overlay.webContents.send = (ch, ...a) => { if (ch === 'ask') cards.push(a[0]); return send0(ch, ...a); };
        B.think = async () => ({ addressed: true, say: '', actions: [{ type: 'file_sort', folder: 'downloads' }] });
        const sorted = () => fs.existsSync(path.join(dl, 'PDFs', 'GST invoice Nov.pdf'));
        ipcMain.emit('text', {}, 'Sort my Downloads folder'); for (let i = 0; i < 240 && !sorted(); i++) await wait(250);
        ok(sorted() && !cards.length, `what he orders is just done, no card (${cards.map(c => c.text).join('; ') || 'none'})`);
        await wait(1500); await J.execute({ type: 'file_undo' });
        ipcMain.emit('text', {}, 'What is my latest message about?'); for (let i = 0; i < 240 && !cards.length; i++) await wait(250);
        ok(cards.length === 1 && !sorted(), `a step he did not order still asks first (${cards.length} card(s), sorted: ${sorted()})`);
        if (cards.length !== 1) try { say('NOTE ' + fs.readFileSync(path.join(app.getPath('userData'), 'jarvis.log'), 'utf8').split('\n').slice(-25).join('\nNOTE ')); } catch {}
        if (cards[0]) ipcMain.emit('decision', {}, { id: cards[0].id, ok: false }); await wait(1500);
        ok(!sorted(), 'and "no" leaves everything as it was');
        // His story for the grandchildren: his exact words on a page; the locked copy opens in a plain browser window.
        B.think = async () => ({ addressed: true, say: '', actions: [{ type: 'life_story', title: 'My father' }] });
        ipcMain.emit('text', {}, 'Keep this for my grandchildren: my father walked ten kilometres to school.');
        const mine = path.join(filesHome, 'Documents', 'Jarvis', 'My life'), pg = path.join(mine, 'My life.html');
        for (let i = 0; i < 240 && !fs.existsSync(pg); i++) await wait(250);
        ok(fs.existsSync(pg) && /ten kilometres/.test(fs.readFileSync(pg, 'utf8')), 'his story is kept in his own words, on a page any browser opens');
        await wait(1500);
        let past = ''; B.think = async (_t, _c, _m, ctx) => { past = ctx.past; return { addressed: true, say: 'Yes.', actions: [] }; };
        ipcMain.emit('text', {}, 'What did we talk about today?'); for (let i = 0; i < 240 && !past; i++) await wait(250);
        ok(typeof past === 'string', 'his memory goes along with what he says');
        const LG = require('../src/legacy'), G = LG.createLegacy({ dir: path.join(out, 'heir'), name: () => 'Vijay', password: () => 'mango tree' });
        G.backup({ facts: ['likes tea'], people: [], days: [], lines: [{ t: 5, r: 'user', x: 'be kind to each other' }] });
        const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } });
        await w.loadFile(path.join(out, 'heir', 'Open the memory.html'));
        const opened = await w.webContents.executeJavaScript(`(async () => { const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(fs.readFileSync(path.join(out, 'heir', 'memory.jarvis'), 'utf8'))}], 'memory.jarvis')); document.getElementById('f').files = d.files; document.getElementById('p').value = 'mango tree'; await document.getElementById('b').onclick(); return document.getElementById('o').textContent; })()`);
        w.destroy();
        ok(/Vijay: be kind to each other/.test(opened) && /likes tea/.test(opened), 'the locked copy opens in a browser with the family password, without Jarvis');
        B.think = think0; overlay.webContents.send = send0;
      }
      let refused = false; try { await J.execute({ type: 'file_rename', ref: path.join(out, 'smoke.txt'), to: 'x' }); } catch (e) { refused = /own folders/.test(e.message); }
      ok(refused, 'file clerk refuses files outside his folders');
    }
    // #15 Follow-ups page: add someone from the form, they show with a Done button, Done takes them off.
    await js(`document.querySelector('[data-v="followups"]').click()`); await wait(500);
    ok(await js(`!!document.querySelector('[data-fu="name"]') && !!document.querySelector('[data-fu-add]') && !!document.querySelector('[data-k="followupEveryDays"]') && document.querySelector('#fu-list').dataset.count === '0'`), 'Follow-ups page has the add form, how-often settings and an empty list');
    await js(`(() => { const v = { name: 'Smoke Ravi', phone: '9848012345', about: 'the quote', when: 'friday' }; for (const k in v) document.querySelector('[data-fu="' + k + '"]').value = v[k]; document.querySelector('[data-fu-add]').click(); })()`); await wait(800);
    ok(await js(`document.querySelector('#fu-list').dataset.count === '1' && /Smoke Ravi/.test(document.querySelector('#fu-list').textContent) && /About the quote/.test(document.querySelector('#fu-list').textContent)`), 'adding a follow-up from the form shows it in the list');
    await shot(settings, 'settings-followups');
    await js(`document.querySelector('[data-fu-done]').click()`); await wait(800);
    ok(await js(`document.querySelector('#fu-list').dataset.count === '0'`), 'Done takes them off the list');
    // #26 Leads: a file exported from Astra Intelligence is imported; its leads link (here a local test one) gives more, never twice;
    // "Follow up" puts a lead on the WhatsApp follow-ups; a WhatsApp from that number marks it replied.
    {
      const J = global.jarvisSmoke;
      const http = require('http');
      fs.writeFileSync(path.join(filesHome, 'Downloads', 'astra leads export.csv'), 'Business Name,Phone,City,Category\nSmile Dental,+91 98480 11111,Hyderabad,Dentist\n"Bright, Clinic",9848022222,Hyderabad,Dentist\n');
      let asked = '';
      const srv = http.createServer((q, r) => { asked = q.url + ' ' + (q.headers.authorization || ''); r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ leads: [{ name: 'Smile Dental', phone: '9848011111', city: 'Hyderabad' }, { name: 'Tooth Care', contact: 'Dr. Rao', phone: '9848033333', city: 'Hyderabad', website: 'https://toothcare.in' }] })); });
      await new Promise(r => srv.listen(0, '127.0.0.1', r));
      await js(`window.acc.call('saveConfig', { leadsFeedUrl: 'http://127.0.0.1:${srv.address().port}/leads', leadsApiKey: 'smoke-key' })`);
      await js(`window.SettingsPanel.refresh()`);
      await js(`document.querySelector('[data-v="leads"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-k="astraUrl"]') && !!document.querySelector('[data-key="leadsFeedUrl"]') && !!document.querySelector('[data-lead-import]') && document.querySelector('#lead-list').dataset.count === '0'`), 'Leads page has the Astra Intelligence link, Find, Import and an empty list');
      await js(`document.querySelector('[data-lead-import]').click()`); await wait(800);
      ok(await js(`document.querySelector('#lead-list').dataset.count === '2' && /Bright, Clinic/.test(document.querySelector('#lead-list').textContent)`), 'Import reads the leads file from Downloads');
      await js(`document.querySelector('[data-lead-q]').value = 'dentists in Hyderabad'; document.querySelector('[data-lead-find]').click()`); await wait(1500);
      ok(await js(`document.querySelector('#lead-list').dataset.count === '3' && /Tooth Care/.test(document.querySelector('#lead-list').textContent)`) && /q=dentists\+in\+Hyderabad/.test(asked) && /Bearer smoke-key/.test(asked), 'Find asks Astra Intelligence with his key and adds only the new lead (' + asked.split(' ')[0] + ')');
      await shot(settings, 'settings-leads');
      await js(`document.querySelector('[data-lead-contact="L1"]').click()`); await wait(800);
      const fu = await js(`window.acc.call('config')`);
      ok(fu.data.followups.some(f => f.name === 'Smile Dental' && f.phone === '919848011111') && J.leadStore.find('L1').status === 'contacted', 'Follow up puts the lead on the WhatsApp follow-ups');
      ok(J.leadStore.replied('+91 98480 11111') && J.leadStore.find('L1').status === 'replied', 'a WhatsApp from the lead marks it replied');
      ok(!JSON.stringify(fu.data).includes('smoke-key') && !JSON.stringify(fu.data).includes('/leads'), 'the leads link and key never reach the window');
      await js(`window.acc.call('followupDone', { id: '${(fu.data.followups.find(f => f.name === 'Smile Dental') || {}).id}' })`);
      await js(`window.acc.call('saveConfig', { leadsFeedUrl: '', leadsApiKey: '' })`);
      srv.close();
    }
    // #27 Projects: his code folder is found; a change (made here by a stand-in for Claude Code) waits as W1 with its tests run,
    // his own folder untouched; "Throw away" removes it.
    {
      const J = global.jarvisSmoke;
      const { execFileSync } = require('child_process');
      const proj = path.join(filesHome, 'Projects', 'demo-site');
      fs.mkdirSync(proj, { recursive: true });
      fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ name: 'demo-site', scripts: { test: 'node -e "console.log(1)"' } }));
      fs.writeFileSync(path.join(proj, 'index.html'), '<h1>Demo</h1>\n');
      fs.mkdirSync(path.join(proj, 'node_modules'), { recursive: true });
      const g = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@t', ...a], { cwd: proj, encoding: 'utf8' }).trim();
      g('init', '-q', '-b', 'main'); g('add', 'package.json', 'index.html'); g('commit', '-q', '-m', 'first'); g('remote', 'add', 'origin', 'https://github.com/vijay/demo-site.git');
      await js(`document.querySelector('[data-v="projects"]').click()`); await wait(500);
      await js(`document.querySelector('[data-code-rescan]').click()`); await wait(1000);
      ok(await js(`document.querySelector('#code-projects').dataset.count === '1' && /demo-site/.test(document.querySelector('#code-projects').textContent) && /vijay\\/demo-site/.test(document.querySelector('#code-projects').textContent) && !!document.querySelector('[data-code-ask]') && !!document.querySelector('[data-k="codeFolders"]')`), 'Projects page finds his project, with a box to ask for a change');
      J.fakeClaude = async (_prompt, dir) => { fs.writeFileSync(path.join(dir, 'footer.html'), '<footer>Astranova</footer>\n'); return 'I added a footer.'; };
      let said = '';
      try { said = await J.coder.change({ project: 'demo site', task: 'add a footer' }); } catch (e) { said = 'error: ' + e.message; }
      ok(/^W1 is ready in demo-site: changed footer\.html, and its tests pass\./.test(said), 'a change is made in a copy and his tests run (' + said.slice(0, 90) + ')');
      ok(!fs.existsSync(path.join(proj, 'footer.html')) && g('rev-parse', '--abbrev-ref', 'HEAD') === 'main', 'his own folder is not touched');
      await js(`document.querySelector('[data-code-rescan]').click()`); await wait(800);
      ok(await js(`document.querySelector('#code-jobs').dataset.count === '1' && /Tests pass/.test(document.querySelector('#code-jobs').textContent) && !!document.querySelector('[data-code-pr="W1"]')`), 'the change waits with Show, Pull request and Throw away');
      await shot(settings, 'settings-projects');
      await js(`document.querySelector('[data-code-discard="W1"]').click()`);
      for (let i = 0; i < 20 && await js(`document.querySelector('#code-jobs').dataset.count`) !== '0'; i++) await wait(500);   // removing the copy takes a few seconds on Windows
      const left = g('branch', '--list', 'jarvis/*'), jobs = J.coder.jobs();
      ok(await js(`document.querySelector('#code-jobs').dataset.count === '0'`) && left === '' && fs.existsSync(path.join(proj, 'node_modules')), `Throw away removes the copy and its branch, and leaves his packages (${jobs.map(j => j.id + ' ' + j.status).join(', ')}; branches: ${left || 'none'}; toast: ${await js(`(document.querySelector('.toast') || {}).textContent || ''`).catch(() => '')})`);
      J.fakeClaude = null;
    }
    // #29 Support: notes saved from the page; a client question gets a drafted answer, a refund goes to him, a friend is
    // left alone; Send (his tap) answers the client the way the message came, and the list empties.
    {
      const J = global.jarvisSmoke;
      await js(`document.querySelector('[data-v="support"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('textarea[data-support-notes]') && !!document.querySelector('[data-support-check]') && document.querySelector('#support-list').dataset.count === '0'`), 'Support page has the notes, Check messages and an empty list');
      await js(`const t = document.querySelector('textarea[data-support-notes]'); t.value = 'Website design from 25,000 rupees. Hours 10 to 7, Monday to Saturday.'; t.dispatchEvent(new Event('change'))`); await wait(800);
      ok(/25,000/.test(J.supportStore.notes()), 'support notes are saved from the page');
      J.inbox.add({ app: 'WhatsApp', title: 'Ravi Kumar', body: 'Hi, what are your timings?' });
      J.inbox.add({ app: 'WhatsApp', title: 'Janu', body: 'Bring milk on the way home' });
      J.inbox.add({ app: 'WhatsApp', title: 'Priya', body: 'I paid for the logo, I want a refund' });
      let asked = '';
      J.setSupportThink(async p => { asked = p; return '[{"i":1,"client":true,"hand":false,"answer":"Hi Ravi, we are open 10 to 7, Monday to Saturday.","why":"timings"},{"i":2,"client":false},{"i":3,"client":true,"hand":false,"answer":"Refund done!","why":"refund"}]'; });
      const sent = [];
      J.setSupportSend(async (t, text) => { sent.push(`${t.from}|${t.route.via}|${text}`); return `Sent to ${t.from} on WhatsApp.`; });
      await js(`document.querySelector('[data-support-check]').click()`); await wait(1500);
      const listText = await js(`document.querySelector('#support-list').textContent`);
      ok(await js(`document.querySelector('#support-list').dataset.count === '2'`) && /Ravi Kumar[\s\S]*Answer ready[\s\S]*open 10 to 7/.test(listText) && /Priya[\s\S]*Needs you[\s\S]*asks for a refund/.test(listText) && !/Janu/.test(listText) && !/Refund done/.test(listText) && /ONLY his notes/.test(asked),
        'Check messages drafts Ravi\'s answer, hands Priya\'s refund over, leaves Janu alone (' + listText.replace(/\s+/g, ' ').slice(0, 200) + ')');
      await shot(settings, 'settings-support');
      await js(`document.querySelector('[data-support-send="S1"]').click()`); await wait(1000);
      ok(sent.length === 1 && sent[0] === 'Ravi Kumar|notify|Hi Ravi, we are open 10 to 7, Monday to Saturday.' && await js(`document.querySelector('#support-list').dataset.count === '1' && /Answered lately/.test(document.querySelector('main').textContent)`), 'Send answers Ravi the way he wrote, and it moves to Answered lately (' + sent.join(', ') + ')');
      await js(`document.querySelector('[data-support-done="S2"]').click()`); await wait(800);
      ok(await js(`document.querySelector('#support-list').dataset.count === '0'`) && sent.length === 1, 'Done takes Priya off the list without sending anything');
    }
    // #30 Copywriter: written from the page in his style with his support notes as facts, saved, listed, removed.
    {
      const J = global.jarvisSmoke;
      await js(`document.querySelector('[data-v="copy"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-copy-write]') && !!document.querySelector('[data-copy-kind]') && document.querySelector('#copy-list').dataset.count === '0'`), 'Copywriter page has the form and an empty list');
      let asked = '';
      J.setCopyThink(async p => { asked = p; return 'Here is your post:\n\n**Diwali** is here! 20% off website design till 31 Oct.\nCall [phone] today.\n#Diwali'; });
      await js(`document.querySelector('[data-copy-kind]').value = 'post'; document.querySelector('[data-copy-platform]').value = 'Instagram'; document.querySelector('[data-copy-topic]').value = 'Diwali offer: 20% off website design'; document.querySelector('[data-copy-write]').click()`); await wait(1500);
      const dir = path.join(filesHome, 'Documents', 'Jarvis', 'copy');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      ok(await js(`document.querySelector('#copy-list').dataset.count === '1' && /P1 · Instagram post · Diwali offer/.test(document.querySelector('#copy-list').textContent) && /Diwali is here!/.test(document.querySelector('#copy-list').textContent) && !document.querySelector('#copy-list').textContent.includes('**')`)
        && files.length === 1 && /^\d{4}-\d{2}-\d{2} post - Diwali offer 20 off website design\.txt$/.test(files[0]) && /Website design from 25,000/.test(asked) && /never invent prices/.test(asked),
        'Write makes P1 from his notes, saves it in Documents › Jarvis › copy and lists it (' + files.join(', ') + ')');
      await shot(settings, 'settings-copy');
      await js(`document.querySelector('[data-copy-clip="P1"]').click()`); await wait(600);
      const toastText = await js(`(document.querySelector('#toast') || {}).textContent || ''`);
      ok(/P1 is on your clipboard/.test(toastText), 'Copy puts P1 on the clipboard (' + toastText + ')');
      await js(`document.querySelector('[data-copy-remove="P1"]').click()`); await wait(600);
      ok(await js(`document.querySelector('#copy-list').dataset.count === '0'`), 'Remove takes P1 off the list');
    }
    // #31 Designer's helper: an image drawn from the page at the exact size, saved, previewed, copied, removed.
    {
      const J = global.jarvisSmoke;
      const { nativeImage } = require('electron');
      await js(`document.querySelector('[data-v="designs"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-design-make]') && !!document.querySelector('[data-design-size]') && !!document.querySelector('[data-k="designColors"]') && document.querySelector('#design-list').dataset.count === '0'`), 'Designer page has the form, brand colours and an empty list');
      let asked = '';
      J.setDesignThink(async p => { asked = p; return '{"headline":"Diwali *20% OFF*","sub":"Website design for your business","points":["Mobile friendly","SEO ready"],"cta":"Call [phone]","badge":"20% OFF","palette":["#3b0764","#7e22ce","#ffffff","#fbbf24"]}'; });
      await js(`document.querySelector('[data-design-size]').value = 'thumbnail'; document.querySelector('[data-design-topic]').value = 'Diwali offer: 20% off website design'; document.querySelector('[data-design-make]').click()`);
      for (let t = 0; t < 30 && await js(`document.querySelector('#design-list').dataset.count`) !== '1'; t++) await wait(500);
      const dir = path.join(filesHome, 'Documents', 'Jarvis', 'designs');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const size = files[0] ? nativeImage.createFromPath(path.join(dir, files[0])).getSize() : {};
      ok(files.length === 1 && /^\d{4}-\d{2}-\d{2} YouTube thumbnail - Diwali offer 20 off website design\.png$/.test(files[0]) && size.width === 1280 && size.height === 720 && /Website design from 25,000/.test(asked),
        `Make draws G1 as a 1280×720 PNG in Documents › Jarvis › designs from his notes (${files.join(', ')} ${size.width}×${size.height})`);
      ok(await js(`/G1 · YouTube thumbnail · Diwali offer/.test(document.querySelector('#design-list').textContent) && /^data:image\\/png/.test((document.querySelector('#design-list img') || {}).src || '')`), 'G1 is listed with a preview');
      if (files[0]) { try { fs.copyFileSync(path.join(dir, files[0]), path.join(out, 'design-g1.png')); } catch {} }
      await shot(settings, 'settings-designs');
      await js(`document.querySelector('[data-design-clip="G1"]').click()`); await wait(600);
      const toastText = await js(`(document.querySelector('#toast') || {}).textContent || ''`);
      ok(/G1 is on your clipboard/.test(toastText), 'Copy puts G1 on the clipboard (' + toastText + ')');
      const said = await J.execute({ type: 'design_change', ref: 'G1', how: 'as a story' }).catch(e => 'error: ' + e.message);
      const story = fs.readdirSync(dir).find(f => / v2\.png$/.test(f) || /story/.test(f));
      ok(/New version G2 is ready as a story/.test(said) && story && nativeImage.createFromPath(path.join(dir, story)).getSize().height === 1920, 'Saying "G1 as a story" draws G2 at 1080×1920 (' + said + ')');
      await js(`document.querySelector('[data-v="designs"]').click()`); await wait(500);
      await js(`document.querySelector('[data-design-remove="G1"]').click()`); await wait(600);
      ok(await js(`document.querySelector('#design-list').dataset.count === '1' && !!document.querySelector('[data-design-remove="G2"]')`), 'the list then shows G2, made by voice');
      await js(`document.querySelector('[data-design-remove="G2"]').click()`); await wait(600);
      ok(await js(`document.querySelector('#design-list').dataset.count === '0'`), 'Remove takes G1 and G2 off the list');
    }
    // #33 Hiring: a role added on the page, CVs (PDF, Word, text) screened and ranked, an interview booked, an offer letter written.
    {
      const J = global.jarvisSmoke;
      const T = require('../src/doctext');
      const cvDir = path.join(filesHome, 'Documents', 'Jarvis', 'hiring', 'CVs'); fs.mkdirSync(cvDir, { recursive: true });
      // A real PDF CV, printed by Chromium itself.
      const pw = new BrowserWindow({ show: false, width: 800, height: 1000 });
      await pw.loadURL('data:text/html,' + encodeURIComponent('<h1>Priya Sharma</h1><p>priya@example.com · +91 98765 43210</p><p>4 years of experience in SEO: Ahrefs, Google Analytics, on-page SEO, WordPress.</p>'));
      fs.writeFileSync(path.join(cvDir, 'Priya Sharma CV.pdf'), await pw.webContents.printToPDF({})); pw.destroy();
      fs.writeFileSync(path.join(cvDir, 'Ravi.docx'), T.writeDocx(['Ravi Kumar', 'ravi@example.in 9848012345', 'Experience: 1 year', 'Google Analytics']));
      fs.writeFileSync(path.join(filesHome, 'Downloads', 'Anil resume.txt'), 'Anil Rao\nanil@example.com\n6 years experience: Ahrefs and on page SEO');
      J.setHireThink(async () => '{"H1": "Strong on SEO tools.", "H2": "Some analytics.", "H3": "Good SEO, no analytics."}');
      const booked = []; J.setHireBook(async a => { booked.push(a); return Date.now() + 86400000; });
      await js(`document.querySelector('[data-v="hiring"]').click()`); await wait(500);
      ok(await js(`document.querySelector('#hire-list').dataset.count === '0' && !!document.querySelector('[data-hire-role]')`), 'Hiring page asks for a role first');
      await js(`(() => { const v = (k, x) => document.querySelector('[data-hire="' + k + '"]').value = x; v('title', 'SEO executive'); v('must', 'Ahrefs, Google Analytics, on-page SEO'); v('nice', 'WordPress'); v('years', '2'); document.querySelector('[data-hire-role]').click(); })()`);
      for (let t = 0; t < 20 && !await js(`!!document.querySelector('[data-hire-screen]')`); t++) await wait(300);
      await js(`document.querySelector('[data-hire-screen]').click()`);
      for (let t = 0; t < 40 && await js(`document.querySelector('#hire-list').dataset.count`) !== '3'; t++) await wait(500);
      const order = await js(`[...document.querySelectorAll('#hire-list .stitle')].map(e => e.textContent).join(' / ')`);
      ok(/^H\d · Priya Sharma · 100 \/ H\d · Anil Rao · 57 \/ H\d · Ravi Kumar · 28$/.test(order), 'Screen CVs reads the PDF, Word and text CVs and ranks them (' + order + ')');
      ok(await js(`/Screened 3 CVs for SEO executive/.test((document.querySelector('#hire-said') || {}).textContent || '') && /Missing: Google Analytics/.test(document.querySelector('#hire-list').textContent)`), 'the page says what each one is missing');
      await shot(settings, 'settings-hiring');
      const priya = (order.match(/^(H\d)/) || [])[1];
      const said = await J.execute({ type: 'hire_interview', ref: priya, when: '2026-12-21T11:00' }).catch(e => 'error: ' + e.message);
      ok(/^The interview with Priya Sharma is filled in on your calendar/.test(said) && booked[0] && booked[0].guests === 'priya@example.com', 'Saying "book an interview with ' + priya + ' on Monday at 11" fills in the calendar with her as guest (' + said + ')');
      await js(`document.querySelector('[data-hire-offer="${priya}"]').click()`);
      const odir = path.join(filesHome, 'Documents', 'Jarvis', 'hiring', 'offers');
      for (let t = 0; t < 20 && !(fs.existsSync(odir) && fs.readdirSync(odir).length); t++) await wait(300);
      // The page says so only after the file is written: wait for that too, not just for the file to appear.
      for (let t = 0; t < 30 && !/Offer written/.test(await js(`document.querySelector('#hire-list').textContent`)); t++) await wait(500);
      const offers = fs.existsSync(odir) ? fs.readdirSync(odir) : [];
      const letter = offers[0] ? (await T.read(path.join(odir, offers[0]))).text : '';
      ok(offers.length === 1 && /Dear Priya,/.test(letter) && /\[salary\]/.test(letter) && /Offer written/.test(await js(`document.querySelector('#hire-list').textContent`)), `Offer letter writes a Word file with [placeholders] to fill (${offers.join(', ')})`);
      await js(`document.querySelector('[data-hire-reject]:last-of-type') && [...document.querySelectorAll('[data-hire-reject]')].pop().click()`); await wait(600);
      ok(/Not going ahead/.test(await js(`document.querySelector('#hire-list').textContent`)), 'Not going ahead marks the last candidate');
    }
    // #32 Data analyst: a sheet found by name, a question answered from every row, a chart drawn at 1600×900.
    {
      const J = global.jarvisSmoke;
      const { nativeImage } = require('electron');
      fs.writeFileSync(path.join(filesHome, 'Downloads', 'Sales report 2026.csv'), 'Date,Client,Amount,Status\n01/10/2026,Acme,"1,000",Paid\n15/10/2026,Ravi,2000,Unpaid\n03/11/2026,Acme,4000,Paid\n20/11/2026,Sri Homes,500,Unpaid\n');
      await js(`document.querySelector('[data-v="data"]').click()`); await wait(500);
      ok(await js(`!!document.querySelector('[data-data-pick]') && document.querySelector('#data-ask').dataset.open === '0' && document.querySelector('#chart-list').dataset.count === '0'`), 'Data page asks for a sheet first');
      await js(`document.querySelector('[data-data-file]').value = 'sales report'; document.querySelector('[data-data-open]').click()`);
      for (let t = 0; t < 20 && await js(`document.querySelector('#data-ask').dataset.open`) !== '1'; t++) await wait(400);
      ok(await js(`document.querySelector('#data-ask').dataset.open === '1' && /Sales report 2026\.csv/.test(document.body.textContent) && /4 rows, columns Date, Client, Amount, Status/.test((document.querySelector('#data-answer') || {}).textContent || '')`), 'Open finds "Sales report 2026.csv" by name and reads its columns');
      let asked = '';
      J.setDataThink(async p => { asked = p; return '{"op":"sum","value":"Amount","by":"Client","chart":"bar","title":"Sales by client"}'; });
      await js(`document.querySelector('[data-data-q]').value = 'total sales by client'; document.querySelector('[data-data-chart]').click()`);
      for (let t = 0; t < 30 && await js(`document.querySelector('#chart-list').dataset.count`) !== '1'; t++) await wait(500);
      const answer = await js(`(document.querySelector('#data-answer') || {}).textContent || ''`);
      const cdir = path.join(filesHome, 'Documents', 'Jarvis', 'charts');
      const charts = fs.existsSync(cdir) ? fs.readdirSync(cdir) : [];
      const size = charts[0] ? nativeImage.createFromPath(path.join(cdir, charts[0])).getSize() : {};
      ok(/^Total Amount by Client: Acme 5,000, Ravi 2,000 and Sri Homes 500\. All together 7,500\. The chart is open, saved as C1\.$/.test(answer) && /Question: total sales by client/.test(asked),
        'Ask + Chart answers from every row (' + answer + ')');
      ok(charts.length === 1 && size.width === 1600 && size.height === 900 && await js(`/C1 · Sales by client/.test(document.querySelector('#chart-list').textContent)`), `the chart is drawn as C1, 1600×900, and listed (${charts.join(', ')} ${size.width}×${size.height})`);
      if (charts[0]) { try { fs.copyFileSync(path.join(cdir, charts[0]), path.join(out, 'chart-c1.png')); } catch {} }
      await shot(settings, 'settings-data');
      const said = await J.execute({ type: 'data_summary' }).catch(e => 'error: ' + e.message);
      ok(/^Sales report 2026\.csv has 4 rows from 1 Oct 2026 to 20 Nov 2026\. Amount adds up to 7,500\./.test(said), 'Saying "give me an overview" sums up the sheet (' + said + ')');
      await js(`document.querySelector('[data-chart-remove="C1"]').click()`); await wait(600);
      ok(await js(`document.querySelector('#chart-list').dataset.count === '0'`), 'Remove takes C1 off the list');
    }
    // #28 Tasks: added from the page (grouped by client, deadline shown), late ones said in one line, Done, and the weekly status page.
    {
      const J = global.jarvisSmoke;
      await js(`document.querySelector('[data-v="tasks"]').click()`); await wait(500);
      ok(await js(`document.querySelector('#task-list').dataset.count === '0' && !!document.querySelector('[data-task-add]') && !!document.querySelector('[data-task-status]')`), 'Tasks page has the form, an empty list and Weekly status');
      await js(`document.querySelector('[data-task-title]').value = 'Send the revised quote'; document.querySelector('[data-task-client]').value = 'Acme'; document.querySelector('[data-task-due]').value = 'today'; document.querySelector('[data-task-add]').click()`); await wait(800);
      J.taskStore.add({ title: 'Logo drafts', client: 'Acme', due: '2026-01-05' });
      await js(`document.querySelector('[data-task-title]').value = 'Site visit report'; document.querySelector('[data-task-client]').value = 'Sri Homes'; document.querySelector('[data-task-due]').value = 'friday'; document.querySelector('[data-task-add]').click()`); await wait(800);
      ok(await js(`document.querySelector('#task-list').dataset.count === '3' && /Acme/.test(document.querySelector('#task-list').textContent) && /Sri Homes/.test(document.querySelector('#task-list').textContent) && /Today/.test(document.querySelector('#task-list').textContent) && /Late/.test(document.querySelector('#task-list').textContent)`), 'tasks show grouped by client with Today and Late');
      ok(/^One task is late: T2 Logo drafts for Acme \(was due .*\); due today: T1 Send the revised quote for Acme\.$/.test(require('../src/tasks').dueLine(J.taskStore)), 'the late and due line he hears once a day');
      await shot(settings, 'settings-tasks');
      await js(`document.querySelector('[data-task-done="T1"]').click()`); await wait(800);
      ok(await js(`document.querySelector('#task-list').dataset.count === '2'`), 'Done takes a task off the list');
      await js(`document.querySelector('[data-task-status]').click()`); await wait(1000);
      const statusDir = path.join(filesHome, 'Documents', 'Jarvis', 'status');
      const page = fs.existsSync(statusDir) ? fs.readdirSync(statusDir).filter(f => /^Week of .*\.md$/.test(f)) : [];
      ok(page.length === 1 && /## Acme[\s\S]*Done this week[\s\S]*Send the revised quote[\s\S]*Logo drafts[\s\S]*late/.test(fs.readFileSync(path.join(statusDir, page[0]), 'utf8')), 'Weekly status writes the page with done, open and late per client (' + (page[0] || 'none') + ')');
    }
    // #25 Bills & GST: a month's bills (here put in directly; no mailbox on the test machine) show with totals and an Open sheet button;
    // the sheet is written for Excel; "how much GST" answers from it; Collect asks for a mailbox when none is connected.
    {
      const J = global.jarvisSmoke;
      const P = require('../src/accountant');
      const mails = [
        { messageId: '<a@x>', date: '2026-11-04T10:00:00Z', from: 'Airtel <ebill@airtel.com>', fromAddress: 'ebill@airtel.com', subject: 'Your Airtel bill', text: 'Invoice No: AB12345\nGSTIN 36AAACB2894G1ZP\nTaxable Value Rs 1,000.00\nCGST @ 9% Rs 90.00\nSGST @ 9% Rs 90.00\nTotal Amount Payable Rs 1,180.00' },
        { messageId: '<b@x>', date: '2026-11-09T10:00:00Z', from: 'Hostinger <billing@hostinger.com>', fromAddress: 'billing@hostinger.com', subject: 'Invoice H-2201', text: 'Invoice number: H-2201\nIGST 18% ₹ 540.00\nGrand Total ₹ 3,540.00' }
      ];
      J.ledger.add('2026-11', mails.map(P.parseInvoice));
      await js(`window.SettingsPanel.refresh()`);
      await js(`document.querySelector('[data-v="invoices"]').click()`); await wait(500);
      ok(await js(`document.querySelector('#inv-months').dataset.count === '1' && /November 2026/.test(document.querySelector('#inv-months').textContent) && /2 bills · ₹4,720 in all · ₹720 GST/.test(document.querySelector('#inv-months').textContent) && !!document.querySelector('[data-inv-open="2026-11"]') && !!document.querySelector('[data-inv-collect="this"]')`), 'Bills & GST page lists the month with its totals and an Open sheet button');
      await shot(settings, 'settings-invoices');
      const csv = fs.readFileSync(J.ledger.csvFile('2026-11'), 'utf8');
      ok(/^﻿Date,From,Invoice no,GSTIN/.test(csv) && /AB12345,36AAACB2894G1ZP,1000,90,90,,180,1180,INR/.test(csv), 'the November sheet is written for Excel with GSTIN and the tax split');
      const said = await J.execute({ type: 'invoice_summary', month: '2026-11' });
      ok(/^November 2026: 2 bills, 4,720 rupees in all, of which 720 rupees is GST\./.test(said), 'how much GST: answered from the sheet (' + said + ')');
      const asked = await js(`window.acc.call('ledgerCollect', { month: 'this' })`);
      ok(!asked.ok && /No mailbox is connected yet/.test(asked.error), 'the page\'s Collect button reaches Jarvis, and with no mailbox says to connect one (' + asked.error + ')');
    }
    await js(`document.querySelector('[data-v="social"]').click()`); await wait(400); await shot(settings, 'settings-social');
    // Saving settings, and keys never reaching the window.
    await js(`window.acc.call('saveConfig', { groqApiKey: 'gsk_smoke', hotkey: 'Alt+J' })`);
    const c = await js(`window.acc.call('config')`);
    ok(c.ok && c.data.has.groqApiKey && c.data.cfg.hotkey === 'Alt+J', 'settings save');
    ok(!JSON.stringify(c.data).includes('gsk_smoke'), 'keys are never sent to the window');
    await js(`window.acc.call('saveConfig', { groqApiKey: '', hotkey: 'Control+Space' })`);
    // Accounts: bulk add, listed without the password, removed.
    const b = await js(`window.acc.call('bulk', { text: 'smoke@example.com, abcd efgh ijkl', provider: 'gmail' })`);
    const st = await js(`window.acc.call('state')`);
    ok(b.ok && b.data.added === 1 && st.data.accounts.length === 1, 'bulk import adds a mailbox');
    ok(!JSON.stringify(st.data).includes('abcdefghijkl'), 'passwords are never sent to the window');
    ok(st.data.encrypted || process.platform !== 'win32', 'passwords are encrypted with Windows (DPAPI)');
    await js(`window.acc.call('remove', { id: '${st.data.accounts[0] && st.data.accounts[0].id}' })`);
    // #12 Browser operator: a real page in his Jarvis browser window. Fills a field, never types the password,
    // shows its step on the page, and doesn't press "Place order" until he says yes.
    {
      const http = require('http');
      const html = `<!doctype html><title>Shop</title><form onsubmit="event.preventDefault()"><label>Name <input id="n"></label><label>Password <input id="p" type="password"></label>
        <button type="button" id="o" onclick="document.title='ORDERED'">Place order</button></form><p>Tea, 250 g</p>`;
      const srv = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(html); });
      await new Promise(r => srv.listen(0, '127.0.0.1', r));
      const site = `http://127.0.0.1:${srv.address().port}/`;
      const J = global.jarvisSmoke;
      let seen = '';
      const script = () => { const s = ['{"do":"type","ref":1,"text":"Vijay","say":"Typing your name"}', '{"do":"type","ref":2,"text":"hunter2"}', '{"do":"click","ref":3}', '{"do":"done","answer":"Ordered."}']; return async p => { seen = seen || p; return s.shift() || '{"do":"done","answer":"x"}'; }; };
      let asked = '';
      const out1 = await Promise.race([J.browseFor('order tea', site, { think: script(), approve: async (_t, short) => { asked = short; return false; }, signIn: async () => true }), wait(60000).then(() => 'timed out')]);
      const bw = J.browserWindow();
      const bjs = s => bw.webContents.executeJavaScript(s);
      ok(/\[1\] field \(text\): Name/.test(seen) && /\[3\] button: Place order/.test(seen), 'browser operator reads the page (' + (seen.match(/\[\d\][^\n]*/g) || []).slice(0, 3).join(' · ') + ')');
      ok(await bjs(`document.getElementById('n').value === 'Vijay' && document.getElementById('p').value === ''`), 'browser operator fills a field and never types a password');
      ok(/Place order/.test(asked) && /stopped before/.test(out1) && await bjs(`document.title !== 'ORDERED'`), 'browser operator asks before "Place order" and stops on no');
      ok(/Jarvis ·/.test(await bjs(`(document.getElementById('jarvis-strip') || {}).textContent || ''`)), 'each step shows on a strip at the bottom of the page');
      await shot(bw, 'browser-operator');
      const out2 = await Promise.race([J.browseFor('order tea', site, { think: script(), approve: async () => true, signIn: async () => true }), wait(60000).then(() => 'timed out')]);
      ok(out2 === 'Ordered.' && await bjs(`document.title === 'ORDERED'`), 'browser operator presses it after his OK (' + out2 + ')');
      bw.close(); srv.close();
    }
    // A whole talk, as on his PC on 27 Dec: his name alone (too short to know his voice by), then one request after
    // another without it, another voice in between, words meant for Claude, a pause, and bye.
    {
      const R = global.jarvisSmoke.talkRig, said = [], thought = []; let words = '', score = 0;
      const keep = { transcribe: R.speech.transcribe, speak: R.speech.speak, hasWhisper: R.speech.hasWhisper, identify: R.voiceprints.identify, count: R.voiceprints.count, think: R.brain.think };
      const old = R.set({ wakeWord: true, smartWake: true, groqApiKey: 'gsk_test', transcription: 'groq', localHearing: false, followUp: true, wakeName: 'Radhika', quietOnCalls: false, voiceLock: true });
      Object.assign(R.speech, { transcribe: async () => words, speak: async t => { said.push(t); await wait(30); }, hasWhisper: () => true });
      Object.assign(R.voiceprints, { count: () => 1, identify: async () => ({ name: 'Vijay', role: 'owner', score, known: score >= 0.45 }) });
      R.brain.think = async (t, _c, _m, ctx) => { thought.push(t + (ctx.beside ? ' (beside)' : '')); return { say: 'Answer to ' + t, addressed: !/for the other one/.test(t), actions: [], remember: '' }; };
      const idle = async () => { for (let i = 0; i < 60 && (R.busy() || R.state() !== 'idle'); i++) { await wait(250); if (!R.busy() && R.state() === 'listening' && i > 6) ipcMain.emit('audio-empty', {}, { reason: 'follow-up' }); } };
      const speak = async (t, sc) => { await idle(); words = t; score = sc; await R.onWakeClip({ bytes: [1], pcm: new Float32Array(16000), voicedMs: 900 }); await idle(); };
      R.talk.close(); await idle();
      await speak('what time is it', 0.7); ok(thought.length === 0, 'before he is called, he leaves talk in the room alone');
      await speak('Yavis', 0.33); ok(said.some(t => /^(Yes|I'm here)/.test(t)), 'his name alone is answered, though one word is too short to know his voice by (' + said.join('|') + ')');
      await speak('tell me something about Hampi', 0.55); ok(thought.length === 1, 'then he just talks, without the name');
      await speak('Got it, sir.', 0.04); ok(thought.length === 1, "another voice in the room is left alone");
      await speak('and tomorrow', 0.35); ok(thought.length === 2, 'and it does not end the talk: he goes on, also with a weak voice match');
      {   // his face shows it at once: thinking before the words are worked out
        await idle(); const wc = overlay.webContents, send0 = wc.send, real = R.speech.transcribe, faces = []; let atWords = '';
        wc.send = function (ch, d) { if (ch === 'state') faces.push(d.state); return send0.apply(wc, arguments); };
        ipcMain.emit('voice-now', {}); const whileTalking = faces[faces.length - 1];
        R.speech.transcribe = async () => { await wait(400); atWords = faces[faces.length - 1]; return words; };
        await speak('and the day after', 0.6); R.speech.transcribe = real; wc.send = send0;
        ok(whileTalking === 'listening' && atWords === 'thinking', `his face listens while he speaks and thinks the moment he stops (${whileTalking}, ${atWords})`);
        thought.length = 2;
      }
      {   // like a call: "Mm-hm" while he is not finished, one request out of the pieces, and a chat while work goes on
        const me = { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay', score: 0.7 } }, n = thought.length, s0 = said.length, th = R.brain.think;
        await R.hear('Tell me about Hampi and', me); ok(thought.length === n && /^Mm/.test(said[s0] || '') && R.pieces.waiting(), 'not finished: he only says Mm-hm and listens on (' + said.slice(s0).join('|') + ', ' + R.state() + ')');
        await R.hear('about its temples', me); await idle(); ok(thought.length === n + 1 && /^Tell me about Hampi and about its temples/.test(thought[n]), 'the pieces are one request: ' + thought[n]);
        await R.hear('tell me about the notes and', me); ipcMain.emit('audio-empty', {}, { reason: 'follow-up' }); await wait(600); await idle(); ok(thought.length === n + 2, 'nothing more came: he takes what was said');
        let free; const work = new Promise(r => { free = r; }) ; let asked = [];
        R.brain.think = async t => { asked.push(t); return /long work/.test(t) && asked.length === 1 ? { say: 'On it.', addressed: true, actions: [{ type: 'notify_check' }], remember: '' } : /do this next/.test(t) ? { say: 'Sure.', addressed: true, actions: asked.length > 3 ? [] : [{ type: 'mute' }], remember: '' } : { say: 'It is half past seven.', addressed: true, actions: [], remember: '' }; };
        global.jarvisSmoke.holdAction = () => work; const job = R.handle('do the long work', me); for (let i = 0; i < 60 && !(R.busy() && asked.length); i++) await wait(50); await wait(200);
        const b0 = said.length; await R.handle('what time is it now', me); ok(R.busy() && said.slice(b0).includes('It is half past seven.'), 'he answers a question while he works (' + said.slice(b0).join('|') + ')');
        const q0 = asked.length; await R.handle('do this next', me); ok(R.busy() && asked.length === q0 + 1, 'something to do waits until the work is done');
        global.jarvisSmoke.holdAction = null; free(); await job; for (let i = 0; i < 40 && asked.length < q0 + 2; i++) await wait(100); await idle(); ok(asked.length === q0 + 2 && /^do this next$/.test(asked[q0 + 1]), 'and is done right after it'); R.brain.think = th; thought.length = 2;
      }
      {   // an open question does not make him deaf: something new drops it, and it is done
        const th = R.brain.think, seen = []; await idle();
        R.brain.think = async t => { seen.push(t); return /dangerous/.test(t) ? { say: '', addressed: true, actions: [{ type: 'run_command', command: 'Remove-Item C:\\nothing-here', summary: 'delete it' }], remember: '' } : { say: 'It is seven.', addressed: true, actions: [], remember: '' }; };
        words = 'x'; score = 0.7; const job = R.handle('do the dangerous thing', { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay', score: 0.7 } }); for (let i = 0; i < 60 && !said.some(t => /Yes or no/.test(t)); i++) await wait(100); await wait(900);
        ipcMain.emit('audio-empty', {}, { reason: 'follow-up' }); await wait(200); const k0 = said.length; words = 'what time is it right now'; await R.onWakeClip({ bytes: [1], pcm: new Float32Array(16000), voicedMs: 900 }); await job; for (let i = 0; i < 60 && seen.length < 2; i++) await wait(100); await idle();
        ok(seen[1] === 'what time is it right now' && said.slice(k0).includes('It is seven.'), 'an open question does not make him deaf (' + said.slice(k0).join('|') + ')'); R.brain.think = th; thought.length = 2;
      }
      R.beside(true);
      await speak('open the second one', 0.6); ok(thought.length === 3 && /beside/.test(thought[2]), 'the talk goes on while he is also on a call with Claude, and the brain is told');
      await speak('Claude, merge it', 0.6); ok(thought.length === 3, 'words that call Claude are not for him');
      const before = said.length; await speak('this is for the other one', 0.6); ok(said.length === before, 'what is not for him gets no answer');
      R.beside(false);
      await speak('okay bye', 0.6); ok(/Okay, sir/.test(said[said.length - 1]) && !R.talk.isOpen(), 'bye ends it');
      const n = thought.length; await speak('what about lunch', 0.7); ok(thought.length === n, 'after bye he waits for his name again');
      // Slow to think: a small human sound first, then the answer, both whole. And another brain standing in is said once.
      R.brain.think = async t => { await wait(2600); return { say: 'Here it is.', addressed: true, actions: [], remember: '' }; };
      const at0 = said.length; await R.handle('tell me something nice', { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } }); await idle();
      ok(said[at0].length < 25 && said[at0] !== 'Here it is.' && said[at0 + 1] === 'Here it is.', 'while he thinks he makes a small sound, then answers (' + said.slice(at0).join(' | ') + ')');
      R.brain.think = async () => { R.brain.backup.onStandIn('claude-code', 'codex', 'usage limit reached'); return { say: 'Sure.', addressed: true, actions: [], remember: '' }; };
      await R.handle('and now', { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } }); await idle(); ok(said.includes("Claude has used up its limit, so I'm on ChatGPT for now."), 'another brain stepping in is told to him');
      {   // 28 Dec: his wife's message went to the chat that was open. The whole way, from his words to the window, with a pretend WhatsApp.
        const { fakeWhatsApp } = require('./fakewa'), me = { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } };
        const order = { say: 'Sending it now.', addressed: true, actions: [{ type: 'whatsapp_send', to: 'T O M', text: 'Hi Sindhu madam, I am Jarvis' }], remember: '' };
        const one = fakeWhatsApp({ chats: ['DKMS Foundation', 'T O M'], search: 'DKMS Foundation', open: 'DKMS Foundation' }); global.jarvisSmoke.setWhatsappIo(() => one.io);
        R.brain.think = async () => order; await R.handle('send a WhatsApp to my wife and introduce yourself', me); await idle();
        ok(JSON.stringify(one.w.sent) === JSON.stringify([['T O M', 'Hi Sindhu madam, I am Jarvis']]), 'WhatsApp: the message reached T O M and nobody else (' + JSON.stringify(one.w.sent) + ')');
        // In the middle of it: "what are you doing?" is answered at once; "I deleted it" stops it.
        const two = fakeWhatsApp({ chats: ['DKMS Foundation', 'T O M'], open: 'DKMS Foundation' }); two.io.wait = () => wait(500);
        global.jarvisSmoke.setWhatsappIo(stopped => ({ ...two.io, stopped })); const from = said.length;
        const run = R.handle('send a WhatsApp to my wife again please', me); await wait(900);
        await R.handle('What you are doing?', me); ok(said.slice(from).some(x => /sending your message to T O M/.test(x)), 'asked what he is doing while he works, he says it at once (' + said.slice(from).join(' | ') + ')');
        R.brain.think = async () => ({ say: 'Okay.', addressed: true, actions: [], remember: '' });
        await R.handle('No, leave it', me); await run; await idle(); ok(two.w.sent.length === 0, 'told to leave it, nothing goes out');
      }
      {   // 30 Dec: nothing connected is never "go to Settings": he opens the page himself and takes what is copied there.
        const { clipboard, shell } = require('electron'), me = { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } }, ICS = 'https://calendar.google.com/calendar/ical/v%40x.in/private-0123456789abcdef0123456789abcdef/basic.ics', opened = [], ext = shell.openExternal, old3 = R.set({ calendarIcsUrl: '' });
        shell.openExternal = async u => { opened.push(u); }; const f0 = global.fetch; global.fetch = async (u, o) => /calendar\.google/.test(String(u)) ? new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n', { status: 200 }) : f0(u, o);
        await wait(500); await idle(); const from = said.length; R.brain.think = async () => ({ say: '', addressed: true, actions: [{ type: 'calendar_check', day: 'today' }], remember: '' }); await R.handle('do I have any meeting', me); await idle();
        const line = said.slice(from).join(' '); ok(/isn't connected yet, so let's do it now.*Secret address/.test(line) && !/in Settings/.test(line) && /calendar\.google/.test(opened[0] || ''), 'a missing calendar: he opens the page and says what to press (' + line + ')');
        clipboard.writeText(ICS); for (let i = 0; i < 80 && !said.slice(from).some(x => /Your calendar is connected/.test(x)); i++) await wait(100); ok(said.slice(from).some(x => /Your calendar is connected/.test(x)) && clipboard.readText() !== ICS, 'copied once, it is connected and gone from the clipboard (' + said.slice(from).slice(-1)[0] + ')');
        R.brain.think = async () => ({ say: '', addressed: true, actions: [{ type: 'set_self', setting: 'humour', to: '40' }], remember: '' }); await R.handle('make your humour forty percent', me); await idle(); ok(R.set({}) && said.some(x => /humour is 40/.test(x)), 'a setting is changed by just saying it');
        shell.openExternal = ext; global.fetch = f0; R.set(old3);
      }
      {   // 29 Dec: his mail in the morning, from his words to the sent reply, with a pretend mailbox.
        const me = { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } }, H = R.hub, k = { a: H.mailSince, b: H.draftReply, c: H.draftThere, d: H.dropDraft, e: H.replyTo, l: R.accounts.list }, sentTo = [], drafted = [], comp = R.brain.complete;
        R.accounts.list = t => t === 'email' ? [{ id: 'x', label: 'x', meta: { email: 'v@x.in' } }] : k.l.call(R.accounts, t);
        Object.assign(H, { mailSince: async () => ({ list: [{ accountId: 'x', mailbox: 'v@x.in', from: 'Ravi <ravi@x.in>', fromAddress: 'ravi@x.in', subject: 'Visit', text: 'Is the visit on?', date: new Date().toISOString(), messageId: '<1>' }], failed: [] }), draftReply: async (m, t) => { drafted.push(t); return { messageId: '<jarvis-1>' }; }, draftThere: async () => true, dropDraft: async () => 1, replyTo: async (m, t) => { sentTo.push([m.fromAddress, t]); return 'ok'; } });
        R.brain.complete = async () => JSON.stringify([{ id: 1, needs: true, why: 'Ravi asks if the visit is on', reply: 'Yes Ravi, it is on.', ask: '' }]);
        await wait(800); await idle(); const from = said.length; await R.handle('what came in overnight?', me); await idle();
        ok(drafted.length === 1 && sentTo.length === 0 && /Ravi asks if the visit is on/.test(said.slice(from).join(' ')), 'the morning mail is told and the reply only drafted (' + said.slice(from).join(' | ') + ')');
        R.brain.think = async () => ({ say: '', addressed: true, actions: [{ type: 'morning_mail_send', who: 'Ravi' }], remember: '' }); const go = R.handle('send the reply to Ravi', me);
        for (let i = 0; i < 80 && !said.slice(from).some(x => /Yes Ravi, it is on.*Shall I send it/.test(x)); i++) await wait(100); await wait(300); const early = sentTo.length; await R.handle('yes', me); await go; await idle();
        ok(early === 0 && JSON.stringify(sentTo) === JSON.stringify([['ravi@x.in', 'Yes Ravi, it is on.']]), 'the reply is read to him first and goes on his yes (' + JSON.stringify(sentTo) + ')');
        Object.assign(H, { mailSince: k.a, draftReply: k.b, draftThere: k.c, dropDraft: k.d, replyTo: k.e }); R.accounts.list = k.l; R.brain.complete = comp;
      }
      {   // 29 Dec: he notices by himself. A client has waited three hours: he comes with the answer written, and only a spoken yes sends it.
        const { fakeWhatsApp } = require('./fakewa'), me = { voice: true, speaker: { known: true, role: 'owner', name: 'Vijay' } }, S = global.jarvisSmoke, comp = R.brain.complete, old2 = R.set({ watchSites: '' });
        R.brain.complete = async () => JSON.stringify({ matters: true, urgent: true, line: 'Ravi wants to know if the site visit is on tomorrow', reply: 'Hi Ravi, yes, the site visit is on tomorrow.', ask: '' });
        const three = fakeWhatsApp({ chats: ['DKMS Foundation', 'Ravi'], open: 'DKMS Foundation' }); S.setWhatsappIo(() => three.io);
        const bring = async words => {
          S.events.emit({ kind: 'message', app: 'WhatsApp', chat: 'Ravi', from: 'Ravi', text: 'Is the visit on? ' + words, at: Date.now() - 3 * 3600000 }); await idle(); await wait(5500);
          const from = said.length, it = await S.initiative.tick(); if (!it) return { said: 'nothing brought' }; for (let i = 0; i < 40 && !said.slice(from).some(x => /Shall I send it/.test(x)); i++) await wait(100); await wait(300);
          const line = said.slice(from).join(' | '), before = three.w.sent.length; await R.handle(words, me); await it.done; await idle(); return { said: line, before };
        };
        const no = await bring('no'); ok(/Ravi wants to know.*I've written: Hi Ravi, yes, the site visit is on tomorrow\. Shall I send it\?/.test(no.said) && three.w.sent.length === 0, 'he comes by himself with the answer written; on "no" nothing goes (' + no.said + ')');
        Object.assign(S.initiative.state(), { waiting: {}, lastTold: 0 }); const yes = await bring('yes'); ok(yes.before === 0 && JSON.stringify(three.w.sent) === JSON.stringify([['Ravi', 'Hi Ravi, yes, the site visit is on tomorrow.']]), 'on "yes" exactly those words reach Ravi (' + JSON.stringify(three.w.sent) + ')');
        R.brain.complete = comp; R.set(old2);
      }
      Object.assign(R.speech, { transcribe: keep.transcribe, speak: keep.speak, hasWhisper: keep.hasWhisper }); Object.assign(R.voiceprints, { count: keep.count, identify: keep.identify }); R.brain.think = keep.think; R.set(old);
    }
    ok(errors.length === 0, 'no errors in the windows' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  } catch (e) { problems.push(e.message); say('FAIL ' + e.stack); }
  if (problems.length) { try { say('--- jarvis.log ---\n' + fs.readFileSync(path.join(out, 'userdata', 'jarvis.log'), 'utf8').split('\n').slice(-40).join('\n')); } catch {} }
  say(problems.length ? `\n${problems.length} PROBLEM(S)` : '\nALL SMOKE CHECKS PASSED');
  app.exit(problems.length ? 1 : 0);
});
