// The overlay: orb, floating cards, claps, voice recording, meeting capture and the camera.
(() => {
  const $ = id => document.getElementById(id);
  const J = window.jarvis;
  const feed = $('feed');
  let state = 'idle', level = 0, cfg = { clap: true, clapSensitivity: 0.55 }, mode = { meeting: false, quiet: false, call: '' };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- click-through: only cards and the orb catch the mouse ----------
  let over = false;
  const setHit = v => { if (v !== over) { over = v; J.send('mouse', v); } };
  document.addEventListener('mousemove', e => setHit(!!e.target.closest('.hit, .card')));
  document.addEventListener('mouseleave', () => setHit(false));

  // ---------- cards ----------
  function card(cls, html, ttl = 12000) {
    const el = document.createElement('div');
    el.className = 'card ' + cls;
    el.innerHTML = html;
    feed.prepend(el);
    const removable = [...feed.children].filter(c => !c.classList.contains('pin'));
    while (removable.length > 7) removable.pop().remove();
    if (ttl) setTimeout(() => dismiss(el), ttl);
    return el;
  }
  function dismiss(el) { if (!el || !el.isConnected) return; el.classList.add('out'); setTimeout(() => el.remove(), 360); }

  let stepsCard = null;
  J.on('heard', t => { stepsCard = null; card('heard', esc(t), 10000); });
  J.on('reply', t => card('reply', `<span class="who">JARVIS</span>${esc(t)}`, mode.quiet ? 25000 : 14000));
  J.on('working', t => card('reply', `<span class="who">WORKING</span>${esc(t)}`, 20000));
  J.on('error', t => card('error', esc(t), 9000));
  J.on('alert', a => card('alert ' + (a.level === 'amber' ? 'amber' : ''), `<b>${esc(a.title)}</b><span>${esc(a.detail || '')}</span>`, 30000));
  J.on('step', s => {
    if (!stepsCard || !stepsCard.isConnected) stepsCard = card('steps', '', 16000);
    let row = [...stepsCard.children].find(r => r.dataset.label === s.label && !/done|failed|skipped/.test(r.className));
    if (!row) { row = document.createElement('div'); row.dataset.label = s.label; stepsCard.append(row); }
    row.className = 'step ' + s.status;
    row.innerHTML = `<i></i><span>${esc(s.label)}${s.detail ? `<small>${esc(s.detail)}</small>` : ''}</span>`;
  });

  // Questions from Jarvis: approvals, "were you talking to me?", "take notes?", updates.
  const asks = new Map();
  J.on('ask', a => {
    const el = card('ask', `<div class="t">${esc(a.title)}</div><div class="w">${esc(a.text)}</div><div class="row"><button class="yes">${esc(a.yes)}</button><button class="no">${esc(a.no)}</button></div>`, 0);
    asks.set(a.id, el);
    const decide = ok => { J.send('decision', { id: a.id, ok }); asks.delete(a.id); dismiss(el); };
    el.querySelector('.yes').onclick = () => decide(true);
    el.querySelector('.no').onclick = () => decide(false);
  });
  J.on('ask-closed', id => { dismiss(asks.get(id)); asks.delete(id); });

  // ---------- state + orb ----------
  const LABEL = { idle: 'READY', listening: 'LISTENING', thinking: 'THINKING', acting: 'WORKING', speaking: 'SPEAKING', looking: 'LOOKING' };
  const showLabel = () => { $('label').textContent = state === 'idle' ? (mode.meeting ? 'TAKING NOTES' : mode.quiet ? 'QUIET · ON CALL' : 'READY') : LABEL[state] || ''; };
  J.on('state', s => { state = s.state; showLabel(); });
  J.on('config', c => { cfg = { ...cfg, ...c }; if (clap) clap.sensitivity = cfg.clapSensitivity; });
  J.on('mode', m => { mode = m; document.body.classList.toggle('quiet', m.quiet); showLabel(); });

  const cv = $('orb'), cx = cv.getContext('2d');
  const COL = { idle: [89, 200, 255], listening: [255, 97, 87], thinking: [170, 140, 255], acting: [255, 184, 74], speaking: [89, 200, 255], looking: [67, 217, 150], notes: [140, 160, 190] };
  let col = [89, 200, 255], energy = 0.2;
  function draw(t) {
    const T = still ? 0 : t / 1000;
    const key = state === 'idle' && mode.meeting ? 'notes' : state;
    const target = { idle: 0.18, notes: 0.1 + level * 3, listening: 0.55 + level * 4, thinking: 0.6, acting: 0.65, speaking: 0.75, looking: 0.9 }[key] ?? 0.2;
    energy += (Math.min(1.2, target) - energy) * 0.08;
    const k = COL[key] || COL.idle; col = col.map((c, i) => c + (k[i] - c) * 0.08);
    const [r, g, b] = col.map(Math.round), x = 100, y = 96, R = 34;
    cx.clearRect(0, 0, 200, 200);
    const halo = cx.createRadialGradient(x, y, R * 0.4, x, y, R * 2.6);
    halo.addColorStop(0, `rgba(${r},${g},${b},${0.22 + energy * 0.2})`); halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
    cx.fillStyle = halo; cx.beginPath(); cx.arc(x, y, R * 2.6, 0, 7); cx.fill();
    cx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const a = T * (0.5 + i * 0.13) + i * 1.25, d = R * (0.12 + energy * 0.25);
      const bx = x + Math.cos(a) * d, by = y + Math.sin(a * 1.3) * d, br = R * (0.75 + 0.1 * Math.sin(T * 2 + i));
      const gg = cx.createRadialGradient(bx, by, 0, bx, by, br);
      gg.addColorStop(0, `rgba(${r},${g},${b},${0.35 + energy * 0.2})`); gg.addColorStop(1, `rgba(${r},${g},${b},0)`);
      cx.fillStyle = gg; cx.beginPath(); cx.arc(bx, by, br, 0, 7); cx.fill();
    }
    const core = cx.createRadialGradient(x - 7, y - 8, 0, x, y, R * 0.6);
    core.addColorStop(0, 'rgba(255,255,255,.95)'); core.addColorStop(0.4, `rgba(${r},${g},${b},.6)`); core.addColorStop(1, `rgba(${r},${g},${b},0)`);
    cx.fillStyle = core; cx.beginPath(); cx.arc(x, y, R * 0.6, 0, 7); cx.fill();
    cx.globalCompositeOperation = 'source-over';
    cx.strokeStyle = `rgba(${r},${g},${b},.45)`; cx.lineWidth = 1.2; cx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = i / 90 * Math.PI * 2, w = Math.sin(a * 6 + T * 3) * energy * 3 + Math.sin(a * 3 - T * 2) * energy * 2;
      const px = x + Math.cos(a) * (R * 1.25 + w), py = y + Math.sin(a) * (R * 1.25 + w);
      i ? cx.lineTo(px, py) : cx.moveTo(px, py);
    }
    cx.closePath(); cx.stroke();
    if (state === 'looking') { // a clear ring while the camera or screen is being read
      cx.strokeStyle = 'rgba(67,217,150,.95)'; cx.lineWidth = 3; cx.beginPath(); cx.arc(x, y, R * 1.55, 0, 7); cx.stroke();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);

  // ---------- inputs ----------
  $('orbwrap').onclick = () => J.send('wake', 'orb');
  $('kbd').onclick = () => { $('typebox').hidden = false; $('typed').focus(); };
  $('typebox').onsubmit = e => { e.preventDefault(); const v = $('typed').value.trim(); $('typed').value = ''; $('typebox').hidden = true; if (v) J.send('text', v); };
  $('typed').onkeydown = e => { if (e.key === 'Escape') $('typebox').hidden = true; };

  // ---------- always-on microphone: claps + level meter ----------
  let clap = null;
  async function startMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ac = new AudioContext();
      const analyser = ac.createAnalyser(); analyser.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      clap = window.createClapDetector({ sensitivity: cfg.clapSensitivity, onDoubleClap: () => J.send('wake', 'clap') });
      setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let peak = 0, sum = 0;
        for (const v of buf) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        level = level * 0.7 + rms * 0.3;
        if (cfg.clap && state === 'idle' && !mode.quiet) clap.frame(peak, rms, performance.now());
      }, 12);
    } catch (e) { card('error', 'Microphone is blocked. Allow it in Windows Settings › Privacy › Microphone.', 15000); }
  }
  startMic();

  // ---------- recording one command (used when a Whisper key is set) ----------
  J.on('record', async () => {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { J.send('audio-empty'); return; }
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const start = performance.now(); let spoke = false, quietSince = start;
    const check = setInterval(() => {
      const now = performance.now(), loud = level > 0.018;
      if (loud) { spoke = true; quietSince = now; }
      if ((spoke && now - quietSince > 1300) || (!spoke && now - start > 6000) || now - start > 15000) { clearInterval(check); rec.stop(); }
    }, 60);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      if (!spoke || !chunks.length) { J.send('audio-empty'); return; }
      J.send('audio', new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer()));
    };
    rec.start(250);
  });

  // ---------- meeting mode: record "You" (mic) and "Call" (speakers) in short clips ----------
  // Each clip is cut at a pause in speech, so sentences aren't split, and silent clips are never sent.
  function clipRecorder(stream, source, { threshold, minMs = 8000, maxMs = 25000 }) {
    const ac = new AudioContext();
    const an = ac.createAnalyser(); an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let rec, chunks, started, voiced, quietSince, flushAt = 0, stopped = false;
    function begin() {
      chunks = []; voiced = 0; started = performance.now(); quietSince = started;
      rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.onstop = finish;
      rec.start(1000);
    }
    async function finish() {
      const mine = chunks, speech = voiced, t = Date.now() - (performance.now() - started);
      if (!stopped) begin();
      if (speech >= 8 && mine.length) J.send('segment', { source, t, bytes: new Uint8Array(await new Blob(mine, { type: 'audio/webm' }).arrayBuffer()) });
    }
    const timer = setInterval(() => {
      if (!rec || rec.state !== 'recording') return;
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const now = performance.now();
      if (Math.sqrt(sum / buf.length) > threshold) { voiced++; quietSince = now; }
      const age = now - started, pause = now - quietSince;
      const flushing = flushAt && now >= flushAt;
      if (age > maxMs || (age > minMs && pause > 700) || (flushing && pause > 900 && age > 1500) || (flushing && now - flushAt > 12000)) {
        if (flushing) flushAt = 0;
        rec.stop();
      }
    }, 50);
    begin();
    return {
      flush() { flushAt = performance.now(); },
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
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      recorders.push(clipRecorder(mic, 'you', { threshold: 0.012 }));
    } catch (e) { card('error', 'Could not open the microphone for notes.', 10000); }
    if (m.callAudio) {
      try {
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        display.getVideoTracks().forEach(t => t.stop());
        const audio = display.getAudioTracks();
        if (!audio.length) throw new Error('no audio track');
        recorders.push(clipRecorder(new MediaStream(audio), 'call', { threshold: 0.008 }));
      } catch (e) {
        J.send('notice', 'call audio unavailable: ' + e.message);
        pill.querySelector('.how').textContent = "I can't hear the call audio on this PC, so I'm noting your side only.";
      }
    }
  });
  J.on('meeting-flush', () => recorders.forEach(r => r.flush()));
  J.on('meeting-line', l => {
    if (!pill || !l.text) return;
    const who = { you: 'You', call: 'Call', room: 'Room' }[l.source] || '';
    pill.querySelector('.live').textContent = `${who}: ${l.text}`.slice(0, 140);
  });

  // ---------- camera: on only for one photo, when you ask ----------
  J.on('capture', async ({ id }) => {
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
      card('look', `<div class="t">WHAT I SAW</div><img alt="Camera photo" src="${url}">`, 15000);
    } catch (e) {
      J.send('frame', { id, error: /NotFound|Overconstrained/.test(e.name) ? 'No camera found' : 'The camera is blocked or busy' });
    } finally {
      if (stream) stream.getTracks().forEach(t => t.stop());
      dismiss(live);
    }
  });
})();
