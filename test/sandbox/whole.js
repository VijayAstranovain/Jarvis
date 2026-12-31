// The whole Jarvis, the way he is used: spoken orders (a real voice file, heard by the real hearing service), the real
// brain, his real screen with his own face on it, real windows. Only the loudspeaker is replaced: what he says is written down.
process.env.JARVIS_SMOKE = '1';
const { app, ipcMain } = require('electron'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { openWhatsApp, photo, wait, out } = require('./window'); fs.mkdirSync(out, { recursive: true });
const file = path.join(out, 'whole.txt'); fs.writeFileSync(file, ''); const say = l => { console.log(l); fs.appendFileSync(file, l + '\n'); };
app.disableHardwareAcceleration(); for (const [a, b] of [['enable-unsafe-swiftshader'], ['no-sandbox'], ['enable-features', 'NetworkServiceInProcess,NetworkServiceInProcess2'], ['disable-features', 'NetworkServiceSandbox,RendererCodeIntegrity']]) app.commandLine.appendSwitch(a, b);
const data = path.join(out, '..', 'whole-data'); fs.rmSync(data, { recursive: true, force: true }); app.setPath('userData', data);
process.on('unhandledRejection', e => say('NOTE ' + (e && e.stack || e))); process.on('uncaughtException', e => say('NOTE crash ' + e.stack));
require('../../main.js');
const actions = require('../../src/actions'), { SCREEN_PS } = require('../../src/screen'), WA = require('../../src/whatsapp'), { clipboard, BrowserWindow } = require('electron');
let bad = 0; const ok = (c, what) => { say((c ? 'PASS ' : 'FAIL ') + what); if (!c) bad++; };
// A spoken sentence as a sound file, 16 kHz, from a Windows voice.
function spoken(text, i) {
  const f = path.join(data, `say-${i}.wav`);
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate=-1; $s.SetOutputToWaveFile('${f}',(New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 16000,([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen),([System.Speech.AudioFormat.AudioChannel]::Mono))); $s.Speak('${text.replace(/'/g, "''")}'); $s.Dispose()`], { timeout: 60000 });
  const b = fs.readFileSync(f), d = b.indexOf('data') + 8, pcm = new Float32Array((b.length - d) >> 1); for (let k = 0; k < pcm.length; k++) pcm[k] = b.readInt16LE(d + k * 2) / 32768; return { bytes: b, pcm };
}
setTimeout(() => { say('FAIL took over 25 minutes'); app.exit(1); }, 1500000);
app.whenReady().then(async () => {
  let win = null;
  try {
    for (let i = 0; i < 60 && !(global.jarvisSmoke && global.jarvisSmoke.talkRig && BrowserWindow.getAllWindows().some(w => w.webContents.getURL().endsWith('index.html'))); i++) await wait(1000); await wait(8000);
    const R = global.jarvisSmoke.talkRig, overlay = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('index.html')), said = [], cards = [], did = [], T0 = Date.now();
    const at = () => Math.round((Date.now() - T0) / 100) / 10;
    R.set({ brain: 'groq', groqApiKey: process.env.GROK_KEY, openrouterApiKey: process.env.OPEN_ROUTER_KEY || '', transcription: 'groq', localHearing: false, wakeWord: true, smartWake: true, followUp: true, quietOnCalls: false, voiceLock: true, speakReplies: true, name: 'sir' });
    R.speech.speak = async (t, o = {}) => { say(`   ${at()} s  JARVIS: ${t}`); said.push({ t, at: Date.now() }); if (o.onStart) o.onStart({}); await wait(Math.min(6000, 300 + t.length * 45)); return {}; };
    const send0 = overlay.webContents.send; overlay.webContents.send = function (ch, d) { if (ch === 'ask') { cards.push(d); say(`   ${at()} s  A CARD ASKS: ${String(d.text).split('\n')[0]}`); } if (ch === 'step' && d.status !== 'running') { did.push(d); say(`   ${at()} s  (${d.status}: ${String(d.label).split('\n')[0].slice(0, 90)}${d.detail ? ' -> ' + String(d.detail).slice(0, 140) : ''})`); } return send0.apply(this, arguments); };
    const hands = require('../../src/handhost').createHandHost({ fallback: actions.ps });
    // How quick is this machine with the whole app on it? And every step in the window, timed.
    const cpu = async tag => { const t = Date.now(); let x = ''; try { x = await actions.ps("$a=@{}; Get-Process | % { $a[$_.Id]=$_.CPU }; Start-Sleep 3; (Get-Process | % { [pscustomobject]@{n=$_.ProcessName;id=$_.Id;c=[math]::Round(($_.CPU-$a[$_.Id])/3,2)} } | Sort-Object c -Descending | Select-Object -First 6 | % { $_.n+' '+$_.c }) -join ', '", 120000); } catch (e) { x = e.message; } say(`NOTE ${tag}: a look at the PC took ${Date.now() - t} ms (3000 of it waiting); cores in use: ${x}`); }; await cpu('with the app');
    const timed = io => Object.fromEntries(Object.entries(io).map(([k, f]) => [k, k === 'wait' || k === 'stopped' ? f : async (...a) => { const t = Date.now(); try { return await f(...a); } finally { const ms = Date.now() - t; if (ms > 1500) say(`   (${k} ${k === 'keys' ? a[0] : ''} took ${ms} ms)`); } }]));
    global.jarvisSmoke.setWhatsappIo(stopped => timed(WA.windowsIo({ hands, ps: actions.ps, S: SCREEN_PS, combo: actions.comboToSendKeys, copy: t => clipboard.writeText(t), open: async () => {}, stopped })));
    let score = 0.7; Object.assign(R.voiceprints, { count: () => 1, learn: async () => {}, identify: async () => ({ name: 'Boss', role: 'owner', score, known: score >= 0.45 }) });   // his voice, near (0.7) or further away (0.36)
    let n = 0; const lines = {};
    const tell = async (text, { settle = true, ms = 90000 } = {}) => {   // he says it; returns when Jarvis is done with it
      if (settle) for (let i = 0; i < 60 && R.state() === 'speaking'; i++) await wait(200);   // over a loudspeaker he would interrupt; there is none here
      const s = lines[text] || spoken(text, ++n); R.talk.touch(); const from = { s: said.length, c: cards.length, d: did.length, t: Date.now() }; say(`${at()} s  HE SAYS: ${text}`);
      if (R.state() === 'listening') { const w = new Float32Array(s.pcm); ipcMain.emit('audio-pcm', {}, w); ipcMain.emit('audio-meta', {}, { peak: 0.3, followUp: true }); ipcMain.emit('audio', {}, s.bytes); } else R.onWakeClip({ bytes: s.bytes, type: 'audio/wav', pcm: s.pcm, voicedMs: s.pcm.length / 16 }).catch(e => say('NOTE ' + e.message));
      if (!settle) return from; await wait(1500); for (let i = 0, still = 0; i < ms / 250 && still < 8; i++) { await wait(250); still = !R.busy() && /idle|listening/.test(R.state()) && said.length > from.s ? still + 1 : 0; if (still === 7 && R.state() === 'listening' && !R.pieces.waiting()) ipcMain.emit('audio-empty', {}, { reason: 'follow-up' }); }
      return { ...from, words: said.slice(from.s).map(x => x.t).join(' '), first: said[from.s] ? said[from.s].at - from.t : null, cards: cards.slice(from.c), did: did.slice(from.d) };
    };
    for (const x of ['Send a WhatsApp message to Mohan saying thank you.', 'What are you doing?', 'I will be ten minutes late.', 'What is two plus two?']) lines[x] = spoken(x, ++n);   // ready to say without a pause
    win = await openWhatsApp(); say('window ' + win.ready());

    let r = await tell('Hey Jarvis, are you there?'); ok(r.words, `he answers (${r.first} ms after you stop, hearing and thinking included)`);
    r = await tell('Can you send a WhatsApp message to S O M? The name is S O M in WhatsApp. Introduce yourself.'); photo('whole-1');
    ok(win.sent.length === 1 && win.sent[0][0] === 'S O M', `the WhatsApp reached the right chat: ${JSON.stringify(win.sent)} (${Math.round((Date.now() - r.t) / 1000)} s in all)`); ok(!r.cards.length, 'and he asked no permission'); ok(/jarvis|assistant/i.test((win.sent[0] || [])[1] || ''), 'and it is an introduction');
    await wait(12000);
    // A sentence in two pieces.
    const had = win.sent.length; await tell('Send a WhatsApp message to Prakash saying', { settle: false }); for (let i = 0; i < 60 && !R.pieces.waiting(); i++) await wait(250);
    ok(R.pieces.waiting(), 'not finished: he waits for the rest'); await wait(1500); r = await tell('I will be ten minutes late.'); photo('whole-2');
    ok(win.sent.length === had + 1 && win.sent[had][0] === 'Prakash' && /^(hi |hey |hello )?(prakash[,!. ]+)?i(['’]ll| will) be (about )?(ten|10) minutes late[.!]?$/i.test(win.sent[had][1]), `both pieces became one message: ${JSON.stringify(win.sent.slice(had))}`); ok(!r.cards.length, 'and he asked no permission');
    await wait(12000);
    // Talking while he works.
    const h2 = win.sent.length; await tell('Send a WhatsApp message to Phani saying good evening.'.replace('Phani', 'Ravi'), { settle: false }); for (let i = 0; i < 80 && !(R.busy() && R.state() === 'acting'); i++) await wait(100); const s2 = said.length;
    r = await tell('What are you doing?'); ok(said.length > s2, 'asked while he works, he answers: ' + r.words); for (let i = 0; i < 160 && (R.busy() || win.sent.length === h2); i++) await wait(250);
    ok(win.sent.length === h2 + 1 && win.sent[h2][0] === 'Ravi', `and the work still finished: ${JSON.stringify(win.sent.slice(h2))}`);
    await wait(12000);
    r = await tell('Send a WhatsApp message to Ramesh Babu saying hello.'); ok(win.sent.length === h2 + 1 && /ramesh/i.test(r.words), 'someone who is not in WhatsApp: nothing is sent and he says so: ' + r.words);
    score = 0.36; const h4 = win.sent.length; await wait(12000); r = await tell('Send a WhatsApp message to Prakash saying good night.'); ok(win.sent.length === h4 + 1 && win.sent[h4][0] === 'Prakash' && !r.cards.length, `from further away, still no question: ${JSON.stringify(win.sent.slice(h4))}`); score = 0.7;
    await win.close(); win = null; await wait(12000);
    r = await tell('How much free space is left on my C drive?'); ok(/\d+(\.\d+)? ?(GB|gigabytes?|gigs?)/i.test(r.words) && !/\d{8,}|--/.test(r.words) && !r.cards.length, 'a look at the PC: answered with a number, no permission card: ' + r.words);
    await wait(12000);
    r = await tell('Remind me in one minute to drink water.'); const s3 = said.length; for (let i = 0; i < 400 && !said.slice(s3).some(x => /water/i.test(x.t)); i++) await wait(250); ok(said.slice(s3).some(x => /water/i.test(x.t)), 'the reminder is spoken');
    r = await tell('Open Notepad.'); await wait(3000); let np = ''; try { np = execFileSync('tasklist', ['/fi', 'imagename eq notepad.exe']).toString(); } catch {} ok(/notepad/i.test(np), 'Notepad opens'); photo('whole-3'); try { execFileSync('taskkill', ['/f', '/im', 'notepad.exe'], { stdio: 'ignore' }); } catch {}
    await wait(12000);
    r = await tell('My sister is called Meena.'); await wait(8000); r = await tell('What is my sister called?'); ok(/m(ee|i)na/i.test(r.words), 'he remembers what was said: ' + r.words);
    r = await tell('Okay, bye Jarvis.'); ok(!R.talk.isOpen(), 'bye ends the talk');
  } catch (e) { say('FAIL ' + e.stack); bad++; }
  if (win) await win.close().catch(() => {}); try { fs.copyFileSync(path.join(data, 'jarvis.log'), path.join(out, 'whole-jarvis.log')); say('--- his own log'); say(fs.readFileSync(path.join(data, 'jarvis.log'), 'utf8').split('\n').filter(l => /asks first|asked again|not for me|left out|question|whatsapp|failed|error|lag:|quick|not finished|while|NOT|transcribed|in the talk/i.test(l)).slice(-90).join('\n')); } catch {}
  say(bad ? `${bad} PROBLEM(S)` : 'ALL GOOD'); app.exit(bad ? 1 : 0);
});
