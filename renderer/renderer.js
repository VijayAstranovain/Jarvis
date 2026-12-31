// The overlay: a living face you can drag anywhere, cards beside it, claps, voice, meetings and the camera.
(() => {
  const $ = id => document.getElementById(id);
  const J = window.jarvis;
  const feed = $('feed'), buddy = $('buddy'), panel = $('panel');
  // The clip as 16 kHz mono samples, so the main process can tell whose voice it is.
  async function pcm16k(blob) {
    try { const ctx = new OfflineAudioContext(1, 16000, 16000); const buf = await ctx.decodeAudioData(await blob.arrayBuffer()); return buf.getChannelData(0); }
    catch { return null; }
  }
  let state = 'idle', level = 0, cfg = { clap: true, clapSensitivity: 0.55 }, mode = { meeting: false, quiet: false, call: '' };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

  // ---------- sleep: dims and closes its eyes when nothing is happening ----------
  const SLEEP_AFTER = 45000;
  // asleep = dozing (any movement wakes it); deep = told to sleep (only a call by name, the hotkey or a click).
  let lastActive = Date.now(), asleep = false, deep = false;
  function wakeUp(force) { if (deep && !force) return; lastActive = Date.now(); if (asleep) { deep = false; asleep = false; document.body.classList.remove('asleep'); showLabel(); } }
  function goSleep() { asleep = true; document.body.classList.add('asleep'); closePanel(); showLabel(); }
  setInterval(() => {
    if (!asleep && state === 'idle' && panel.hidden && !asks.size && !mode.meeting && !personHere() && Date.now() - lastActive > SLEEP_AFTER) goSleep();
  }, 1000);

  // ---------- where the face lives: drag it anywhere, it stays there ----------
  const SIZE = 132, MARGIN = 16;
  let pos = store.get('jarvis-pos', null); // fractions of the screen, so it survives resolution changes
  function clampXY(x, y) { return [Math.min(Math.max(x, MARGIN), innerWidth - SIZE - MARGIN), Math.min(Math.max(y, MARGIN), innerHeight - SIZE - 24)]; }
  function place(x, y) {
    [x, y] = clampXY(x, y);
    buddy.style.left = x + 'px'; buddy.style.top = y + 'px';
    const cx = x + SIZE / 2, cy = y + SIZE / 2, right = cx > innerWidth / 2, below = cy > innerHeight / 2;
    feed.classList.toggle('left', !right);
    const P = 24; // the feed's padding
    feed.style.left = right ? 'auto' : (x - P) + 'px';
    feed.style.right = right ? (innerWidth - x - SIZE - P) + 'px' : 'auto';
    feed.style.alignItems = right ? 'flex-end' : 'flex-start';
    if (below) { feed.style.flexDirection = 'column-reverse'; feed.style.top = 'auto'; feed.style.bottom = (innerHeight - y + 8 - P) + 'px'; feed.style.maxHeight = (y + P - 8) + 'px'; }
    else { feed.style.flexDirection = 'column'; feed.style.bottom = 'auto'; feed.style.top = (y + SIZE + 22 - P) + 'px'; feed.style.maxHeight = (innerHeight - y - SIZE - 22 + P) + 'px'; }
  }
  const home = () => pos ? [pos.fx * innerWidth, pos.fy * innerHeight] : [innerWidth - SIZE - 24, innerHeight - SIZE - 36];
  place(...home());
  addEventListener('resize', () => place(...home()));

  let drag = null;
  buddy.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    buddy.setPointerCapture(e.pointerId);
    drag = { sx: e.clientX, sy: e.clientY, ox: buddy.offsetLeft, oy: buddy.offsetTop, moved: false };
  });
  buddy.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true; buddy.classList.add('drag'); wakeUp(true);
    place(drag.ox + dx, drag.oy + dy);
  });
  buddy.addEventListener('pointerup', () => {
    if (!drag) return;
    const moved = drag.moved; drag = null; buddy.classList.remove('drag');
    if (moved) { pos = { fx: buddy.offsetLeft / innerWidth, fy: buddy.offsetTop / innerHeight }; store.set('jarvis-pos', pos); }
    else { togglePanel(); if (face3d) face3d.poke(); }
  });
  buddy.addEventListener('mouseenter', wakeUp);
  // Double-click the face: he listens straight away (#8).
  buddy.addEventListener('dblclick', () => { closePanel(); J.send('wake', 'orb'); });

  // ---------- click-through: only the face and cards catch the mouse ----------
  let over = false, mouse = { x: -1, y: -1, t: 0 };
  const setHit = v => { if (v !== over) { over = v; J.send('mouse', v); } };
  document.addEventListener('mousemove', e => { mouse = { x: e.clientX, y: e.clientY, t: performance.now() }; setHit(!!drag || !!e.target.closest('.hit, .card')); });
  document.addEventListener('mouseleave', () => { if (!drag) setHit(false); });

  // ---------- the panel ----------
  const history = [];
  // The conversation is kept only while "Show conversation" is on (#7); otherwise the panel shows just its buttons.
  const HINT = '<p class="empty">Say “Jarvis”, clap twice, or press Ctrl+Space.</p>';
  function drawHistory() {
    const on = shows('history');
    $('hist').classList.toggle('off', !on);
    $('hist').innerHTML = on && history.length ? history.map(h => `<div class="h ${h.who === 'Jarvis' ? 'j' : ''}"><b>${esc(h.who)}</b><span>${esc(h.text)}</span></div>`).join('') : HINT;
    $('hist').scrollTop = 1e6;
  }
  function addHistory(who, text) {
    if (!shows('history')) { history.length = 0; drawHistory(); return; }
    history.push({ who, text }); if (history.length > 8) history.shift();
    drawHistory();
  }
  function openPanel() { if (deep) { deep = false; J.send('wake', 'unsleep'); } wakeUp(true); panel.hidden = false; }
  function closePanel() { panel.hidden = true; $('typebox').hidden = true; }
  function togglePanel() { panel.hidden ? openPanel() : closePanel(); }
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    wakeUp();
    switch (b.dataset.do) {
      case 'talk': J.send('wake', 'panel'); break;
      case 'type': $('typebox').hidden = false; $('typed').focus(); break;
      case 'notes': J.send('meeting-toggle'); break;
      case 'look': J.send('text', 'Look through the camera and tell me what you see.'); break;
      case 'sleep': J.send('sleep'); break;
      case 'quit': J.send('quit'); break;
      case 'settings': J.send('open-settings'); break;
    }
  });
  // Paste (Ctrl+V) or drop a screenshot or photo, then ask about it — or just press Enter.
  let attached = null;
  const chip = $('attach');
  function setAttached(jpegB64, url) {
    attached = jpegB64;
    chip.hidden = !jpegB64;
    if (jpegB64) { chip.querySelector('img').src = url; $('typebox').hidden = false; $('typed').placeholder = 'Ask about this picture… (Enter sends)'; $('typed').focus(); }
    else $('typed').placeholder = 'Type to Jarvis… (paste a screenshot to show me)';
  }
  async function toJpeg(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.86);
    return { b64: url.split(',')[1], url };
  }
  async function takeImage(file) { if (!file || !/^image\//.test(file.type)) return false; const j = await toJpeg(file); setAttached(j.b64, j.url); openPanel && openPanel(); return true; }
  $('typed').addEventListener('paste', async e => { const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); await takeImage(f); } });
  addEventListener('paste', async e => { if (document.activeElement === $('typed')) return; const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f) await takeImage(f); });
  addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); J.send('mouse', true); } });
  addEventListener('drop', async e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (f) await takeImage(f); });
  chip.querySelector('button').onclick = () => setAttached(null);
  $('typebox').onsubmit = e => {
    e.preventDefault(); const v = $('typed').value.trim(); $('typed').value = '';
    if (attached) { J.send('text', { text: v, image: attached }); setAttached(null); }
    else if (v) J.send('text', v);
  };
  setAttached(null);
  $('typed').onkeydown = e => { if (e.key === 'Escape') { $('typebox').hidden = true; } };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) closePanel(); });

  // ---------- cards ----------
  function card(cls, html, ttl = 12000) {
    wakeUp();
    const el = document.createElement('div');
    el.className = 'card ' + cls;
    el.innerHTML = html;
    panel.after(el);
    const removable = [...feed.children].filter(c => !c.classList.contains('pin'));
    while (removable.length > 6) removable.pop().remove();
    if (ttl) setTimeout(() => dismiss(el), ttl);
    return el;
  }
  function dismiss(el) { if (!el || !el.isConnected) return; el.classList.add('out'); setTimeout(() => el.remove(), 360); }

  let stepsCard = null;
  // #7: only the face, plus a card when he needs your OK. Words appear only with "Show conversation" on
  // (Settings › Voice), on a call (he can't speak there), or when "Speak replies" is off.
  const shows = kind => window.JarvisOnScreen.shows(kind, { conversation: cfg.showCards === true, quiet: mode.quiet, speaks: cfg.speakReplies !== false });
  J.on('heard', t => { stepsCard = null; addHistory('You', t); if ((panel.hidden || !shows('history')) && shows('heard')) card('heard', esc(t), 10000); });
  J.on('reply', t => { addHistory('Jarvis', t); if ((panel.hidden || !shows('history')) && shows('reply')) card('reply', `<span class="who">JARVIS</span>${esc(t)}`, mode.quiet ? 25000 : 14000); });
  J.on('working', t => { if (shows('working')) card('reply', `<span class="who">WORKING</span>${esc(t)}`, 20000); });
  J.on('error', t => { addHistory('Jarvis', t); if (shows('error')) card('error', esc(t), 9000); });
  J.on('alert', a => card('alert ' + (a.level === 'amber' ? 'amber' : ''), `<b>${esc(a.title)}</b><span>${esc(a.detail || '')}</span>`, 30000));
  // "Where is the mute button?": a ring on it and an arrow, for a few seconds.
  J.on('point', p => {
    document.querySelectorAll('.spot').forEach(x => x.remove());
    const s = document.createElement('div'), b = document.createElement('b'); s.className = 'spot' + (p.x > innerWidth - 320 ? ' left' : '') + (p.y > innerHeight - 150 ? ' up' : ''); s.style.left = p.x + 'px'; s.style.top = p.y + 'px';
    s.innerHTML = '<i></i><svg viewBox="0 0 74 74" aria-hidden="true"><path d="M70 70 L14 14 M14 14 L40 16 M14 14 L16 40" fill="none" stroke="#ffb84a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>'; b.textContent = p.label || 'Here'; s.append(b); document.body.append(s);
    setTimeout(() => s.remove(), 8000);
  });
  J.on('nap', () => { deep = true; goSleep(); });
  J.on('wake-up', () => { deep = false; wakeUp(true); });
  J.on('step', s => {
    if (!shows('steps')) return;   // he just does it, and says what was done
    if (!stepsCard || !stepsCard.isConnected) stepsCard = card('steps', '', 16000);
    let row = [...stepsCard.children].find(r => r.dataset.label === s.label && !/done|failed|skipped/.test(r.className));
    if (!row) { row = document.createElement('div'); row.dataset.label = s.label; stepsCard.append(row); }
    row.className = 'step ' + s.status;
    row.innerHTML = `<i></i><span>${esc(s.label)}${s.detail ? `<small>${esc(s.detail)}</small>` : ''}</span>`;
  });

  // Questions from Jarvis: approvals, "were you talking to me?", "take notes?", updates.
  const asks = new Map();
  J.on('ask', a => {
    const el = card('ask', `<div class="t">${esc(a.title)}</div><div class="w">${esc(a.text)}</div><div class="row"><button class="yes">${esc(a.yes)}</button><button class="no">${esc(a.no)}</button>${a.voice ? '<span class="say">or say “yes” / “no”</span>' : ''}</div>`, 0);
    asks.set(a.id, el);
    const decide = ok => { J.send('decision', { id: a.id, ok }); asks.delete(a.id); dismiss(el); };
    el.querySelector('.yes').onclick = () => decide(true);
    el.querySelector('.no').onclick = () => decide(false);
  });
  J.on('ask-closed', id => { dismiss(asks.get(id)); asks.delete(id); });

  // ---------- state ----------
  const LABEL = { listening: 'LISTENING', thinking: 'THINKING', acting: 'WORKING', speaking: 'SPEAKING', looking: 'LOOKING' };
  const PSTATE = { idle: 'Ready', listening: 'Listening…', thinking: 'Thinking…', acting: 'Working…', speaking: 'Speaking', looking: 'Looking…' };
  function showLabel() {
    $('label').textContent = asleep ? '' : state !== 'idle' ? LABEL[state] || '' : mode.meeting ? 'TAKING NOTES' : mode.quiet ? 'QUIET · ON CALL' : '';
    $('pstate').textContent = mode.meeting ? 'Taking notes' : mode.quiet && state === 'idle' ? `Quiet · on a ${mode.call} call` : PSTATE[state] || '';
    $('notesLbl').textContent = mode.meeting ? 'Stop notes' : 'Notes';
    panel.querySelector('[data-do=notes]').classList.toggle('on', mode.meeting);
  }
  J.on('state', s => { state = s.state; if (state !== 'idle') wakeUp(); else lastActive = Date.now(); showLabel(); });
  J.on('config', c => { const was = cfg.showCards; cfg = { ...cfg, ...c }; if (was !== cfg.showCards) { if (!shows('history')) history.length = 0; drawHistory(); } if (clap) clap.sensitivity = cfg.clapSensitivity; cfg.presence ? watcher.start() : watcher.stop(); });

  // ---------- Jarvis's natural voice: play it, and move the 3D mouth with its loudness ----------
  let audioCtx = null, voiceSrc = null, voiceId = null, voiceHeld = 0, voiceUntil = 0;
  function endVoice() { if (voiceId != null) { J.send('played', voiceId); voiceId = null; } voiceSrc = null; }
  J.on('play', async ({ id, bytes }) => {
    if (voiceSrc) { try { voiceSrc.stop(); } catch {} endVoice(); }
    voiceId = id; voiceHeld = 0;
    try {
      audioCtx = audioCtx || new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const buffer = await audioCtx.decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
      if (voiceId !== id) return;
      const src = audioCtx.createBufferSource(), an = audioCtx.createAnalyser();
      an.fftSize = 512; src.buffer = buffer; src.connect(an); an.connect(audioCtx.destination);
      const samples = new Float32Array(an.fftSize);
      const meter = setInterval(() => {
        an.getFloatTimeDomainData(samples);
        let sum = 0; for (const v of samples) sum += v * v;
        if (face3d) face3d.talk(Math.sqrt(sum / samples.length));
      }, 30);
      src.onended = () => { clearInterval(meter); if (voiceId === id) endVoice(); };
      voiceSrc = src; src.start();
      // If the speakers vanish mid-sentence (Bluetooth), "ended" never comes: don't stay stuck speaking.
      // Time spent paused doesn't count.
      const over = () => { if (voiceId !== id) return; if (voiceHeld || performance.now() < voiceUntil) { setTimeout(over, 1000); return; } clearInterval(meter); J.send('notice', 'the voice never finished; carrying on'); endVoice(); };
      voiceUntil = performance.now() + buffer.duration * 1000 + 2500; setTimeout(over, buffer.duration * 1000 + 2500);
    } catch (e) { J.send('notice', 'voice playback failed: ' + e.message); endVoice(); }
  });
  J.on('pause-audio', () => { if (!audioCtx || voiceHeld) return; voiceHeld = performance.now(); audioCtx.suspend().catch(() => {}); });
  J.on('resume-audio', () => { if (!audioCtx || !voiceHeld) return; voiceUntil += performance.now() - voiceHeld; voiceHeld = 0; audioCtx.resume().catch(() => {}); bargeStrict = performance.now() + 15000; bargeArm('natural'); });
  J.on('stop-audio', () => { voiceHeld = 0; if (voiceSrc) { try { voiceSrc.stop(); } catch {} } endVoice(); });

  // ---------- "Watch for me": look at you, wake when you sit down, doze when you leave (camera, on this PC only) ----------
  let seen = { t: 0, x: 0, y: 0 }, present = false, awaySince = Date.now();
  const watcher = window.JarvisPresence.create({
    onSeen: s => {
      if (!s.face && !s.motion) return;
      const now = Date.now();
      seen = { t: now, x: s.x, y: s.y };
      if (!present) { present = true; J.send('presence', { present: true, awayMs: now - awaySince }); wakeUp(); }
    },
    onState: st => {
      buddy.classList.toggle('watching', Boolean(st.on));
      buddy.title = st.on ? `Watching for you (${st.mode === 'face' ? 'face' : 'movement'}) · click to open · drag to move` : 'Click to open · drag to move';
      if (st.error) card('error', `${st.error}, so “Watch for me” is off.`, 9000);
    }
  });
  // Who is there (#7): main asks for one frame from the camera that's already on; it's checked on this PC only.
  // One frame for checks on this PC (who is there; in a video chat, what's in view). The video chat's camera first,
  // else the "Watch for me" camera. maxW: scaled down to that width (a 640-wide frame is all the checks need).
  J.on('grab', ({ id, maxW }) => {
    let f = null;
    if (vc && vc.video.readyState >= 2) {
      const vw = vc.video.videoWidth || 640, vh = vc.video.videoHeight || 480, k = maxW && vw > maxW ? maxW / vw : 1;
      const w = Math.round(vw * k), h = Math.round(vh * k), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(vc.video, 0, 0, w, h);
      f = { rgba: x.getImageData(0, 0, w, h).data, w, h };
    } else if (cfg.presence) f = watcher.grab();
    J.send('frame', f ? { id, rgba: f.rgba, w: f.w, h: f.h } : { id, error: 'camera off' });
  });
  // His face (24 Dec): a few pictures to learn it, or one to say who is there. Uses the camera that's already on,
  // otherwise opens it for a moment. The pictures go only to the check on this PC, never online.
  J.on('face-look', async ({ id, n = 1 }) => {
    let own = null, video = null;
    try {
      if (vc && vc.video.readyState >= 2) video = vc.video;
      else if (!(cfg.presence && watcher.grab())) {
        own = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } } });
        video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = own; await video.play();
        await new Promise(r => setTimeout(r, 900));   // let the picture brighten
      }
      const frames = [];
      for (let i = 0; i < n; i++) {
        if (i) await new Promise(r => setTimeout(r, 700));
        if (!video) { const f = watcher.grab(); if (f) frames.push(f); continue; }
        const w = Math.min(960, video.videoWidth || 640), h = Math.round((video.videoHeight || 480) * w / (video.videoWidth || 640));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(video, 0, 0, w, h);
        frames.push({ rgba: x.getImageData(0, 0, w, h).data, w, h });
      }
      J.send('face-frames', { id, frames });
    } catch (e) { J.send('face-frames', { id, error: /NotFound|Overconstrained/.test(e.name) ? 'No camera found' : 'The camera is blocked or busy' }); }
    finally { if (own) own.getTracks().forEach(t => t.stop()); }
  });
  function personHere() { return cfg.presence && Date.now() - seen.t < 20000; }
  setInterval(() => {
    if (!present) return;
    const gone = watcher.mode === 'face' ? 60000 : 300000;   // movement is patchier than a face, so wait longer
    if (Date.now() - seen.t > gone) {
      present = false; awaySince = seen.t; J.send('presence', { present: false });
      if (panel.hidden && !asks.size && !mode.meeting && state === 'idle') goSleep();
    }
  }, 2000);
  J.on('mode', m => { mode = m; document.body.classList.toggle('quiet', m.quiet); if (m.meeting) wakeUp(); showLabel(); setSmartWake(Boolean(m.smartWake && !m.meeting && !m.quiet)); });
  // "Hey Jarvis" (#8): with a Groq key, what's said near the PC is cut at each pause and Jarvis checks it for his name.
  // Silence is never sent; nothing is kept.
  let wakeRoom = null, wakeRec = null, wakeWant = false, wakeMicKey = '';
  async function setSmartWake(on) {
    wakeWant = on;
    const key = JSON.stringify(micWant());
    if (on && wakeRec && key !== wakeMicKey) { wakeRec.stop(); wakeRec = null; }   // another microphone was picked
    if (on && !wakeRec) {
      try {
        const { stream, label } = await window.JarvisMic.open(micWant(), { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
        if (!wakeWant || wakeRec) { stream.getTracks().forEach(t => t.stop()); return; }
        wakeMicKey = key;
        wakeRoom = window.JarvisRoom.createRoom({ minBar: 0.012 });
        wakeRec = clipRecorder(stream, 'wake', { room: wakeRoom, minMs: 0, maxMs: 12000, minVoiced: 6, withPcm: true });
        wakeSick = 0; J.send('notice', `listening for his name (${label || 'microphone'})`);
        stream.getAudioTracks().forEach(t => t.onended = () => { if (wakeRec) { wakeRec.stop(); wakeRec = null; } setTimeout(() => setSmartWake(wakeWant), 1500); });
      } catch (e) { J.send('notice', 'wake mic: ' + e.message); }   // the check below tries again
    } else if (!on && wakeRec) { wakeRec.stop(); wakeRec = null; }
  }

  // Every 5 seconds: is he still listening for his name? A microphone that wouldn't open, a sound engine Windows
  // stopped, or a recorder that died used to leave him deaf until a restart. Now he starts listening again by himself.
  let wakeSick = 0;
  setInterval(() => {
    if (!wakeWant) { wakeSick = 0; return; }
    if (wakeRec && wakeRec.healthy()) { wakeSick = 0; return; }
    if (++wakeSick < 2) return;
    wakeSick = 0;
    J.send('notice', wakeRec ? 'stopped hearing; starting to listen again' : 'not listening for his name; trying the microphone again');
    if (wakeRec) { wakeRec.stop(); wakeRec = null; }
    setSmartWake(true);
  }, 5000);

  // ---------- the face ----------
  // A dark glass head with two glowing eyes. They blink, glance around, follow your cursor,
  // and change shape with what Jarvis is doing. Closed and dim when asleep.
  // The 3D clay face (default). If the PC can't do 3D graphics, the drawn face below takes over.
  const RING = { idle: '#59c8ff', listening: '#ff7864', thinking: '#aa8cff', acting: '#ffb84a', speaking: '#59c8ff', looking: '#43d996' };
  let face3d = null, happyUntil = 0, prevState = 'idle';
  function faceMood() {
    if (asleep) return 'sleeping';
    if (asks.size) return 'needs';
    if (state === 'idle') return Date.now() < happyUntil ? 'happy' : 'ready';
    return { listening: 'listening', thinking: 'thinking', acting: 'working', speaking: 'speaking', looking: 'listening' }[state] || 'ready';
  }
  function updateFace() {
    if (!face3d) return;
    face3d.setMood(faceMood());
    const ring = asleep ? '#5b6f8c' : state === 'idle' && mode.meeting ? '#ff6157' : RING[state] || RING.idle;
    buddy.style.setProperty('--ring', ring);
    face3d.setRim(state === 'looking' ? 0x43d996 : 0x59c8ff);
  }
  // No graphics card (or its driver is off): drawing a 3D face would take the whole processor, and every step on the
  // PC would wait for it (31 Dec sandbox: 12 seconds for one look at the screen). A light face, drawn less often.
  const noCard = (() => { try { const c = document.createElement('canvas').getContext('webgl'), i = c && c.getExtension('WEBGL_debug_renderer_info'), n = c ? String(c.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : c.RENDERER)) : 'none'; const x = c && c.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return /swiftshader|software|basic render|llvmpipe|^none$/i.test(n); } catch { return true; } })();
  if (noCard) { J.send('notice', 'no graphics card here: the light face'); document.body.classList.add('light-face'); use2D(); } else try {
    face3d = window.JarvisFace3D.create($('face3d'), { onError: e => { J.send('notice', '3D face unavailable: ' + (e && e.message)); use2D(); } });
    if (!face3d) use2D();
  } catch (e) { use2D(); }
  function use2D() { face3d = null; $('badge').hidden = true; $('face').hidden = false; requestAnimationFrame(draw); }
  setInterval(() => {
    if (!face3d) return;
    if (prevState === 'acting' && state === 'idle') happyUntil = Date.now() + 1800;
    prevState = state;
    const bx = buddy.offsetLeft + SIZE / 2, by = buddy.offsetTop + SIZE / 2;
    if (!asleep && mouse.t && performance.now() - mouse.t < 1500) face3d.lookAt((mouse.x - bx) / 500, (mouse.y - by) / 400);
    else if (!asleep && Date.now() - seen.t < 1500) face3d.lookAt(seen.x, seen.y * .8);   // look at you, through the camera
    else if (!asleep && mouse.t && performance.now() - mouse.t < 4000) face3d.lookAt((mouse.x - bx) / 500, (mouse.y - by) / 400);
    else face3d.lookAt(null);
    updateFace();
  }, 50);

  const cv = $('face'), g = cv.getContext('2d');
  const COL = { idle: [89, 200, 255], listening: [255, 120, 100], thinking: [170, 140, 255], acting: [255, 184, 74], speaking: [89, 200, 255], looking: [67, 217, 150], notes: [150, 175, 205], sleep: [110, 135, 165] };
  let col = COL.idle.slice(), energy = 0.2, open = 1, blinkAt = performance.now() + 3000, look = { x: 0, y: 0 }, lookTarget = { x: 0, y: 0 }, glanceAt = 0, mouthOpen = 0;
  const lerp = (a, b, k) => a + (b - a) * k;
  function eye(x, y, w, h, r, [cr, cg, cb]) {
    g.save();
    g.shadowColor = `rgba(${cr},${cg},${cb},.9)`; g.shadowBlur = 16;
    g.fillStyle = `rgb(${Math.min(255, cr + 70)},${Math.min(255, cg + 50)},${Math.min(255, cb + 30)})`;
    g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, Math.max(h, 2), Math.min(r, h / 2)); g.fill();
    g.restore();
  }
  function draw(now) {
    const T = still ? 0 : now / 1000;
    const key = asleep ? 'sleep' : state === 'idle' && mode.meeting ? 'notes' : state;
    const target = { sleep: 0.05, idle: 0.2, notes: 0.15 + level * 3, listening: 0.6 + level * 4, thinking: 0.55, acting: 0.6, speaking: 0.7, looking: 0.8 }[key] ?? 0.2;
    energy = lerp(energy, Math.min(1.2, target), 0.08);
    col = col.map((c, i) => lerp(c, COL[key][i], 0.08));
    const [r, gg, b] = col.map(Math.round), C = 120, R = 78;
    g.clearRect(0, 0, 240, 240);

    // glow around the head
    const halo = g.createRadialGradient(C, C, R * 0.7, C, C, R * 1.5);
    halo.addColorStop(0, `rgba(${r},${gg},${b},${0.25 + energy * 0.25})`); halo.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = halo; g.beginPath(); g.arc(C, C, R * 1.5, 0, 7); g.fill();

    // the head: dark glass with a soft highlight
    const head = g.createRadialGradient(C - 22, C - 30, 6, C, C, R);
    head.addColorStop(0, '#2a3a52'); head.addColorStop(0.55, '#121b29'); head.addColorStop(1, '#070b12');
    g.fillStyle = head; g.beginPath(); g.arc(C, C, R, 0, 7); g.fill();
    g.strokeStyle = `rgba(${r},${gg},${b},${0.45 + energy * 0.35})`; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.ellipse(C - 18, C - 44, 34, 14, -0.35, 0, 7); g.fill();

    // where the eyes look: at your cursor if it moved lately, otherwise little glances
    const bx = buddy.offsetLeft + SIZE / 2, by = buddy.offsetTop + SIZE / 2;
    if (asleep) lookTarget = { x: 0, y: 4 };
    else if (state === 'thinking') lookTarget = { x: 9 + Math.sin(T * 1.3) * 3, y: -9 };
    else if (state === 'looking') lookTarget = { x: 0, y: 0 };
    else if (mouse.t && now - mouse.t < 4000) {
      const dx = mouse.x - bx, dy = mouse.y - by, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
      lookTarget = { x: dx / d * 12 * k, y: dy / d * 8 * k };
    } else if (now > glanceAt) {
      lookTarget = Math.random() < 0.45 ? { x: 0, y: 0 } : { x: (Math.random() - 0.5) * 20, y: (Math.random() - 0.5) * 10 };
      glanceAt = now + 1600 + Math.random() * 2800;
    }
    look.x = lerp(look.x, lookTarget.x, 0.12); look.y = lerp(look.y, lookTarget.y, 0.12);

    // blinking
    if (!still && now > blinkAt) { blinkAt = now + 2400 + Math.random() * 3800; open = 0; }
    open = lerp(open, 1, 0.22);
    const lid = asleep ? 0 : open;

    // eye shape per state
    let w = 20, h = 34;
    if (state === 'listening') { w = 23; h = 38 + level * 60; }
    else if (state === 'acting') { w = 22; h = 22; }
    else if (state === 'looking') { w = 26; h = 40; }
    else if (key === 'notes') { h = 20; }
    const ex = 27, ey = C - 6 + look.y;
    if (lid < 0.08 || asleep) {
      // closed: soft curves
      g.strokeStyle = `rgba(${r},${gg},${b},.9)`; g.lineWidth = 4; g.lineCap = 'round';
      for (const sx of [-1, 1]) { g.beginPath(); g.arc(C + sx * ex + look.x, ey, 11, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
    } else {
      for (const sx of [-1, 1]) eye(C + sx * ex + look.x, ey, w, h * lid, 10, [r, gg, b]);
    }

    // mouth: a gentle smile at rest, moves while speaking
    const targetMouth = state === 'speaking' ? 0.35 + Math.abs(Math.sin(T * 9) * Math.sin(T * 3.7)) * 0.9 : 0;
    mouthOpen = lerp(mouthOpen, targetMouth, 0.3);
    const my = C + 34 + look.y * 0.4, mx = C + look.x * 0.6;
    g.strokeStyle = `rgba(${r},${gg},${b},${asleep ? 0.35 : 0.75})`; g.fillStyle = `rgba(${r},${gg},${b},.75)`; g.lineWidth = 3.5; g.lineCap = 'round';
    if (mouthOpen > 0.08) { g.beginPath(); g.ellipse(mx, my, 13, 2 + mouthOpen * 8, 0, 0, 7); g.fill(); }
    else if (state === 'thinking') { g.beginPath(); g.moveTo(mx - 8, my); g.lineTo(mx + 8, my - 2); g.stroke(); }
    else { g.beginPath(); g.arc(mx, my - 12, 15, 0.28 * Math.PI, 0.72 * Math.PI); g.stroke(); }

    // extras: busy ring, camera ring, notes dot, sleep Zz
    if (state === 'acting' || state === 'thinking') {
      g.strokeStyle = `rgba(${r},${gg},${b},.95)`; g.lineWidth = 3.5;
      g.beginPath(); g.arc(C, C, R + 7, T * 3, T * 3 + 1.1); g.stroke();
    }
    if (state === 'looking') { g.strokeStyle = 'rgba(67,217,150,.95)'; g.lineWidth = 3; g.beginPath(); g.arc(C, C, R + 8, 0, 7); g.stroke(); }
    if (mode.meeting && !asleep) { g.fillStyle = `rgba(255,97,87,${0.6 + 0.4 * Math.sin(T * 3)})`; g.beginPath(); g.arc(C + 52, C - 54, 7, 0, 7); g.fill(); }
    if (asleep) {
      g.fillStyle = `rgba(${r},${gg},${b},.8)`; g.font = '600 20px Segoe UI, sans-serif';
      for (let i = 0; i < 2; i++) { const p = ((T * 0.35 + i * 0.5) % 1); g.globalAlpha = Math.sin(p * Math.PI); g.fillText('z', C + 40 + p * 20, C - 40 - p * 34); }
      g.globalAlpha = 1;
    }
    if (!face3d) noCard ? setTimeout(() => requestAnimationFrame(draw), state === 'idle' || state === 'acting' ? 160 : 70) : requestAnimationFrame(draw);
  }
  showLabel();

  // ---------- always-on microphone: claps + level meter ----------
  // Uses the microphone chosen in Settings › Hearing (renderer/mic.js), and opens it again when that changes.
  let clap = null, micNow = null, micKey = null, micTimer = null, micWarned = 0;
  const micWant = () => ({ id: cfg.micId || '', label: cfg.micLabel || '' });
  // Tells you once a minute at most why he can't hear, with the way to fix it.
  function micProblem(e) {
    if (Date.now() - micWarned < 60000) return;
    micWarned = Date.now();
    card('error', esc(e.message || 'The microphone is not working.') + ' <a href="#" data-mic-help>Open settings</a>', 20000)
      .querySelector('[data-mic-help]').onclick = ev => { ev.preventDefault(); J.send('open-settings', e.kind === 'blocked' ? 'mic-privacy' : 'hearing'); };
  }
  function levelOf(analyser, buf) {
    analyser.getFloatTimeDomainData(buf);
    let peak = 0, sum = 0;
    for (const v of buf) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
    return { peak, rms: Math.sqrt(sum / buf.length) };
  }
  async function startMic() {
    micKey = JSON.stringify(micWant());
    if (micTimer) { clearInterval(micTimer); micTimer = null; }
    if (micNow) { micNow.stream.getTracks().forEach(t => t.stop()); micNow.ac.close().catch(() => {}); micNow = null; }
    try {
      const { stream } = await window.JarvisMic.open(micWant(), { echoCancellation: false, noiseSuppression: false, autoGainControl: false });
      const ac = new AudioContext();
      const analyser = ac.createAnalyser(); analyser.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(analyser);
      micNow = { stream, ac };
      const buf = new Float32Array(analyser.fftSize);
      if (!clap) clap = window.createClapDetector({ sensitivity: cfg.clapSensitivity, onDoubleClap: () => J.send('wake', 'clap') });
      micTimer = setInterval(() => {
        const { peak, rms } = levelOf(analyser, buf);
        level = level * 0.7 + rms * 0.3;
        if (cfg.clap && state === 'idle' && !mode.quiet && !deep) clap.frame(peak, rms, performance.now());
      }, 12);
      // A microphone unplugged or switched off: try again (another one if needed).
      stream.getAudioTracks().forEach(t => t.onended = () => setTimeout(startMic, 1500));
    } catch (e) { micProblem(e); }
  }
  startMic();
  J.on('config', () => { if (micKey !== null && JSON.stringify(micWant()) !== micKey) { startMic(); if (wakeWant) setSmartWake(true); } });
  if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', () => { if (!micNow) startMic(); });

  // ---------- recording one command (used when a Whisper key is set) ----------
  // Measures its own loudness, so it still knows when you've stopped talking if the always-on meter isn't running.
  // Listening for one request. The bar for "that's speech" adapts to the room (a quiet laptop mic far away is fine),
  // he waits up to 10 s for you to start, and if he hears nothing he says so instead of going silent.
  J.on('record', async opts => {
    const followUp = Boolean(opts && opts.followUp);
    // Music or a video is playing: an open microphone would only record the song (and be deaf to his name meanwhile).
    // He goes straight back to listening for "Jarvis" instead.
    const noisy = Boolean(wakeRec && wakeRoom && wakeRoom.noisy());
    if (followUp && noisy) { J.send('audio-empty', { reason: 'follow-up', noisy: true }); return; }
    let mic;
    try { mic = await window.JarvisMic.open(micWant(), { echoCancellation: true, noiseSuppression: true, autoGainControl: true }); }
    catch (e) { micProblem(e); J.send('audio-empty', { reason: 'mic', detail: String(e && e.message || e) }); return; }
    const stream = mic.stream;
    const ac = new AudioContext(), analyser = ac.createAnalyser(); analyser.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let own = 0, his = 0, floor = null, peak = 0, voicedMs = 0, soonSent = 0;
    const room = window.JarvisRoom.createRoom({ minBar: 0.004, ratio: 2.2 });
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const start = performance.now(); let spoke = false, quietSince = start, last = start;
    const waitFor = Math.min(60000, Number(opts && opts.waitMs) || 10000);   // a conversation: he has as long to answer as to start
    const check = setInterval(() => {
      const now = performance.now(), dt = now - last; last = now;
      const rms = levelOf(analyser, buf).rms;
      own = own * 0.6 + rms * 0.4;
      // The first ~0.4 s tells us how loud the room is.
      if (now - start < 400) { floor = floor === null ? rms : Math.min(floor, rms); return; }
      // With music on, the bar rises with the room, so he knows when you have finished instead of recording the song.
      const bar = Math.max(0.004, Math.min(0.018, (floor || 0.002) * 3), room.frame(rms, now));
      peak = Math.max(peak, own);
      // Someone else talking further away is not him: once he spoke, only what comes near his own loudness keeps the microphone open.
      his = Math.max(his * 0.995, own);
      const loud = own > (spoke ? window.JarvisBargeIn.endBar(bar, his) : bar);
      // His "Mm-hm" plays at the start: the microphone is already open, but that sound is not an answer.
      if (now - start < (Number(opts && opts.graceMs) || 0)) { quietSince = now; return; }
      if (loud) { voicedMs += dt; if (voicedMs > 150) spoke = true; quietSince = now; if (soonSent === 1) { soonSent = 2; J.send('audio-more'); } }
      // Probably finished: his words go to be worked out now; once per request, so the free hearing limit lasts.
      if (spoke && !soonSent && now - quietSince > 550 && voicedMs > 400) { soonSent = 1; const at = quietSince; new Blob(chunks, { type: 'audio/webm' }).arrayBuffer().then(b => { if (soonSent === 1 && quietSince === at) J.send('audio-soon', new Uint8Array(b)); }).catch(() => {}); }
      if ((spoke && now - quietSince > 1200) || (!spoke && now - start > waitFor) || now - start > (noisy ? 12000 : 30000)) { clearInterval(check); rec.stop(); }
    }, 50);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); ac.close().catch(() => {});
      const info = { peak: Math.round(peak * 1000) / 1000, floor: Math.round((floor || 0) * 1000) / 1000, ms: Math.round(performance.now() - start), mic: mic.label || '', followUp };
      if (!spoke || !chunks.length) { J.send('audio-empty', { reason: followUp ? 'follow-up' : peak < 0.003 ? 'silent-mic' : 'no-speech', ...info }); return; }
      J.send('audio-meta', info);
      const blob = new Blob(chunks, { type: 'audio/webm' });
      const pcm = await pcm16k(blob); if (pcm) J.send('audio-pcm', pcm);   // for "who is speaking"
      J.send('audio', new Uint8Array(await blob.arrayBuffer()));
    };
    rec.start(250);
  });

  // ---------- talking over him (#10) ----------
  // While his voice plays, an echo-cancelled microphone stays open (renderer/bargein.js decides when it's you).
  // The moment you start talking he stops, and this keeps recording until you pause, so your first words are kept.
  // After a false alarm (a TV, someone else in the room) it takes a clearer voice to make him pause again for a while.
  let bargeStrict = 0;
  const bargeDet = kind => window.JarvisBargeIn.createBargeDetector({ kind, strict: performance.now() < bargeStrict });
  let barge = null, bargeTry = 0, bargeOffTimer = null;
  function bargeClose(b) {
    clearInterval(b.timer);
    try { b.rec.ondataavailable = null; if (b.rec.state !== 'inactive') b.rec.stop(); } catch {}
    b.mic.stream.getTracks().forEach(t => t.stop()); b.ac.close().catch(() => {});
  }
  async function bargeArm(kind) {
    clearTimeout(bargeOffTimer);
    if (barge) { if (!barge.captured && barge.kind !== kind) { barge.kind = kind; barge.det = bargeDet(kind); } return; }
    const my = ++bargeTry;
    let mic;
    try { mic = await window.JarvisMic.open(micWant(), { echoCancellation: true, noiseSuppression: true, autoGainControl: false }); }
    catch (e) { J.send('notice', 'interrupt listener: ' + e.message); return; }
    if (my !== bargeTry || barge) { mic.stream.getTracks().forEach(t => t.stop()); return; }   // he finished talking meanwhile
    const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 512;
    ac.createMediaStreamSource(mic.stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const b = barge = { mic, ac, kind, det: bargeDet(kind), captured: false, rec: null, chunks: [], recAt: 0, loudAt: -1e9, quietBar: 0.01 };
    const fresh = () => {
      if (b.rec) { b.rec.ondataavailable = null; try { b.rec.stop(); } catch {} }
      const r = new MediaRecorder(mic.stream, { mimeType: 'audio/webm;codecs=opus' }), chunks = [];
      r.ondataavailable = e => e.data.size && chunks.push(e.data);
      b.rec = r; b.chunks = chunks; b.recAt = performance.now(); r.start(250);
    };
    fresh();
    b.timer = setInterval(() => {
      const now = performance.now(), { rms } = levelOf(an, buf);
      if (!b.captured) {
        const bar = b.det.bar();
        if (rms > bar * 0.6) b.loudAt = now;
        if (b.det.frame(rms, now)) {
          b.captured = true; b.startedAt = now; b.loudAt = now;
          b.quietBar = Math.max(0.006, Math.min(0.02, bar * 0.5));   // his voice stops now, so your pause is quieter than this
          J.send('barge-in');
          return;
        }
        // Keep the clip short: start a fresh one in a quiet moment, so it begins just before you speak.
        if (now - b.recAt > 4000 && now - b.loudAt > 600) fresh();
        return;
      }
      // A noisy room is never silent: he has finished when it falls far below his own voice (31 Dec: 20 seconds of waiting).
      b.voice = Math.max((b.voice || 0) * 0.997, rms);
      if (rms > window.JarvisBargeIn.endBar(b.quietBar, b.voice)) b.loudAt = now;
      // Whose voice is it? Asked after a moment, so he doesn't stay silent for as long as someone else talks.
      if (!b.early && now - b.startedAt > 1500) { b.early = true; pcm16k(new Blob(b.chunks.slice(), { type: 'audio/webm' })).then(p => { if (p && barge === b) J.send('barge-early', p); }).catch(() => {}); }
      if (now - b.loudAt > 1000 || now - b.startedAt > 20000) {
        clearInterval(b.timer);
        const rec = b.rec, chunks = b.chunks;
        rec.onstop = async () => {
          bargeClose(b);
          if (barge === b) barge = null;
          if (!chunks.length) { J.send('barge-empty'); return; }
          const blob = new Blob(chunks, { type: 'audio/webm' });
          const pcm = await pcm16k(blob); if (pcm) J.send('audio-pcm', pcm);
          J.send('barge-audio', new Uint8Array(await blob.arrayBuffer()));
        };
        rec.stop();
      }
    }, 30);
  }
  function bargeDisarm() {
    bargeTry++;
    clearTimeout(bargeOffTimer);
    // A short gap between two sentences keeps the microphone open; a captured clip always finishes.
    bargeOffTimer = setTimeout(() => { if (barge && !barge.captured) { bargeClose(barge); barge = null; } }, 900);
  }
  J.on('barge-drop', () => { if (barge && barge.captured) { bargeClose(barge); barge = null; } });
  J.on('talking', t => (t && t.kind ? bargeArm(t.kind) : bargeDisarm()));

  // ---------- meeting mode: record "You" (mic) and "Call" (speakers) in short clips ----------
  // Each clip is cut at a pause in speech, so sentences aren't split, and silent clips are never sent.
  function clipRecorder(stream, source, { threshold, minMs = 8000, maxMs = 25000, minVoiced = 8, withPcm = false, room = null }) {
    const ac = new AudioContext();
    const an = ac.createAnalyser(); an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let rec, chunks, started, voiced, quietSince, voiceFrom = 0, flushAt = 0, stopped = false, soundAt = performance.now();
    function begin() {
      // Each recorder keeps its own pieces: a dropped recorder still hands over its last piece after stop(), and that
      // must never land in the next clip (it made the clip unreadable, so he didn't hear his name: 24 Dec).
      const mine = chunks = []; voiced = 0; voiceFrom = 0; started = performance.now(); quietSince = started;
      rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      rec.ondataavailable = e => e.data.size && mine.push(e.data);
      rec.onstop = finish;
      rec.start(1000);
    }
    async function finish() {
      const mine = chunks, speech = voiced, t = Date.now() - (performance.now() - started), ms = Math.round(performance.now() - started);
      const from = room && voiceFrom ? Math.max(0, voiceFrom - started - 500) : 0;   // what came before he spoke (music) is cut off
      if (!stopped) begin();
      if (speech < minVoiced || !mine.length) return;
      const blob = new Blob(mine, { type: 'audio/webm' });
      let pcm = withPcm ? await pcm16k(blob) : null;   // whose voice it is (#5)
      if (withPcm && !pcm) J.send('notice', 'a wake clip could not be read');
      let bytes = null;
      if (pcm && from > 700 && pcm.length > from * 16 + 8000) { pcm = pcm.slice(Math.round(from * 16)); bytes = window.JarvisRoom.wav(pcm); }
      // voicedMs: how long there was speech in it (checked every 50 ms), so main can skip long talk it needn't hear.
      J.send('segment', { source, t, ms, voicedMs: speech * 50, noisy: Boolean(room && room.noisy()), ...(bytes ? { type: 'audio/wav' } : {}), bytes: bytes || new Uint8Array(await blob.arrayBuffer()), ...(pcm ? { pcm } : {}) });
    }
    const timer = setInterval(() => {
      if (!rec || rec.state !== 'recording') return;
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const now = performance.now();
      const rms = Math.sqrt(sum / buf.length);
      if (sum > 0) soundAt = now;
      if (rms > (room ? room.frame(rms, now) : threshold)) { voiced++; quietSince = now; if (room && voiced === 5) J.send('voice-now'); if (!voiceFrom || (voiced < 4 && now - voiceFrom > 1000)) voiceFrom = now; }
      const age = now - started, pause = now - quietSince;
      const flushing = flushAt && now >= flushAt;
      // A clip that hasn't heard any speech yet just keeps waiting (and is restarted now and then, never sent).
      if (age > maxMs && !voiced) { rec.onstop = null; rec.stop(); begin(); return; }
      if (age > maxMs || (age > minMs && pause > 700 && voiced > 0) || (flushing && pause > 900 && age > 1500) || (flushing && now - flushAt > 12000)) {
        if (flushing) flushAt = 0;
        rec.stop();
      }
    }, 50);
    begin();
    return {
      flush() { flushAt = performance.now(); },
      // Still really listening? Not when the sound engine stopped, the recorder died, or the microphone gives only zeros.
      healthy: () => !stopped && ac.state === 'running' && rec.state === 'recording' && performance.now() - soundAt < 60000 && stream.getAudioTracks().some(t => t.readyState === 'live' && !t.muted),
      stop() { stopped = true; clearInterval(timer); if (rec.state === 'recording') rec.stop(); setTimeout(() => { stream.getTracks().forEach(t => t.stop()); ac.close(); }, 1500); }
    };
  }

  let recorders = [], pill = null, pillTimer = null;
  J.on('meeting', async m => {
    if (!m.on) {
      recorders.forEach(r => r.stop()); recorders = [];
      clearInterval(pillTimer); dismiss(pill); pill = null;
      return;
    }
    const started = Date.now();
    pill = card('pin meeting', `<div class="t"><i></i>TAKING NOTES · <span class="clock">00:00</span></div>
      <div class="w">${esc(m.title || 'Meeting')}</div><div class="live"></div>
      <div class="row"><button class="stop">Stop and write notes</button></div>
      <small class="how">I stay silent. Start a sentence with “Jarvis” to give me a command.</small>`, 0);
    pill.querySelector('.stop').onclick = () => J.send('meeting-stop');
    pillTimer = setInterval(() => { const s = Math.round((Date.now() - started) / 1000); pill.querySelector('.clock').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    if (m.basic) {
      pill.querySelector('.how').textContent = 'Basic notes: your microphone only, English. Add a free Groq key in settings to hear both sides and Telugu or Hindi.';
      return;
    }
    try {
      const { stream: mic } = await window.JarvisMic.open(micWant(), { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
      recorders.push(clipRecorder(mic, 'you', { threshold: 0.012 }));
    } catch (e) { card('error', 'Could not open the microphone for notes.', 10000); }
    // The call's own audio is started by main (window.jarvisStartCallAudio, run as a user gesture): Chromium only
    // shares system audio after a click or key, and notes started by voice have none.
  });
  window.jarvisStartCallAudio = async () => {
    if (!pill) return 'no meeting';
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      display.getVideoTracks().forEach(t => t.stop());
      const audio = display.getAudioTracks();
      if (!audio.length) throw new Error('no audio track');
      recorders.push(clipRecorder(new MediaStream(audio), 'call', { threshold: 0.008 }));
      return 'ok';
    } catch (e) {
      J.send('notice', 'call audio unavailable: ' + e.message);
      if (pill) pill.querySelector('.how').textContent = "I can't hear the call audio on this PC, so I'm noting your side only.";
      return e.message;
    }
  };
  J.on('meeting-flush', () => recorders.forEach(r => r.flush()));
  J.on('meeting-line', l => {
    if (!pill || !l.text) return;
    const who = { you: 'You', call: 'Call', room: 'Room' }[l.source] || '';
    pill.querySelector('.live').textContent = `${who}: ${l.text}`.slice(0, 140);
  });

  // ---------- camera: on only for one photo, when you ask ----------
  // Video chat (#7): the camera stays on in a small tile; "capture" takes the picture from it.
  let vc = null;
  J.on('videochat', async ({ on }) => {
    if (!on) { if (vc) { vc.stream.getTracks().forEach(t => t.stop()); dismiss(vc.tile); vc = null; } return; }
    if (vc) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      const tile = card('pin look', '<div class="t"><i></i>VIDEO CHAT · CAMERA ON</div><video autoplay muted playsinline></video><div class="row"><button class="stop">End</button></div>', 0);
      const video = tile.querySelector('video'); video.srcObject = stream; await video.play();
      tile.querySelector('.stop').onclick = () => J.send('text', 'end the video chat');
      vc = { stream, tile, video };
    } catch (e) { card('error', 'Could not open the camera for the video chat.', 9000); J.send('notice', 'video chat camera: ' + e.message); }
  });
  J.on('capture', async ({ id }) => {
    if (vc && vc.video.readyState >= 2) {
      const c = document.createElement('canvas'); c.width = vc.video.videoWidth; c.height = vc.video.videoHeight;
      c.getContext('2d').drawImage(vc.video, 0, 0);
      J.send('frame', { id, data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
      return;
    }
    let stream;
    const live = card('pin look', '<div class="t"><i></i>CAMERA ON</div><video autoplay muted playsinline></video>', 0);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      const video = live.querySelector('video');
      video.srcObject = stream;
      await video.play();
      await new Promise(r => setTimeout(r, 700));   // let exposure settle
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      const url = c.toDataURL('image/jpeg', 0.85);
      J.send('frame', { id, data: url.split(',')[1] });
      if (shows('photo')) card('look', `<div class="t">WHAT I SAW</div><img alt="Camera photo" src="${url}">`, 15000);
    } catch (e) {
      J.send('frame', { id, error: /NotFound|Overconstrained/.test(e.name) ? 'No camera found' : 'The camera is blocked or busy' });
    } finally {
      if (stream) stream.getTracks().forEach(t => t.stop());
      dismiss(live);
    }
  });
  J.send('ready');   // everything above is listening now: main sends the settings and the mode (again)
})();
