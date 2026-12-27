// Jarvis's own settings, in the same window as Accounts. Every change saves the moment you make it.
// Keys (API keys, tokens) are never sent to this page: it only knows whether one is saved.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const call = async (name, arg) => { const r = await window.acc.call(name, arg); if (!r.ok) throw new Error(r.error); return r.data; };
  let C = null;   // { cfg, has, startWithWindows, ... }

  const ic = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SECTIONS = {
    general: { nav: 'General', icon: ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'), title: 'General', intro: 'How you call Jarvis, and how he addresses you.' },
    hearing: { nav: 'Hearing', icon: ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'), title: 'Hearing', intro: 'How Jarvis understands what you say.' },
    voices: { nav: 'Who can talk', icon: ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5"/>'), title: 'Who can talk to Jarvis', intro: 'Jarvis answers only the voices you add here. Voiceprints stay on this PC, encrypted.' },
    voice: { nav: 'Voice', icon: ic('<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>'), title: 'Voice', intro: 'How Jarvis sounds when he talks back.' },
    brain: { nav: 'Brain', icon: ic('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V4.5A2.5 2.5 0 0 0 9 4ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0"/>'), title: 'Brain', intro: 'What Jarvis thinks with. Your existing Claude plan works; nothing extra to pay.' },
    privacy: { nav: 'Privacy & calls', icon: ic('<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/>'), title: 'Privacy & calls', intro: 'Camera, calls, and what needs your OK.' },
    notifications: { nav: 'Notifications', icon: ic('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'), title: 'Notifications', intro: 'Jarvis tells you when a message comes in on the PC, and replies for you. Nothing is ever sent without your OK.' },
    radar: { nav: 'Radar', icon: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 12l6-6"/>'), title: 'Radar', intro: 'Jarvis checks the news on things you care about and only interrupts when something big happens.' },
    calendar: { nav: 'Calendar', icon: ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'), title: 'Calendar', intro: 'What’s on today, a warning before each meeting, and a spoken morning briefing. Jarvis books by opening a filled-in event that you save yourself.' },
    followups: { nav: 'Follow-ups', icon: ic('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/><path d="M12 8v4l3 2"/>'), title: 'Follow-ups', intro: 'Leads and clients to chase on WhatsApp. Jarvis tells you when one is due, writes the message, and sends it only after your OK.' },
    copy: { nav: 'Copywriter', icon: ic('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'), title: 'Copywriter', intro: 'Posts, ads, brochures and website text, written the way you write, from your own facts. Saved in Documents › Jarvis › copy and put on your clipboard. Nothing is posted without your OK.' },
    data: { nav: 'Data', icon: ic('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), title: 'Data analyst', intro: 'Ask about your Excel and CSV sheets, or a Google Sheet shared by link. Jarvis works the numbers out from every row, never guesses, and draws charts saved in Documents › Jarvis › charts. Your files are only read, never changed.' },
    hiring: { nav: 'Hiring', icon: ic('<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0"/><path d="m16 11 2 2 4-4"/>'), title: 'Hiring', intro: 'CVs read on this PC and ranked by what the role needs, interviews filled in on your calendar, offer letters as Word files you check. Only skills and experience count; age, gender, religion, caste, family and looks never do. Nothing is sent to candidates.' },
    designs: { nav: 'Designer', icon: ic('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'), title: 'Designer', intro: 'Social images, YouTube thumbnails, banners and posters, drawn on this PC in your colours with your logo. Saved in Documents › Jarvis › designs and put on your clipboard. Nothing is posted.' },
    support: { nav: 'Support', icon: ic('<path d="M4 13a8 8 0 0 1 16 0"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19a3 3 0 0 1-3 3h-3"/>'), title: 'Customer support', intro: 'Client questions on WhatsApp and mail, answered from your notes in your style. Money, refunds, complaints and anything not in your notes come to you. Every answer waits for your OK.' },
    tasks: { nav: 'Tasks', icon: ic('<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>'), title: 'Tasks', intro: 'Your tasks across clients, with deadlines, kept on this PC. Jarvis tells you once a day what is late or due, and writes a weekly status page every Friday afternoon. Nothing is sent to anyone.' },
    leads: { nav: 'Leads', icon: ic('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/><path d="M11 8v6M8 11h6"/>'), title: 'Leads', intro: 'Sales leads from Astra Intelligence’s Lead Finder, kept on this PC. Jarvis chases them on WhatsApp through your follow-ups and tells you when one replies. Every message waits for your OK.' },
    projects: { nav: 'Projects', icon: ic('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'), title: 'Projects', intro: 'Your own code. Say “in astraconnect, add a dark mode switch”: Claude Code makes the change in a separate copy on a new branch, your tests run, and a pull request goes to GitHub only after your OK. Your own folder is never touched.' },
    invoices: { nav: 'Bills & GST', icon: ic('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6M9 16h3"/>'), title: 'Bills & GST', intro: 'Your bill, invoice and GST mails from every mailbox, in one sheet per month that opens in Excel. Jarvis only reads; nothing is paid or filed.' },
    homedevices: { nav: 'Home devices', icon: ic('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M9.5 15a3.5 3.5 0 0 1 5 0M8 12.5a6 6 0 0 1 8 0"/>'), title: 'Home devices', intro: 'Everything on your home Wi-Fi: TV, fridge, AC, plugs, cameras and phones, with the brand and how to connect each one. Only your own network; nothing is changed.' },
    guard: { nav: 'Cyber guard', icon: ic('<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>'), title: 'Cyber guard', intro: 'Jarvis keeps an eye on your own PC, domains, servers and email addresses, and tells you only when something needs you. He fixes things only after your OK.' },
    scenes: { nav: 'Scenes & alerts', icon: ic('<path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/><circle cx="12" cy="12" r="4"/>'), title: 'Scenes & alerts', intro: 'One sentence runs a set of home actions (“good night”, “I’m home”, “leaving”), and Jarvis warns you the moment something is wrong at home. All through your Home Assistant.' },
    likeme: { nav: 'Like me', icon: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/><path d="M17 4.5l1.5 1.5L21 3.5"/>'), title: 'Like me', intro: 'How you think, write and decide, so Jarvis works the way you would. All of it stays on this PC. Anything that sends, pays or deletes still waits for your yes.' },
    files: { nav: 'Files', icon: ic('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'), title: 'Files', intro: 'Jarvis finds, opens, renames and sorts your files and downloads. Every change can be undone, and nothing is deleted without your OK.' },
    social: { nav: 'Social', icon: ic('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10 9.5 4.5 2.5-4.5 2.5z"/>'), title: 'Social', intro: 'Your YouTube channel and Facebook Page: how they are doing, comments waiting for an answer, scheduled posts and a content calendar. Every reply and post waits for your OK.' },
    hermes: { nav: 'Hermes', icon: ic('<path d="M12 3v18M7 7l5-4 5 4M5 12h14M8 21h8"/>'), title: 'Hermes', intro: 'Jarvis’s back office: memory across days, routines like a morning briefing, phone messages and the smart home. Jarvis stays the face and voice.' },
    memory: { nav: 'Memory', icon: ic('<path d="M4 6h16M4 12h16M4 18h10"/>'), title: 'Memory', intro: 'What Jarvis remembers about you. Remove anything you like.' }
  };

  // ---- controls
  const row = (title, desc, control, id = '') => `<div class="srow"${id ? ` id="r-${id}"` : ''}><div class="stext"><div class="stitle">${title}</div>${desc ? `<div class="sdesc">${desc}</div>` : ''}</div><div class="sctl">${control}</div></div>`;
  const toggle = k => `<button class="sw ${C.cfg[k] ? 'on' : ''}" role="switch" aria-checked="${Boolean(C.cfg[k])}" data-k="${k}"><i></i></button>`;
  // A model list for one brain: shows the saved choice now, filled from the service's live list once it answers.
  const MODEL_KEY = { groq: 'groqModel', openrouter: 'openrouterModel', codex: 'codexModel' };
  const modelSelect = b => { const k = MODEL_KEY[b], cur = String(C.cfg[k] || ''); return `<select class="f sel" data-k="${k}" data-models="${b}"><option value="" ${cur ? '' : 'selected'}>Auto</option>${cur ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : ''}</select>`; };
  // Long lists (OpenRouter has hundreds) get a search box; a list that can't load says why under the box, not in a tooltip.
  async function fillModels(main) {
    for (const sel of main.querySelectorAll('select[data-models]')) {
      const box = sel.parentElement;
      const note = t => { let n = box.querySelector('.model-note'); if (!n) { n = document.createElement('div'); n.className = 'hint model-note'; box.appendChild(n); } n.textContent = t; };
      let list; try { list = await call('brainModels', { brain: sel.dataset.models }); } catch (e) { note(e.message); continue; }
      if (!sel.isConnected || !Array.isArray(list) || !list.length) continue;
      const cur = sel.value;
      if (cur && !list.some(m => m.id === cur)) list.push({ id: cur, label: cur + ' (saved)' });
      const opts = q => list.filter(m => !q || m.id === sel.value || (m.id + ' ' + m.label).toLowerCase().includes(q)).map(m => `<option value="${esc(m.id)}" ${m.id === sel.value ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
      sel.innerHTML = opts('');
      const free = list.filter(m => m.free).length, paid = list.filter(m => m.free === false).length;
      if (list.length > 25 && !box.querySelector('.model-find')) {
        const find = document.createElement('input');
        find.className = 'f txt model-find'; find.placeholder = `Search ${list.length - 1} models`;
        find.oninput = () => { sel.innerHTML = opts(find.value.trim().toLowerCase()); };
        box.insertBefore(find, sel);
      }
      if (sel.dataset.models === 'openrouter') note(`${free} free, ${paid} paid.${C.has.openrouterApiKey ? '' : ' Add your OpenRouter key below to use them.'}`);
    }
  }
  const select = (k, opts) => `<select class="f sel" data-k="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(C.cfg[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const text = (k, ph = '') => `<input class="f txt" data-k="${k}" value="${esc(C.cfg[k])}" placeholder="${esc(ph)}">`;
  const key = (k, help, ph = 'Paste key') => `<div class="keybox"><input class="f txt" type="password" data-key="${k}" placeholder="${C.has[k] ? 'Saved •••••••• (paste to replace)' : ph}" autocomplete="off">${C.has[k] ? `<button class="ghost" data-clear="${k}">Remove</button>` : ''}${help ? `<a data-help="${help}">Get a key ↗</a>` : ''}</div>`;
  const group = (title, rows) => `<section class="sgroup">${title ? `<h3>${title}</h3>` : ''}<div class="scard">${rows.join('')}</div></section>`;
  const status = (ok, t) => `<span class="pill ${ok ? 'ok' : 'bad'}"><i></i>${esc(t)}</span>`;

  function body(v) {
    const c = C.cfg;
    if (v === 'general') return [
      group('', [
        row('His name', 'What you call him to wake him up, for example Jarvis or Raghav. Pick a name with two or more syllables.', text('wakeName', 'Jarvis')),
        row('What Jarvis calls you', 'Used when he greets you and answers.', text('name', 'sir')),
        row('Your name, for reports', 'Website security reports (“check the security of acme.in”) say they were prepared by you.', text('reportFrom', 'Vijay')),
        row('Your company, for reports', '', text('reportCompany', 'Astranova')),
        row('Start with Windows', C.packaged ? 'Jarvis is there as soon as you sign in.' : 'Available in the installed app.', `<button class="sw ${C.startWithWindows ? 'on' : ''}" role="switch" aria-checked="${C.startWithWindows}" data-k="startWithWindows" ${C.packaged ? '' : 'disabled'}><i></i></button>`)
      ]),
      group('Ways to wake him', [
        row('Say “Jarvis”', C.has.groqApiKey && c.smartWake !== false && !['openai', 'windows'].includes(c.transcription)
          ? 'Hears his name in any accent, and “Hey Jarvis, open the camera” works in one go. Short bits of speech near the PC go to Groq to check for his name; silence is never sent and nothing is kept.'
          : 'Uses Windows’ built-in recognizer (offline), which often misses an Indian accent. Add a free Groq key in Hearing for much better results.', toggle('wakeWord')),
        row('Accurate name detection', C.has.groqApiKey ? 'Checks speech for his name with Whisper (free with Groq). If Groq stops answering, Windows listens until it’s back. Off: Windows only, offline.' : 'Needs a free Groq key (Settings › Hearing). Until then Windows listens, offline.', toggle('smartWake')),
        row('Double clap', 'Two sharp claps.', toggle('clap')),
        row('Clap sensitivity', 'Higher hears softer claps but may trigger on other sounds.', `<div class="range"><input type="range" min="0.3" max="0.8" step="0.05" data-k="clapSensitivity" value="${c.clapSensitivity}"><output>${c.clapSensitivity}</output></div>`),
        row('Keyboard shortcut', 'For example Control+Space or Alt+J.', text('hotkey', 'Control+Space')),
        row('Click', 'Double-click his face and talk. A single click opens the panel.', '')
      ]),
      group('Updates', [
        row(`Jarvis ${esc(C.version)}`, !C.packaged ? 'You are running a folder copy, which can’t update itself. Install Jarvis from the installer to get updates.'
          : C.updates && C.updates.source ? `Updates download by themselves (signed in through ${esc(C.updates.source)}) and install when you’re not busy. Or say “Jarvis, update yourself”.`
          : `<span style="color:var(--am)">Updates are blocked: ${esc((C.updates && C.updates.lastError) || 'no GitHub sign-in yet.')}</span> <a data-go="github">Add your GitHub account</a>`,
          `<button data-do="checkUpdates" ${C.packaged ? '' : 'disabled'}>Check now</button>`)
      ]),
      group('Files', [
        row('Notes and meeting notes', 'Saved in Documents › Jarvis.', `<div class="btns"><button data-open="notes">Notes</button><button data-open="meetings">Meetings</button></div>`),
        row('Advanced', 'The raw settings file and logs, for troubleshooting.', `<div class="btns"><button data-open="folder">Logs folder</button><button data-open="config">config.json</button></div>`)
      ])
    ].join('');

    if (v === 'voices') {
      const V = C.voices || { list: [] };
      const roleName = r => r === 'owner' ? 'You (owner)' : 'Approved';
      return [
        `<div class="hero ${V.list.length ? 'good' : 'warn'}"><div><b>${V.list.length ? `Jarvis knows ${V.list.length} voice${V.list.length > 1 ? 's' : ''}` : 'Jarvis answers anyone right now'}</b><p>${V.list.length
          ? 'Other voices, the TV and the dog are ignored. Only the owner’s voice can say “yes” to risky actions.'
          : 'Add your voice first (about 20 seconds). Then add Janu, the children or anyone you approve.'}</p></div></div>`,
        group('Voices', [
          ...(V.list.length ? V.list.map(x => row(esc(x.name), `${roleName(x.role)} · added ${esc(String(x.added || '').slice(0, 10))}`, `<button class="ghost" data-voice-remove="${esc(x.name)}">Remove</button>`)) : [row('No voices yet', 'Add yours below.', '')]),
          row('Only answer these voices', 'Off: anyone can talk to Jarvis again.', `<button class="sw ${C.cfg.voiceLock !== false ? 'on' : ''}" role="switch" aria-checked="${C.cfg.voiceLock !== false}" data-k="voiceLock"><i></i></button>`)
        ]),
        group('Add a voice', [
          row('Name', 'What Jarvis calls them, for example Vijay, Janu or Arjun.', '<input class="f txt" id="voice-name" placeholder="Name" maxlength="40">'),
          row('Who is this', 'Only the owner can approve risky actions by voice.', `<select class="f" id="voice-role"><option value="${V.list.some(x => x.role === 'owner') ? 'approved' : 'owner'}">${V.list.some(x => x.role === 'owner') ? 'Family or approved person' : 'Me (owner)'}</option>${V.list.some(x => x.role === 'owner') ? '<option value="owner">Owner (replaces the current owner)</option>' : '<option value="approved">Family or approved person</option>'}</select>`),
          row('Record', 'Press Record and read the three sentences out loud in a normal voice. The first time, Jarvis downloads its 29 MB voice model.', '<button class="primary" id="voice-rec">Record</button><div id="voice-say" class="hint"></div>')
        ]),
        // Faces (#7): who is at the PC, so Jarvis says your updates only to you and greets family by name.
        group('Faces', [
          ...((C.faces || []).length ? C.faces.map(x => row(esc(x.name), `${x.role === 'owner' ? 'You (owner)' : 'Family'} · added ${esc(String(x.added || '').slice(0, 10))}`, `<button class="ghost" data-face-remove="${esc(x.name)}">Remove</button>`)) : [row('No faces yet', 'Add yours first, then family. Works with “Watch for me” on (Privacy & calls).', '')])
        ]),
        group('Add a face', [
          row('Name', 'Add someone only with their OK. Face prints stay on this PC, encrypted, and are never uploaded.', '<input class="f txt" id="face-name" placeholder="Name" maxlength="40">'),
          row('Who is this', 'Your own updates and messages are only said when your face is there.', `<select class="f" id="face-role"><option value="${(C.faces || []).some(x => x.role === 'owner') ? 'family' : 'owner'}">${(C.faces || []).some(x => x.role === 'owner') ? 'Family' : 'Me (owner)'}</option>${(C.faces || []).some(x => x.role === 'owner') ? '<option value="owner">Me (owner)</option>' : '<option value="family">Family</option>'}</select>`),
          row('Add a face', 'Sit facing the camera, alone, in good light. Jarvis takes five pictures over five seconds. The first time he downloads two free face models (37 MB).', '<button class="primary" id="face-add">Add a face</button><div id="face-say" class="hint"></div>')
        ])
      ];
    }
    if (v === 'hearing') {
      const whisper = (C.has.groqApiKey || C.has.openaiApiKey) && c.transcription !== 'windows';
      return [
        `<div class="hero ${whisper ? 'good' : 'warn'}"><div><b>${whisper ? 'Jarvis hears you with Whisper' : 'Jarvis is using the basic Windows recognizer'}</b><p>${whisper
          ? 'Accurate with Indian English, Telugu, Hindi and mixed speech.'
          : 'It often misses words, cuts you off mid-sentence and doesn’t know Telugu or Hindi. A free Groq key fixes this: it switches Jarvis to Whisper large-v3, which handles Indian accents and mixed languages well. Groq’s free tier is plenty for personal use.'}</p></div>${whisper ? '' : '<button class="primary" data-help="groq">Get a free Groq key ↗</button>'}</div>`,
        group('Microphone', [
          row('Listen with', 'Pick the microphone Jarvis should use, for example the laptop’s built-in one. If it can’t be opened he tries the others.', `<select class="f sel" id="mic-pick"><option value="">Windows default</option></select>`, 'mic'),
          row('Test', 'Talk for a few seconds: the bar should move.', `<div class="btns"><div class="meter" id="mic-meter" style="width:140px;height:8px;border-radius:4px;background:rgba(127,140,160,.25);overflow:hidden;align-self:center"><i style="display:block;height:100%;width:0;background:var(--cy);transition:width .08s"></i></div><button data-mictest>Test</button></div>`),
          row('Windows switches', 'If no microphone shows here, turn on “Let desktop apps access your microphone”. Without a Groq or OpenAI key, Windows’ default microphone is used.', `<div class="btns"><button data-micset="privacy">Microphone privacy ↗</button><button data-micset="sound">Sound settings ↗</button></div>`)
        ]),
        group('Speech to text', [
          row('Groq key <span class="tag cy">free · recommended</span>', 'Sign in at console.groq.com › API Keys › Create, then paste it here.', key('groqApiKey', 'groq')),
          row('OpenAI key', 'Optional. Used if there’s no Groq key. Also enables the OpenAI voice.', key('openaiApiKey', 'openai')),
          row('Hear on this PC', (C.localHearing && C.localHearing.ready)
            ? 'Ready. Wake checks are heard here (no Groq quota used), and if Groq or OpenAI stop answering, he still hears you. Nothing leaves the PC. English only.'
            : C.packaged ? `Downloads a 490 MB speech model once, in the background${C.localHearing && C.localHearing.error ? ` (last try: ${esc(C.localHearing.error)})` : ''}. Then he hears you even without the internet or Groq. English only.` : 'Available in the installed app.', toggle('localHearing')),
          row('Use', '', select('transcription', [['auto', 'Best available'], ['local', 'This PC first (offline)'], ['groq', 'Groq Whisper'], ['openai', 'OpenAI Whisper'], ['windows', 'Windows only (offline)']])),
          row('Language you speak', 'Auto checks each sentence: English stays English, Telugu and Hindi are kept in their own script. Never translated.', select('language', [['auto', 'Auto-detect'], ['en', 'English'], ['te', 'Telugu'], ['hi', 'Hindi']]))
        ])
      ].join('');
    }

    if (v === 'voice') {
      // Male or female applies to every voice; the speaker lists only offer voices of that gender.
      const female = c.voiceGender === 'female';
      const cap = n => n.charAt(0).toUpperCase() + n.slice(1);
      const sarvam = female ? ['ishita', 'priya', 'kavya', 'shreya', 'neha', 'ritu', 'pooja', 'simran', 'tanya', 'shruti'] : ['shubh', 'aditya', 'rahul', 'rohan', 'kabir', 'amit', 'varun', 'anand', 'vijay', 'mohit'];
      const openai = female ? [['nova', 'Nova'], ['shimmer', 'Shimmer'], ['coral', 'Coral'], ['sage', 'Sage']] : [['onyx', 'Onyx (deep)'], ['ash', 'Ash'], ['echo', 'Echo'], ['fable', 'Fable (British)']];
      return [
        group('', [
          row('Speak replies', 'Off: replies only appear on screen.', toggle('speakReplies')),
          row('Show conversation', 'Off: only his face, plus a card when he needs your OK (and reminders). What you said, his replies and his steps stay off screen; he just does it and tells you. On: they appear beside the face and in the panel.', toggle('showCards')),
          row('Keep the conversation going', 'After he answers, he listens a few seconds for your reply, so you don’t have to say “Jarvis” again.', toggle('followUp')),
          row('Interrupt him by talking', 'While he speaks, just start talking: he stops and listens. Works best with a natural voice or headphones.', toggle('interruptByVoice')),
          row('Male or female voice', 'Used by every voice below, including the free Windows voice.', `<div class="btns">${select('voiceGender', [['male', 'Male'], ['female', 'Female']])}<button data-preview>Preview</button></div>`, 'gender'),
          row('Voice', 'Auto picks the best voice you have a key for, otherwise the Windows voice.', select('voiceProvider', [['auto', 'Auto'], ['sarvam', 'Sarvam (Indian voices)'], ['elevenlabs', 'ElevenLabs'], ['openai', 'OpenAI'], ['windows', 'Windows voice (free)']])),
          row('Speaks in', 'Auto answers in the language you spoke.', select('voiceLanguage', [['auto', 'Auto'], ['en-IN', 'English (India)'], ['te-IN', 'Telugu'], ['hi-IN', 'Hindi']]))
        ]),
        group('Sarvam: natural Indian English, Telugu and Hindi', [
          row('Sarvam key', 'Free credits to start, then very low cost.', key('sarvamApiKey', 'sarvam')),
          row('Speaker', '', select('sarvamSpeaker', [['', `${cap(sarvam[0])} (default)`], ...sarvam.slice(1).map(n => [n, cap(n)])]))
        ]),
        group('ElevenLabs: the most lifelike English', [
          row('ElevenLabs key', 'Free tier covers light use.', key('elevenlabsApiKey', 'elevenlabs')),
          row('Voice ID', `Leave empty for ${female ? '“Alice”, a clear British woman' : '“George”, a calm British butler'}. Your own voice ID is used as it is.`, text('elevenlabsVoiceId', female ? 'Xb7hH8MSUJpSbSDYk0k2' : 'JBFqnCBsd6RMkjVDRZzb'))
        ]),
        group('OpenAI voice', [
          row('Voice', 'Uses the OpenAI key from Hearing.', select('openaiVoice', [['', `${openai[0][1]} (default)`], ...openai.slice(1)]))
        ])
      ].join('');
    }

    if (v === 'brain') return [
      (() => { const free = C.has.groqApiKey || C.has.openrouterApiKey; const ok = c.brain === 'claude-code' ? C.brainReady : c.brain === 'groq' ? C.has.groqApiKey : c.brain === 'openrouter' ? C.has.openrouterApiKey : true;
        return `<div class="hero ${ok ? 'good' : 'warn'}"><div><b>${ok ? 'Brain connected' : 'Brain not connected yet'}</b><p>${c.brain !== 'claude-code' ? (ok ? 'Ready.' : 'Add the key below.') : ok ? `Jarvis thinks with your Claude plan through Claude Code.${free ? ' A free brain stands by if it ever stops answering.' : ''}` : `Connect Claude Code to your Claude plan (about two minutes)${free ? '. Until then Jarvis uses your free brain.' : ', or add a free Groq key below to talk right away.'}`}</p></div>${c.brain === 'claude-code' && !ok ? '<button class="primary" data-do="connectBrain">Connect brain</button>' : ''}</div>`; })(),
      group('', [
        row('Think with', 'If Claude Code isn’t answering, Jarvis switches to a free brain below by himself.', select('brain', [['claude-code', 'Claude Code (your Claude plan)'], ['groq', 'Groq (free, very fast)'], ['openrouter', 'OpenRouter free models'], ['codex', 'Codex (your ChatGPT plan)'], ['api', 'Anthropic API key (pay per use)']])),
        row('Fast replies', 'Keeps a quick model ready so Jarvis starts talking in about a second.', toggle('fastBrain')),
        // The model follows the brain: Claude's for Claude, each service's own list for the others (stored per brain).
        ...(['claude-code', 'api'].includes(c.brain) ? [
          row('Quick model', 'For everyday commands.', select('liveModel', [['haiku', 'Haiku (fastest)'], ['sonnet', 'Sonnet (smarter)']])),
          row('Deep model', 'For bigger jobs, notes and vision.', select('claudeModel', [['sonnet', 'Sonnet'], ['opus', 'Opus (smartest, slower)'], ['haiku', 'Haiku']]))
        ] : c.brain === 'codex' ? [
          row('Model', 'Codex takes about 20 seconds per answer, so Jarvis is slower with it. Auto uses Codex’s default.', modelSelect('codex'))
        ] : [
          row('Model', c.brain === 'openrouter' ? 'Free models first. A paid model is used only if you pick one here.' : 'Groq’s models are free on its free plan. Auto picks the best one today.', modelSelect(c.brain))
        ])
      ]),
      c.brain === 'api' ? group('Anthropic API', [row('API key', '', key('anthropicApiKey', 'anthropic'))]) : '',
      group('Free brains', [
        row('Groq key <span class="tag cy">free</span>', 'The same key also gives Jarvis good hearing. Answers in under a second.', key('groqApiKey', 'groq')),
        ...(c.brain !== 'groq' ? [row('Groq model', 'Used when Groq stands in. Auto picks the best model Groq offers today.', modelSelect('groq'))] : []),
        row('OpenRouter key <span class="tag cy">free models</span>', 'Jarvis picks the best free model OpenRouter offers today.', key('openrouterApiKey', 'openrouter')),
        ...(c.brain !== 'openrouter' ? [row('OpenRouter model', 'Used when OpenRouter stands in. Auto picks the best free model.', modelSelect('openrouter'))] : [])
      ]),
      group('Brain on this PC <span class="tag cy">offline backup</span>', [
        row('Use it when everything else fails', 'Needs Ollama, Magnitude or LM Studio running on this PC with a small model (for example qwen3.5:2b). It only talks: it can’t do things on the PC. Nothing leaves this PC.', toggle('localBrain')),
        ...(c.localBrain ? [
          row('Address', 'Ollama: http://127.0.0.1:11434/v1. Magnitude and LM Studio show theirs.', text('localBrainUrl', 'http://127.0.0.1:11434/v1')),
          row('Model', 'The model name as your app shows it.', text('localBrainModel', 'qwen3.5:2b')),
          row('Check it', 'Asks it one short question and times the answer.', `<div class="btns"><button data-do="localBrainTest">Test</button></div>`)
        ] : [])
      ]),
      group('Your phone <span class="tag cy">Telegram</span>', [
        row('Bot token', 'In Telegram, message @BotFather, send /newbot, and paste the token it gives you. Only your own chat can talk to Jarvis; risky steps ask you there first. Replies come as text only: nothing is said or shown at the PC.', key('telegramToken', '', 'Paste bot token')),
        ...(C.has.telegramToken ? [
          row('Pairing', C.telegram && C.telegram.paired ? 'Paired with your Telegram chat.' : `Open your bot in Telegram and send: <b>/start ${esc((C.telegram && C.telegram.code) || '')}</b>`,
            `<div class="btns"><button data-do="telegramTest">Test</button>${C.telegram && C.telegram.paired ? '<button data-do="telegramUnpair">Unpair</button>' : ''}</div>`),
          row('On', 'Turn off to stop answering Telegram for now.', toggle('telegram'))
        ] : [])
      ]),
      group('Conversation', [row('Fresh start', `Start a new conversation (${C.history} lines now). He still remembers it.`, `<button data-do="clearHistory">Clear conversation</button>`),
        row('Everything you two said', `${(C.life || {}).lines || 0} lines over ${(C.life || {}).days || 0} days, kept on this PC, encrypted. Or say “forget what I said about …”.`, `<button class="ghost" data-do="clearLife">Forget all conversations</button>`)])
    ].join('');

    if (v === 'privacy') return [
      group('Cloud AI', [
        row('Hide secrets from cloud AI', 'OTPs, card and Aadhaar numbers, passwords and API keys in your messages are hidden before anything goes to Claude, Groq or OpenRouter. The AI sees “[OTP hidden]”, so it can tell you an OTP came, not what it is.', toggle('redactSecrets'))
      ]),
      group('Asking first', [
        row('Check before risky steps', 'What you order yourself is just done. He checks money, passwords, commands that change the PC, and steps that were not your order.', toggle('askBeforeRisky')),
        row('Approve by voice', 'Jarvis asks out loud; say “yes”, “haan” or “avunu”. Tapping always works.', toggle('voiceApprove')),
        row('Working in apps: ask before every step', 'When you ask for one thing in an app (“set the GST rate to 18 in Tally”), each click or keystroke waits for your OK. Off: only steps that save, send, delete or close ask. Tasks you hand over (“work on it”) ask once, then only before sending, paying or deleting.', toggle('screenAskEach')),
        row('Say each step out loud', 'While he works on your screen he says what he is doing. By voice: “work quietly” or “say each step”.', toggle('narrateSteps')),
        `<div class="srow col"><div class="stext"><div class="stitle">Jarvis may do these without asking</div><div class="sdesc">Your trust rules, one per line: what, a colon, then where. Paying, deleting, unlocking, commands and pull requests always ask.</div></div><textarea class="f" rows="3" style="min-height:66px" data-k="trustRules" placeholder="notify_reply: Marketing group&#10;email_reply: ravi@astranovain.com">${esc(c.trustRules || '')}</textarea></div>`
      ]),
      group('Camera', [
        row('Camera', 'Only when you ask him to look: one photo, then off.', toggle('camera')),
        row('Watch for me', 'Keeps the camera on to notice when you sit down or leave. Nothing leaves this PC.', toggle('presence')),
        row('Greet me when I’m back', 'After 10 minutes or more away.', toggle('greetOnReturn')),
        row('Speak up in a video chat', 'He sees you like a colleague beside you and says so when someone else comes into view or you hold something up. Off: he only answers. Video stays on this PC.', toggle('sceneTalk'))
      ]),
      group('Calls', [
        row('Notice calls', 'Sees when WhatsApp, Zoom, Teams or Meet is using the mic.', toggle('detectCalls')),
        row('Stay quiet on calls', 'Replies show on screen instead of being spoken.', toggle('quietOnCalls')),
        row('Offer to take notes', 'Asks once when a call starts.', toggle('offerNotesOnCalls')),
        row('Hear the other people', 'Records call audio from the speakers for the notes.', toggle('captureCallAudio'))
      ])
    ].join('');

    if (v === 'notifications') return group('', [
      row('Watch notifications', 'Reads the Windows notifications of the apps below. Windows may ask once to allow it.', toggle('notifications')),
      row('Say them out loud', 'Off: a card only. He stays quiet on calls, in meetings and while you talk.', toggle('speakNotifications')),
      row('Apps to watch', 'Comma-separated, for example WhatsApp, Teams, Outlook. Type “all” for every app.', text('notifyApps', 'WhatsApp, Teams, Outlook, Mail, Phone Link')),
      row('Replying', 'Say “reply to that saying I’m on my way”. You see the reply and say yes or tap Allow before it goes. WhatsApp goes through Hermes when it’s running; otherwise a draft opens.', '')
    ]);
    if (v === 'radar') return group('', [
      row('Radar', `Checks every ${c.radar.everyMinutes} minutes.`, `<button class="sw ${c.radar.enabled ? 'on' : ''}" role="switch" aria-checked="${c.radar.enabled}" data-radar="enabled"><i></i></button>`),
      row('How often', 'Minutes between checks.', `<input class="f txt num" type="number" min="15" step="15" data-radar="everyMinutes" value="${c.radar.everyMinutes}">`),
      `<div class="srow col"><div class="stext"><div class="stitle">What to watch</div><div class="sdesc">One per line: markets, competitors, topics, places.</div></div><textarea class="f" data-radar="watch" rows="6">${esc(c.radar.watch.join('\n'))}</textarea></div>`
    ]);

    if (v === 'calendar') return [
      group('', [
        row('Your calendar', `In Google Calendar: <a data-help="gcal">Settings ↗</a> › your calendar › Integrate calendar › <b>Secret address in iCal format</b>. Copy it and paste it here once. It stays on this PC, never shown again.`, key('calendarIcsUrl', '', 'Paste the address')),
        row('Check it', 'Reads the next seven days.', `<div class="btns"><button data-do="calendarTest">Test</button></div>`)
      ]),
      group('Before meetings', [
        row('Warn me before', 'Minutes before a meeting starts. A card and a short spoken line; with a Meet, Zoom or Teams link, say “join the call”. 0 turns it off.', `<input class="f txt num" type="number" min="0" max="60" step="1" data-k="meetingWarnMinutes" value="${esc(c.meetingWarnMinutes ?? 10)}">`)
      ]),
      group('Morning briefing', [
        row('Morning briefing', 'Once a day, the first time he sees you after the time below (before noon): your day, plus Hermes’s reminders when Hermes is on. Say “brief me” any time.', toggle('morningBriefing')),
        row('From', 'Your time, for example 08:30.', text('briefingTime', '08:30'))
      ]),
      group('Booking', [
        row('“Book a call with Ravi tomorrow at 3”', 'Opens Google Calendar with the event filled in. You press Save, and Google asks you before any invite goes out.', status(true, 'Asks you'))
      ])
    ].join('');

    if (v === 'homedevices') {
      const H = C.home || { list: [], at: 0 };
      const when = H.at ? new Date(H.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      return [
        group('', [row('Look around my Wi-Fi', H.at ? `Last looked ${esc(when)}: ${H.list.length} devices.` : 'Takes about half a minute. Or say “what devices are on my Wi-Fi?”', '<button data-home-scan>Scan now</button>')]),
        `<div id="home-list" data-count="${H.list.length}">` + (H.list.length ? group('On your Wi-Fi', H.list.map(d => row(esc(d.name || d.brand || d.kind) + ` <span style="opacity:.6">· ${esc(d.ip)}</span>`, esc([d.kind, d.brand && d.brand !== d.name ? d.brand : '', d.model].filter(Boolean).join(' · ')) + (d.how ? '<br>' + esc(d.how) : ''), d.ha && H.ha ? `<button class="ghost" data-home-add="${esc(d.ha)}">Connect</button>` : ''))) : '') + '</div>'
      ].join('');
    }
    if (v === 'guard') {
      const R = C.guardResult;
      const col = { high: 'bad', medium: 'bad', low: 'ok', info: 'ok' };
      return [
        group('Check', [
          row('Every day', 'Once a day while you’re at the PC. You hear about it only when something is urgent. Say “run a security check” any time.', toggle('guardDaily')),
          row('Check now', R ? esc(R.said) : 'This PC, your domains, your servers and your email addresses.', '<button data-guard-check>Check now</button>')
        ]),
        R && R.findings.length ? `<div id="guard-findings" data-count="${R.findings.length}">` + group('What I found', R.findings.map(f => row(esc(f.title), esc([f.area, f.fix].filter(Boolean).join(' · ')), f.action ? `<button class="ghost" data-guard-fix="${esc(f.action)}">Fix</button>` : status(col[f.severity] === 'ok', f.severity === 'high' ? 'Urgent' : f.severity === 'medium' ? 'Soon' : 'Note')))) + '</div>' : '<div id="guard-findings" data-count="0"></div>',
        group('Your own things', [
          row('Your domains', 'Certificate and domain expiry. One per line or separated by commas, like astranova.in, rankpulse.io. Hostinger domains in Accounts are checked for renewal too.', `<textarea class="f" rows="2" style="min-height:52px" data-k="guardDomains" placeholder="astranova.in, rankpulse.io">${esc(c.guardDomains || '')}</textarea>`),
          row('Your servers', 'Only servers you own. Jarvis checks whether risky doors (databases, Remote Desktop, FTP) are open to the whole internet.', `<textarea class="f" rows="2" style="min-height:52px" data-k="guardServers" placeholder="203.0.113.5, vps.astranova.in">${esc(c.guardServers || '')}</textarea>`),
          row('Leaked passwords', 'Checks the email addresses in Accounts against known data leaks with your own Have I Been Pwned key (about $4 a month). Kept on this PC.', key('hibpApiKey', 'hibp'))
        ])
      ].join('');
    }
    if (v === 'scenes') {
      return [
        group('Scenes', [
          `<div class="srow col"><div class="stext"><div class="stitle">Your scenes</div><div class="sdesc">One per line: the name, a colon, then the steps. Say “good night” and he does them all. Your own Home Assistant scenes and scripts work by name too. Locks in a scene still ask first.</div></div><textarea class="f" rows="5" style="min-height:110px" data-k="scenes" placeholder="good night: living room lights off, bedroom fan on, lock front door">${esc(c.scenes || '')}</textarea></div>`
        ]),
        group('Alerts', [
          row('Warn me right away', 'A door or window opening at night (10 pm to 6 am), gas, smoke, carbon monoxide or a water leak, the doorbell, and the water tank running low. Danger is always said out loud.', toggle('homeWatch')),
          row('Water tank low at', 'Percent, for a tank level sensor in Home Assistant.', `<input class="f txt num" type="number" min="5" max="90" step="5" data-k="tankLow" value="${esc(c.tankLow ?? 20)}">`)
        ]),
        group('Cameras', [
          row('“Show the front door camera”', 'A still from your Home Assistant camera opens on the PC. “Who is at the door?” also says who he sees.', status(Boolean(C.has.homeAssistantToken && c.homeAssistantUrl), C.has.homeAssistantToken && c.homeAssistantUrl ? 'Home Assistant connected' : 'Add Home Assistant in Hermes'))
        ])
      ].join('');
    }
    if (v === 'likeme') {
      const T = C.twin || { about: '', style: '', samples: 0, decisions: 0 };
      const area = (k, rows, ph, val) => `<textarea class="f" rows="${rows}" style="min-height:${rows * 22}px" data-twin="${k}" placeholder="${esc(ph)}">${esc(val || '')}</textarea>`;
      return [
        group('About you', [
          `<div class="srow col"><div class="stext"><div class="stitle">Who you are and what matters</div><div class="sdesc">Your work, your company and products, the people who matter and why, your hours, what comes first. Jarvis thinks with this. Or just tell him: “Jarvis, remember I never take calls before 10.”</div></div>${area('about', 6, 'Co-founder and CTO of Astranova, Hyderabad. Products: RankPulse, Astra Connect, BoundNext, IntellHR. Customers first, then investors. No calls before 10.', T.about)}</div>`
        ]),
        group('How you write', [
          `<div class="srow col"><div class="stext"><div class="stitle">Your style</div><div class="sdesc">Every draft, email, reply, follow-up and post is written like this. Jarvis learns it from your sent mail; you can change it here.</div></div>${area('style', 5, '- Starts with “Hi Ravi,” and signs off “Thanks, Vijay”\n- Short, friendly, straight to the point', T.style)}</div>`,
          `<div class="srow col"><div class="stext"><div class="stitle">Teach him with your own messages</div><div class="sdesc">Paste a few messages you wrote (WhatsApp, email), separated by a blank line. ${T.samples ? `${T.samples} saved so far.` : 'None saved yet.'}</div></div>${area('samples', 4, 'Paste your messages here', '')}<div class="btns" style="margin-top:8px"><button data-twin-add>Save messages</button><button class="ghost" data-twin-learn>Learn my style</button></div></div>`
        ]),
        `<div id="twin-choices" data-count="${T.decisions}">` + group('Your choices', [
          row('What you said yes or no to', T.decisions ? `${T.decisions} choices remembered. When something similar comes up, the card shows what you chose before, like “You said yes the last 3 times.” He still waits for your answer.` : 'Each time you tap Allow or Skip, Jarvis remembers it, and next time shows what you chose before.', T.decisions ? '<button class="ghost" data-twin-forget>Forget my choices</button>' : ''),
          row('Talking to other people', 'On calls and in meetings Jarvis always says he is your assistant.', status(true, 'Always'))
        ]) + '</div>'
      ].join('');
    }
    if (v === 'files') {
      const F = C.files || { roots: [], history: [] };
      const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      return [
        group('Try saying', [
          row('“Find my GST invoice from last week”', 'Then “open the first one”, “rename it to March GST invoice”, or “move it to Invoices”.', ''),
          row('“Sort my downloads”', 'Loose files go into PDFs, Images, Documents and other folders. You see what will move first. Say “by month” for month folders.', status(true, 'Asks you')),
          row('“Delete D2”', 'Goes to the Recycle Bin, never straight away, and only after your OK.', status(true, 'Asks you'))
        ]),
        group('Where he looks', [
          row('Your folders', F.roots.length ? F.roots.map(esc).join('<br>') : 'Downloads, Desktop, Documents, Pictures, Videos and Music.', ''),
          `<div class="srow col"><div class="stext"><div class="stitle">Also look in</div><div class="sdesc">Other folders, one per line. Only your own folders; system folders are never touched.</div></div><textarea class="f" rows="2" style="min-height:64px" data-k="fileFolders" placeholder="D:\\Projects">${esc(C.cfg.fileFolders || '')}</textarea></div>`
        ]),
        `<div id="files-history" data-count="${F.history.length}">` + group('Recent changes', F.history.length
          ? F.history.map(h => row(esc(h.what), esc(when(h.at)), `<button class="ghost" data-files-undo="${esc(h.id)}">Undo</button>`))
          : [row('Nothing changed yet', 'Renames, moves and sorts show here, each with an Undo button.', '')]) + '</div>'
      ].join('');
    }
    if (v === 'followups') {
      const list = C.followups || [];
      const when = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      return [
        group('Add someone', [
          `<div class="srow col"><div class="stext"><div class="stitle">Who and when</div><div class="sdesc">Or just say “Jarvis, follow up with Ravi on Friday about the quote”. The number stays on this PC; without one, WhatsApp opens for you to pick the chat.</div></div>
            <div class="btns fu-form"><input class="f txt" data-fu="name" placeholder="Name"><input class="f txt" data-fu="phone" placeholder="WhatsApp number"><input class="f txt" data-fu="about" placeholder="About (the quote)"><input class="f txt" data-fu="when" placeholder="When (friday, in 3 days)"><button data-fu-add>Add</button></div></div>`
        ]),
        `<div id="fu-list" data-count="${list.length}">` + group(list.length ? `${list.length} open` : '', list.length
          ? list.map(f => row(esc(f.name) + (f.kind === 'client' ? ' · client' : ''), `${f.about ? 'About ' + esc(f.about) + ' · ' : ''}due ${esc(when(f.due))}${f.times ? ` · followed up ${f.times}×` : ''}${f.phone ? '' : ' · no number'}`, `<button class="ghost" data-fu-done="${esc(f.id)}">Done</button>`))
          : [row('Nobody on the list', 'Say “follow up with Suresh tomorrow about the site visit”, or add someone above.', '')]) + '</div>',
        group('How often', [
          row('Again after', 'Days between follow-ups when there’s no reply. A WhatsApp from them takes them off the list.', `<input class="f txt num" type="number" min="1" max="30" step="1" data-k="followupEveryDays" value="${esc(C.cfg.followupEveryDays ?? 3)}">`),
          row('At most', 'Follow-ups per person before Jarvis stops.', `<input class="f txt num" type="number" min="1" max="10" step="1" data-k="followupMaxTimes" value="${esc(C.cfg.followupMaxTimes ?? 3)}">`),
          row('Sending', 'Every message is shown and read out first. Through Hermes’s WhatsApp when Hermes runs; otherwise a WhatsApp draft opens and you press send.', status(true, 'Asks you'))
        ])
      ].join('');
    }

    if (v === 'copy') {
      const P = C.copy || { pieces: [] };
      const KIND = { post: 'Post', ad: 'Ad copy', brochure: 'Brochure', website: 'Website text', caption: 'Captions', tagline: 'Taglines', email: 'Marketing email', script: 'Video script' };
      const name = p => `${p.platform ? esc(p.platform.charAt(0).toUpperCase() + p.platform.slice(1)) + ' ' : ''}${esc(KIND[p.kind] || p.kind).toLowerCase()}`;
      return [
        group('Write something', [
          `<div class="srow col"><div class="stext"><div class="stitle">What and about what</div><div class="sdesc">Or say “write an Instagram post about our Diwali offer: 20% off website design”. Put in the facts (offer, price, dates); anything missing comes back as [price] to fill in.</div></div>
            <div class="btns fu-form"><select class="f sel" data-copy-kind>${Object.entries(KIND).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><input class="f txt" data-copy-platform placeholder="Instagram"><input class="f txt" data-copy-topic placeholder="Diwali offer: 20% off website design till 31 Oct"><button data-copy-write>Write</button></div></div>`,
          row('Your style and facts', 'Written in your style from Like me, with the facts in your Support notes.', '<div class="btns"><button class="ghost" data-go="likeme">Like me</button><button class="ghost" data-go="support">Support notes</button></div>')
        ]),
        `<div id="copy-list" data-count="${P.pieces.length}">` + group('Written lately', P.pieces.length
          ? P.pieces.map(p => row(`${esc(p.id)} · ${name(p)} · ${esc(p.topic)}`, esc(p.text).replace(/\n/g, '<br>'), `<div class="btns"><button data-copy-clip="${esc(p.id)}">Copy</button><button class="ghost" data-copy-open="${esc(p.id)}">Open</button><button class="ghost" data-copy-remove="${esc(p.id)}">Remove</button></div>`))
          : [row('Nothing yet', 'What you ask for shows here, newest first. Say “make P1 shorter” or “P1 in Telugu” for a new version, “post P1 on Facebook” to post it (asks first).', '')]) + '</div>'
      ].join('');
    }

    if (v === 'data') {
      const D = C.data || { current: null, charts: [] };
      return [
        group('Your sheet', [
          row(D.current ? esc(D.current.name) + (D.current.sheet ? ` · ${esc(D.current.sheet)}` : '') : 'No sheet open', D.current ? 'Questions below and by voice are answered from this sheet.' : 'Choose an Excel (.xlsx) or CSV file, or say “open my sales sheet”, “analyse D2”, “look at the GST sheet”.',
            `<div class="btns"><button data-data-pick>Choose a file</button>${D.current ? '<button class="ghost" data-data-summary>Overview</button>' : ''}</div>`),
          `<div class="srow col"><div class="stext"><div class="stitle">Or a file name or Google Sheet link</div><div class="sdesc">Words like “sales” find the newest sheet with that name in your folders. A Google Sheet must be shared with “anyone with the link”.</div></div>
            <div class="btns fu-form"><input class="f txt" data-data-file placeholder="sales, or https://docs.google.com/spreadsheets/…"><button data-data-open>Open</button></div></div>`
        ]),
        `<div id="data-ask" data-open="${D.current ? 1 : 0}">` + group('Ask', [
          `<div class="srow col"><div class="stext"><div class="stitle">Your question</div><div class="sdesc">“Total sales by client”, “which month was best”, “how many orders are unpaid”, “average order value in November”.</div></div>
            <div class="btns fu-form"><input class="f txt" data-data-q placeholder="Total amount by client" ${D.current ? '' : 'disabled'}><button data-data-ask ${D.current ? '' : 'disabled'}>Ask</button><button class="ghost" data-data-chart ${D.current ? '' : 'disabled'}>Chart</button></div></div>`,
          C.dataSaid ? row('Answer', `<span id="data-answer">${esc(C.dataSaid)}</span>`, '') : ''
        ].filter(Boolean)) + '</div>',
        `<div id="chart-list" data-count="${D.charts.length}">` + group('Charts', D.charts.length
          ? D.charts.map(c => row(`${esc(c.id)} · ${esc(c.title)}`, '', `<div class="btns"><button data-chart-open="${esc(c.id)}">Open</button><button class="ghost" data-chart-remove="${esc(c.id)}">Remove</button></div>`))
          : [row('No charts yet', 'Say “chart sales by month” or press Chart.', '')]) + '</div>'
      ].join('');
    }

    if (v === 'hiring') {
      const H = C.hiring || { roles: [], candidates: [], cvDir: '' };
      const ST = { new: 'New', shortlisted: 'Shortlisted', interview: 'Interview booked', offer: 'Offer written', rejected: 'Not going ahead', hired: 'Hired' };
      return [
        group('Roles you are hiring for', [
          ...H.roles.map(r => row(esc(r.title), `${r.must.length ? 'Must have: ' + esc(r.must.join(', ')) : 'No must-haves'}${r.nice.length ? ' · Nice: ' + esc(r.nice.join(', ')) : ''}${r.years ? ` · ${esc(r.years)}+ years` : ''}`,
            `<div class="btns"><button data-hire-screen="${esc(r.title)}">Screen CVs</button><button class="ghost" data-hire-role-remove="${esc(r.title)}">Remove</button></div>`)),
          `<div class="srow col"><div class="stext"><div class="stitle">Add a role</div><div class="sdesc">Or say “we're hiring an SEO executive: must know Ahrefs and Google Analytics, 2 years”. Skills are matched word for word in each CV, so the score is the same every time.</div></div>
            <div class="btns fu-form"><input class="f txt" data-hire="title" placeholder="SEO executive"><input class="f txt" data-hire="must" placeholder="Must have: Ahrefs, Google Analytics"><input class="f txt" data-hire="nice" placeholder="Nice: WordPress"><input class="f txt num" type="number" min="0" max="40" data-hire="years" placeholder="Years"><button data-hire-role>Save</button></div></div>`
        ]),
        group('CVs', [
          row('Where the CVs go', `PDF, Word (.docx) or text, in ${esc(H.cvDir || 'Documents › Jarvis › hiring › CVs')}. CV and resume files in Downloads are read too. Scanned pictures can't be read.`, '<div class="btns"><button class="ghost" data-hire-folder>Open folder</button></div>'),
          C.hireSaid ? row('Last screening', `<span id="hire-said">${esc(C.hireSaid)}</span>`, '') : ''
        ].filter(Boolean)),
        `<div id="hire-list" data-count="${H.candidates.length}">` + group('Candidates, best first', H.candidates.length
          ? H.candidates.map(c => row(`${esc(c.id)} · ${esc(c.name)} · ${esc(c.score)}`, `${esc(c.role)} · ${esc(ST[c.status] || c.status)}${c.years !== null && c.years !== undefined ? ` · ${esc(c.years)} yrs` : ''}${c.email ? ' · ' + esc(c.email) : ''}${c.phone ? ' · ' + esc(c.phone) : ''}<br>${esc(c.summary)}${c.missing.length ? `<br>Missing: ${esc(c.missing.join(', '))}` : ''}`,
            `<div class="btns"><button class="ghost" data-hire-open="${esc(c.id)}">CV</button><button class="ghost" data-hire-short="${esc(c.id)}">Shortlist</button><button class="ghost" data-hire-offer="${esc(c.id)}">Offer letter</button><button class="ghost" data-hire-reject="${esc(c.id)}">Not going ahead</button></div>`))
          : [row('Nobody screened yet', 'Add a role, put CVs in the folder, then press Screen CVs or say “screen the CVs”. For an interview say “book an interview with H2 on Monday at 11”.', '')]) + '</div>',
        group('Offer letters', [
          row('Signed by', 'Your name and company come from General (for reports).', '<div class="btns"><button class="ghost" data-go="general">General</button></div>'),
          row('Your title', '', text('hireTitle', 'Founder')),
          row('Place of work', '', text('hirePlace', 'Hyderabad (office)')),
          row('Probation', '', text('hireProbation', '3 months')),
          row('Notice period', '', text('hireNotice', '30 days')),
          row('Sending', 'Letters open in Word for you to check. Jarvis never sends them; anything left as [joining date] is for you to fill in.', status(true, 'You send'))
        ])
      ].join('');
    }

    if (v === 'designs') {
      const G = C.designs || { items: [], logo: '' };
      const SIZE = [['instagram', 'Instagram post (square)'], ['portrait', 'Instagram portrait'], ['story', 'Story / WhatsApp status'], ['thumbnail', 'YouTube thumbnail'], ['facebook', 'Facebook post'], ['linkedin', 'LinkedIn post'], ['fbcover', 'Facebook cover'], ['libanner', 'LinkedIn banner'], ['ytbanner', 'YouTube channel banner'], ['xheader', 'X header'], ['banner', 'Website banner'], ['poster', 'A4 poster']];
      return [
        group('Make an image', [
          `<div class="srow col"><div class="stext"><div class="stitle">What size and about what</div><div class="sdesc">Or say “make an Instagram post image for our Diwali offer: 20% off website design”. Put in the facts; anything missing shows as [price] to fill in. Then “make G1 blue”, “G1 as a story”.</div></div>
            <div class="btns fu-form"><select class="f sel" data-design-size>${SIZE.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><input class="f txt" data-design-topic placeholder="Diwali offer: 20% off website design till 31 Oct"><input class="f txt" data-design-style placeholder="festive (optional)"><button data-design-make>Make</button></div></div>`
        ]),
        group('Your brand', [
          row('Brand colours', 'Up to three colours as codes, main first, for example #0B1F3A, #F5B700. Empty: he picks colours that fit each topic.', text('designColors', '#0B1F3A, #F5B700')),
          row('Logo', G.logo ? `Using ${esc(G.logo)} (kept on this PC).` : 'A PNG with a clear background works best. It goes in a corner of every image.', `<div class="btns"><button data-design-logo>${G.logo ? 'Change' : 'Choose logo'}</button>${G.logo ? '<button class="ghost" data-design-logo-clear>Remove</button>' : ''}</div>`),
          row('Words and facts', 'Taken from what you say and your Support notes, never made up.', '<div class="btns"><button class="ghost" data-go="support">Support notes</button></div>')
        ]),
        `<div id="design-list" data-count="${G.items.length}">` + group('Made lately', G.items.length
          ? G.items.map(g => row(`${esc(g.id)} · ${esc(g.say)} · ${esc(g.topic)}`, `${g.thumb ? `<img src="${g.thumb}" alt="${esc(g.headline)}" style="max-width:220px;max-height:160px;border-radius:6px;display:block;margin:6px 0">` : ''}${esc(g.headline)}`, `<div class="btns"><button data-design-clip="${esc(g.id)}">Copy</button><button class="ghost" data-design-open="${esc(g.id)}">Open</button><button class="ghost" data-design-remove="${esc(g.id)}">Remove</button></div>`))
          : [row('Nothing yet', 'Images you ask for show here, newest first, with a preview.', '')]) + '</div>'
      ].join('');
    }

    if (v === 'support') {
      const S = C.support || { notes: '', open: [], sent: [] };
      const chan = t => t.channel === 'email' ? 'mail' : t.channel;
      return [
        group('Your notes', [
          `<div class="srow col"><div class="stext"><div class="stitle">What clients should be told</div><div class="sdesc">Services, prices, hours, address, how to pay, delivery times, policies. Answers come only from this. Or say “for clients: we’re closed on Sundays”.</div></div><textarea class="f" rows="7" style="min-height:150px" data-support-notes placeholder="Astranova, Hyderabad. Website design from ₹25,000, ready in 3 weeks. Hours 10 to 7, Monday to Saturday. Site visits are free. Pay by UPI or bank transfer.">${esc(S.notes)}</textarea></div>`
        ]),
        group('How it works', [
          row('Draft answers as messages come in', 'A card shows the answer; say “send S1” or tap Send. Off: only when you say “answer my client messages”.', `<button class="sw ${C.cfg.supportAuto !== false ? 'on' : ''}" role="switch" aria-checked="${C.cfg.supportAuto !== false}" data-k="supportAuto"><i></i></button>`),
          row('Always hand these to me', 'Words that always come to you, separated by commas. Refunds, discounts, complaints, cancellations, payments, quotes and anything legal always do.', text('supportHandoff', 'site visit, partnership')),
          row('Look now', 'Reads new WhatsApp and mail messages and drafts answers.', '<button data-support-check>Check messages</button>')
        ]),
        `<div id="support-list" data-count="${S.open.length}">` + group('Waiting', S.open.length
          ? S.open.map(t => row(`${esc(t.id)} · ${esc(t.from || 'Unknown')} · ${esc(chan(t))} ${t.status === 'handed' ? '<span class="pill"><i></i>Needs you</span>' : '<span class="pill ok"><i></i>Answer ready</span>'}`,
              `“${esc(String(t.body).slice(0, 220))}”<br>${t.status === 'handed' ? esc(t.why || 'Not in your notes') : '<b>Answer:</b> ' + esc(t.answer)}`,
              `<div class="btns">${t.status === 'draft' ? `<button data-support-send="${esc(t.id)}">Send</button>` : ''}<button class="ghost" data-support-done="${esc(t.id)}">${t.status === 'draft' ? 'I’ll handle it' : 'Done'}</button></div>`))
          : [row('Nothing waiting', 'Client questions show here with a drafted answer or a note on why they need you.', '')]) + '</div>',
        ...(S.sent.length ? [group('Answered lately', S.sent.slice(0, 5).map(t => row(`${esc(t.from || t.id)} · ${esc(chan(t))}`, esc(String(t.answer).slice(0, 200)), '')))] : [])
      ].join('');
    }

    if (v === 'tasks') {
      const T = C.tasks || { open: [], done: [], clients: [], today: '' };
      const day = k => k ? new Date(k + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
      const due = t => !t.due ? '' : t.due < T.today ? `<span class="pill"><i></i>Late · ${day(t.due)}</span>` : t.due === T.today ? '<span class="pill ok"><i></i>Today</span>' : `<span class="pill"><i></i>${day(t.due)}</span>`;
      const groups = [...new Set(T.open.map(t => t.client || ''))];
      return [
        group('Add a task', [
          `<div class="srow col"><div class="stext"><div class="stitle">New task</div><div class="sdesc">Or say “add a task for Acme: send the quote by Friday”. Deadline: a day, a date like 20 December, or end of month.</div></div>
            <div class="btns fu-form"><input class="f txt" data-task-title placeholder="Send the revised quote"><input class="f txt" data-task-client placeholder="Client" list="task-clients"><datalist id="task-clients">${T.clients.map(c => `<option value="${esc(c)}">`).join('')}</datalist><input class="f txt" data-task-due placeholder="Friday"><button data-task-add>Add</button></div></div>`
        ]),
        `<div id="task-list" data-count="${T.open.length}">` + (T.open.length
          ? groups.map(c => group(esc(c || 'Own work'), T.open.filter(t => (t.client || '') === c).map(t => row(`${esc(t.id)} · ${esc(t.title)} ${due(t)}`, '', `<div class="btns"><button class="ghost" data-task-done="${esc(t.id)}">Done</button><button class="ghost" data-task-remove="${esc(t.id)}">Remove</button></div>`)))).join('')
          : group('', [row('Nothing open', 'Tasks you add, by voice or above, show here grouped by client.', '')])) + '</div>',
        group('Weekly status', [
          row('This week', 'Per client: what got done, what is open and what is late. Saved in Documents › Jarvis › status; written by itself on Friday afternoon.', '<button data-task-status>Write it now</button>'),
          ...(T.done.length ? [row('Done lately', T.done.slice(0, 5).map(t => esc(t.title) + (t.client ? ' · ' + esc(t.client) : '')).join('<br>'), '')] : [])
        ])
      ].join('');
    }

    if (v === 'projects') {
      const P = C.code || { projects: [], jobs: [] };
      const tests = { passed: '<span class="pill ok"><i></i>Tests pass</span>', failed: '<span class="pill"><i></i>Tests fail</span>', none: '<span class="pill"><i></i>No tests run</span>' };
      return [
        group('Where your code is', [
          row('Code folders', 'Jarvis also looks in the usual places (source\\repos, Projects, code, Documents\\GitHub, Desktop). Separate several with a comma.', text('codeFolders', 'D:\\Work, C:\\Clients'))
        ]),
        `<div id="code-projects" data-count="${P.projects.length}">` + group(P.projects.length ? `${P.projects.length} project${P.projects.length === 1 ? '' : 's'}` : 'Projects', [
          ...(P.projects.length ? P.projects.map(x => row(esc(x.name), esc(x.repo ? 'GitHub: ' + x.repo : 'Not on GitHub') + ' · ' + esc(x.dir), '')) : [row('No projects found', 'Add the folder where you keep your code above. A project is a folder with Git in it.', '')]),
          `<div class="srow"><div class="stext"><div class="stitle"></div></div><div class="sctl"><button class="ghost" data-code-rescan>Look again</button></div></div>`
        ]) + '</div>',
        group('Ask for a change', [
          `<div class="srow col"><div class="stext"><div class="stitle">Change</div><div class="sdesc">Or just say it. Jarvis asks for your OK on his face before Claude Code starts.</div></div>
            <div class="btns fu-form"><select class="f sel" data-code-project>${P.projects.map(x => `<option>${esc(x.name)}</option>`).join('')}</select><input class="f txt" data-code-task placeholder="add a dark mode switch"><button data-code-ask ${P.projects.length ? '' : 'disabled'}>Change it</button></div></div>`
        ]),
        `<div id="code-jobs" data-count="${P.jobs.length}">` + group(P.jobs.length ? 'Changes' : '', P.jobs.length
          ? P.jobs.map(j => row(`${esc(j.id)} · ${esc(j.project)} ${tests[j.tests] || ''}${j.status === 'pr' ? ' <span class="pill ok"><i></i>Pull request #' + j.prNumber + '</span>' : ''}`,
              `${esc(j.task)} · ${j.files} file${j.files === 1 ? '' : 's'}`,
              `<div class="btns"><button class="ghost" data-code-show="${esc(j.id)}">Show</button>${j.status === 'ready' ? `<button data-code-pr="${esc(j.id)}">Pull request</button>` : ''}<button class="ghost" data-code-discard="${esc(j.id)}">Throw away</button></div>`))
          : [row('No changes yet', 'Changes Claude Code makes for you wait here until you send them to GitHub or throw them away.', '')]) + '</div>'
      ].join('');
    }

    if (v === 'leads') {
      const list = C.leads || [];
      const tag = { new: 'New', contacted: 'Contacted', replied: 'Replied', won: 'Won', lost: 'Lost' };
      return [
        group('Astra Intelligence', [
          row('Lead Finder address', 'Where Astra Intelligence opens in your browser.', text('astraUrl', 'https://admin.rankpulse.io')),
          row('Leads link', 'The link Astra Intelligence gives for its leads (JSON or CSV). <b>{query}</b> and <b>{count}</b> in it are filled in; otherwise ?q= and &limit= are added. Kept on this PC.', key('leadsFeedUrl', '', 'Paste the leads link')),
          row('Key', 'If the link needs one (sent as a Bearer token). Kept on this PC.', key('leadsApiKey', '', 'Paste the key'))
        ]),
        group('Get leads', [
          `<div class="srow col"><div class="stext"><div class="stitle">Find</div><div class="sdesc">Or say “Jarvis, find 10 leads for dentists in Hyderabad”. No link yet? Export from the Lead Finder into Downloads and press Import.</div></div>
            <div class="btns fu-form"><input class="f txt" data-lead-q placeholder="dentists in Hyderabad"><button data-lead-find ${C.has.leadsFeedUrl ? '' : 'disabled'}>Find</button><button class="ghost" data-lead-import>Import file</button></div></div>`
        ]),
        `<div id="lead-list" data-count="${list.length}">` + group(list.length ? `${list.length} lead${list.length === 1 ? '' : 's'}` : '', list.length
          ? list.map(x => row(`${esc(x.id)} · ${esc(x.company)}${x.person ? ' · ' + esc(x.person) : ''} <span class="pill ${x.status === 'replied' || x.status === 'won' ? 'ok' : ''}"><i></i>${tag[x.status] || esc(x.status)}</span>`,
              [x.category, x.city, x.phone ? '+' + x.phone : 'no phone', x.email].filter(Boolean).map(esc).join(' · '),
              `<div class="btns">${x.status === 'new' && x.phone ? `<button class="ghost" data-lead-contact="${esc(x.id)}">Follow up</button>` : ''}${x.status !== 'won' ? `<button class="ghost" data-lead-mark="${esc(x.id)}" data-status="won">Won</button>` : ''}${x.status !== 'lost' && x.status !== 'won' ? `<button class="ghost" data-lead-mark="${esc(x.id)}" data-status="lost">Lost</button>` : ''}</div>`))
          : [row('No leads yet', 'Find some above, or import a file you exported from Astra Intelligence.', '')]) + '</div>'
      ].join('');
    }

    if (v === 'invoices') {
      const L = C.ledger || { months: [] };
      const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
      return [
        group('', [
          row('Collect', L.mailboxes ? `Reads ${L.mailboxes === 1 ? 'your mailbox' : 'your ' + L.mailboxes + ' mailboxes'} for bills, invoices, receipts and GST portal mails, and adds the new ones to the month’s sheet. PDFs are saved beside it. Or say “put this month’s invoices in the sheet”.` : 'Connect a mailbox first in Accounts › Email; Jarvis reads bills from there.',
            `<div class="btns"><button data-inv-collect="this" ${L.mailboxes ? '' : 'disabled'}>This month</button><button data-inv-collect="last" ${L.mailboxes ? '' : 'disabled'}>Last month</button></div>`),
          row('Where', 'Documents › Jarvis › accounts. One file per month, like “GST 2026-12.csv”, with date, from, invoice number, GSTIN, taxable value, CGST, SGST, IGST and total.', `<div class="btns"><button class="ghost" data-inv-folder>Open folder</button></div>`)
        ]),
        `<div id="inv-months" data-count="${L.months.length}">` + group(L.months.length ? 'Months' : '', L.months.length
          ? L.months.map(m => row(esc(m.name), `${m.count} bill${m.count === 1 ? '' : 's'} · ${inr(m.inr)} in all · ${inr(m.gst)} GST${m.notices ? ` · ${m.notices} GST portal mail${m.notices === 1 ? '' : 's'}` : ''}`, `<button class="ghost" data-inv-open="${esc(m.key)}">Open sheet</button>`))
          : [row('No months yet', 'Press “This month” above, or say “update my GST sheet”.', '')]) + '</div>',
        group('', [row('Your accountant', 'Ask “how much GST did I pay last month?” any time. The sheets stay on this PC; send them to your accountant yourself.', status(true, 'Reads only'))])
      ].join('');
    }

    if (v === 'social') return [
      group('YouTube', [
        row('Your channel', 'Its @handle (for example @astranova) or the channel link.', text('youtubeChannel', '@yourchannel')),
        row('YouTube key', 'Free. In Google Cloud turn on <b>YouTube Data API v3</b>, then Credentials › Create credentials › API key. It only reads public numbers and comments, so a YouTube reply opens the comment with your reply copied: you press Reply.', key('youtubeApiKey', 'youtube'))
      ]),
      group('Facebook Page', [
        row('Page ID', 'In your Page: About › Page transparency, or the number in the Page link.', text('facebookPageId', '1234567890')),
        row('Page token', 'In Meta’s Graph API Explorer pick your Page under “User or Page” with pages_read_engagement, pages_manage_posts and pages_manage_engagement, then copy the token. It stays on this PC, never shown again.', key('facebookPageToken', 'facebook', 'Paste the Page token'))
      ]),
      group('', [
        row('Check it', 'Reads your channel and Page names.', `<div class="btns"><button data-do="socialTest">Test</button></div>`),
        row('Replies and posts', '“Reply to C2 saying thank you”, “schedule a post for Friday 6 PM about the new plots”. Shown on a card and read out first; nothing goes out without your yes.', status(true, 'Asks you')),
        row('Content calendar', '“Plan a reel for Monday about the site visit”, “what’s on my content calendar this week?” Kept on this PC.', '')
      ])
    ].join('');

    if (v === 'hermes') return [
      `<div class="hero" id="hermes-hero"><div><b>Checking Hermes…</b><p>One moment.</p></div></div>`,
      group('', [
        row('Use Hermes', 'Jarvis hands it requests about routines, reminders, phone messages, the home and long-term memory.', toggle('hermes')),
        row('Start with Jarvis', 'Runs quietly in the background on this PC only.', toggle('hermesAutoStart')),
        row('Set up', 'Installs Hermes with its official Windows installer, in a window you can watch.', `<div class="btns"><button data-hermes="hermesInstall">Install</button><button data-hermes="hermesStart">Start</button><button data-hermes="hermesTest">Test</button></div>`)
      ]),
      group('Cloud brain', [
        row('Hermes address', 'Leave as http://127.0.0.1:8642 for Hermes on this PC. For your cloud server, paste the address its setup printed (a Tailscale address, http://100.x.x.x:8642). Then Hermes keeps working with this PC off.', text('hermesUrl', 'http://127.0.0.1:8642')),
        row('Cloud brain key', 'The key the server’s setup printed. Kept encrypted on this PC. Not needed for Hermes on this PC.', key('hermesApiKey'))
      ]),
      group('Smart home', [
        row('Home Assistant address', 'Your Home Assistant on the Wi-Fi, for example http://homeassistant.local:8123. Then “Jarvis, turn on the living room lights” just works.', text('homeAssistantUrl', 'http://homeassistant.local:8123')),
        row('Home Assistant token', 'In Home Assistant: your profile › Security › Long-lived access tokens › Create. Kept encrypted on this PC.', key('homeAssistantToken')),
        row('Locks and doors', 'Lights, fans, TV and plugs are just done. Locks, doors, garage and alarms always ask you first.', status(true, 'Always on'))
      ]),
      group('Safety', [
        row('Asks you first', 'Anything Hermes would send, post, pay, unlock or switch waits for your tap or spoken yes. Hermes’s own command approval stays on.', status(true, 'Always on')),
        row('Brain', 'Hermes uses your OpenRouter or Groq key from Brain, or the model you pick with “hermes model”. Keys stay on this PC.', status(C.has.openrouterApiKey || C.has.groqApiKey, C.has.openrouterApiKey || C.has.groqApiKey ? 'Key shared' : 'Add a free key in Brain'))
      ])
    ].join('');

    if (v === 'memory') {
      // People he was introduced to by voice (#6): "Jarvis, my wife Janu is here".
      const ppl = C.people || [];
      const who = group('People he knows', ppl.length
        ? ppl.map(p => row(esc(p.name) + (p.relation ? ` · your ${esc(p.relation)}` : ''), p.voice ? 'Knows the voice' : 'Voice not learned yet: say “Jarvis, ' + esc(p.name) + ' is here” with them beside you', `<button class="ghost" data-forget-person="${esc(p.name)}">Forget</button>`))
        : [row('Nobody yet', 'Say “Jarvis, my wife Janu is here”: he remembers her, learns her voice from a few sentences, and greets her by name.', '')]);
      const L = C.legacy || {};
      const life = group('For your grandchildren', [
        row('Your stories', `${L.stories || 0} kept, in your own words and voice. Say “Jarvis, ask me about my life”, or just tell him one.`, `<button data-do="lifeFolder">Open the folder</button>`),
        row('Family password', 'Locks a copy of his whole memory that opens on any computer, even without Jarvis. Nobody can recover this password, so write it down and give it to someone you trust.', key('familyPassword', '', 'Choose a password')),
        row('Second place', 'A folder for one more copy: a USB disk, or a OneDrive or Google Drive folder.', text("lifeCopyTo", "E:\\Family")),
        row('Copy of his memory', L.backupAt ? `Last made ${esc(new Date(L.backupAt).toLocaleString())}, and again twice a day.` : 'Not made yet: it needs the family password.', `<div class="btns"><button data-do="lifeCopyNow">Copy now</button><button class="ghost" data-do="lifeRestore">Bring a copy back</button></div>`)
      ]);
      return life + `<div id="people-list" data-count="${ppl.length}">${who}</div>` + (C.facts.length
        ? group(`${C.facts.length} thing${C.facts.length === 1 ? '' : 's'} Jarvis remembers`, C.facts.map((f, i) => row(esc(f), '', `<button class="ghost" data-forget="${i}">Forget</button>`)))
        : `<div class="hero"><div><b>Nothing yet</b><p>Tell him things like “Jarvis, remember I prefer meetings after 11.”</p></div></div>`);
    }
    return '';
  }

  async function save(patch, msg = 'Saved') {
    try { await call('saveConfig', patch); Object.assign(C.cfg, patch); if ('startWithWindows' in patch) C.startWithWindows = patch.startWithWindows; window.toast && window.toast(msg); }
    catch (e) { window.toast && window.toast(e.message); }
  }

  // Settings › Hearing › Microphone: the list (names show once the microphone is allowed), choosing one, and a level test.
  // Records three short clips in this window and hands them (16 kHz samples) to Jarvis to learn the voice.
  const SENTENCES = ['Jarvis, open YouTube and play some music for me.', 'What is on my calendar today, and did anyone message me?', 'Turn off the lights in the living room and remind me at nine.'];
  async function faceSection(main, rerender) {
    main.querySelectorAll('[data-face-remove]').forEach(b => b.onclick = async () => { C.faces = (await call('faceRemove', { name: b.dataset.faceRemove })).list; rerender(); window.toast && window.toast('Removed'); });
    const btn = main.querySelector('#face-add'), sayEl = main.querySelector('#face-say');
    if (!btn) return;
    btn.onclick = async () => {
      const name = main.querySelector('#face-name').value.trim(), role = main.querySelector('#face-role').value;
      if (!name) { window.toast && window.toast('Type a name first'); return; }
      btn.disabled = true;
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } } }); }
      catch (e) { window.toast && window.toast('Could not open the camera: ' + e.message); btn.disabled = false; return; }
      try {
        const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream; await video.play();
        const frames = [];
        for (let i = 0; i < 5; i++) {
          sayEl.textContent = `Look at the camera… ${5 - i}`;
          await new Promise(r => setTimeout(r, 1000));
          const c = document.createElement('canvas'); c.width = video.videoWidth || 640; c.height = video.videoHeight || 480;
          const x = c.getContext('2d'); x.drawImage(video, 0, 0, c.width, c.height);
          frames.push({ rgba: x.getImageData(0, 0, c.width, c.height).data.buffer, w: c.width, h: c.height });
        }
        sayEl.textContent = 'Learning the face…';
        C.faces = (await call('faceEnroll', { name, role, frames })).list;
        window.toast && window.toast(`Jarvis knows ${name}’s face now`);
        rerender();
      } catch (e) { sayEl.textContent = ''; window.toast && window.toast(e.message); }
      finally { stream.getTracks().forEach(t => t.stop()); btn.disabled = false; }
    };
  }
  async function voiceSection(main, rerender) {   // rerender: passed in (it was out of scope here before)
    main.querySelectorAll('[data-voice-remove]').forEach(b => b.onclick = async () => { C.voices = { ...C.voices, list: (await call('voiceRemove', { name: b.dataset.voiceRemove })).list }; rerender(); window.toast && window.toast('Voice removed'); });
    const btn = main.querySelector('#voice-rec'), sayEl = main.querySelector('#voice-say');
    if (!btn) return;
    btn.onclick = async () => {
      const name = main.querySelector('#voice-name').value.trim(), role = main.querySelector('#voice-role').value;
      if (!name) { window.toast && window.toast('Type a name first'); return; }
      btn.disabled = true;
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { window.toast && window.toast('Could not open the microphone: ' + e.message); btn.disabled = false; return; }
      const clips = [];
      try {
        for (let i = 0; i < SENTENCES.length; i++) {
          sayEl.textContent = `Read out loud (${i + 1}/3): “${SENTENCES[i]}”`;
          const rec = new MediaRecorder(stream), chunks = [];
          rec.ondataavailable = e => e.data.size && chunks.push(e.data);
          const done = new Promise(r => rec.onstop = r);
          rec.start(); await new Promise(r => setTimeout(r, 5000)); rec.stop(); await done;
          const ctx = new OfflineAudioContext(1, 16000, 16000);
          const buf = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
          clips.push(Array.from(buf.getChannelData(0)));
        }
        sayEl.textContent = 'Learning the voice…';
        const r = await call('voiceEnroll', { name, role, clips });
        C.voices = { ...C.voices, list: r.list };
        window.toast && window.toast(`Jarvis knows ${name}’s voice now`);
        rerender();
      } catch (e) { sayEl.textContent = ''; window.toast && window.toast(e.message); }
      finally { stream.getTracks().forEach(t => t.stop()); btn.disabled = false; }
    };
  }

  async function micSection(main) {
    const sel = main.querySelector('#mic-pick'); if (!sel || !navigator.mediaDevices) return;
    const M = window.JarvisMic;
    let devices = [];
    try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
    if (M.inputs(devices).some(d => !d.label)) {   // names are hidden until the microphone has been opened once
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); devices = await navigator.mediaDevices.enumerateDevices(); }
      catch (e) { window.toast && window.toast(M.reason(e).text); }
    }
    const list = M.inputs(devices);
    const chosen = M.pick(devices, { id: C.cfg.micId, label: C.cfg.micLabel });
    sel.innerHTML = '<option value="">Windows default</option>' + list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === chosen ? 'selected' : ''}>${esc(d.label || 'Microphone ' + (i + 1))}${M.BUILT_IN.test(d.label) ? ' (built-in)' : ''}</option>`).join('');
    sel.dataset.count = String(list.length);
    if ((C.cfg.micId || C.cfg.micLabel) && !chosen && list.length) window.toast && window.toast('The microphone you chose isn’t connected; Jarvis uses Windows default for now.');
    sel.onchange = async () => { const d = list.find(x => x.deviceId === sel.value); await save({ micId: sel.value, micLabel: d ? d.label : '' }, d ? 'Jarvis now listens with ' + d.label : 'Jarvis now uses Windows default'); };
    const btn = main.querySelector('[data-mictest]'), bar = main.querySelector('#mic-meter i');
    btn.onclick = async () => {
      btn.disabled = true;
      let mic;
      try { mic = await M.open({ id: sel.value, label: (list.find(x => x.deviceId === sel.value) || {}).label || '' }, { echoCancellation: false, noiseSuppression: false, autoGainControl: true }); }
      catch (e) { window.toast && window.toast(e.message); btn.disabled = false; return; }
      const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(mic.stream).connect(an);
      const buf = new Float32Array(an.fftSize); let best = 0;
      window.toast && window.toast('Listening with ' + (mic.label || 'the microphone') + '… say something');
      const timer = setInterval(() => { an.getFloatTimeDomainData(buf); let sum = 0; for (const v of buf) sum += v * v; const r = Math.sqrt(sum / buf.length); best = Math.max(best, r); bar.style.width = Math.min(100, r * 900) + '%'; }, 60);
      setTimeout(() => {
        clearInterval(timer); bar.style.width = '0'; mic.stream.getTracks().forEach(t => t.stop()); ac.close().catch(() => {}); btn.disabled = false;
        window.toast && window.toast(best > 0.02 ? 'Heard you clearly with ' + (mic.label || 'this microphone') : best > 0.004 ? 'Very quiet. Move closer, or raise the microphone level in Sound settings.' : 'Heard nothing. Pick another microphone, or check it isn’t muted.');
      }, 5000);
    };
    main.querySelectorAll('[data-micset]').forEach(b => b.onclick = () => call('micSettings', { what: b.dataset.micset }));
  }

  async function hermesHero(main) {
    const el = main.querySelector('#hermes-hero'); if (!el) return;
    let s; try { s = await call('hermesStatus'); } catch (e) { s = { installed: false, running: false, error: e.message }; }
    const [cls, title, text] = s.running ? ['good', 'Hermes is running', `Connected on this PC (${esc(s.url)}).`]
      : s.installed ? ['warn', 'Hermes is installed but not running', 'Choose Start, or turn on “Start with Jarvis”.']
      : ['warn', 'Hermes isn’t installed yet', 'Choose Install. Afterwards, type “hermes model” in the window to pick its brain.'];
    el.className = 'hero ' + cls; el.id = 'hermes-hero';
    el.innerHTML = `<div><b>${title}</b><p>${text}</p></div>`;
  }

  function wire(v, main, rerender) {
    const q = s => main.querySelectorAll(s);
    q('.sw[data-k]').forEach(b => b.onclick = async () => { const k = b.dataset.k, on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); await save({ [k]: on }); if (['fastBrain', 'brain', 'localBrain'].includes(k)) rerender(); });
    q('select[data-k]').forEach(s => s.onchange = async () => { await save({ [s.dataset.k]: s.value }); if (s.dataset.k === 'voiceGender') { await save({ sarvamSpeaker: '', openaiVoice: '' }, 'Voice changed'); rerender(); } else if (['transcription', 'brain'].includes(s.dataset.k)) rerender(); });
    q('[data-preview]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try {
        const r = await call('previewVoice');
        const name = r.provider === 'windows' ? `Windows voice (${C.cfg.voiceGender === 'female' ? 'female' : 'male'})` : `${r.provider.split(' ')[0].replace(/^./, x => x.toUpperCase())} · ${/^[a-z]+$/.test(r.voice) ? r.voice.replace(/^./, x => x.toUpperCase()) : (C.cfg.voiceGender === 'female' ? 'female' : 'male')}`;
        window.toast && window.toast(r.fallback ? `The natural voice failed (${r.fallback.slice(0, 80)}), so you heard the Windows voice` : `Playing: ${name}`);
      } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; }
    });
    q('input.txt[data-k]').forEach(i => i.onchange = () => save({ [i.dataset.k]: i.value.trim() }));
    q('input[type=range][data-k]').forEach(r => { r.oninput = () => { r.nextElementSibling.textContent = r.value; }; r.onchange = () => save({ [r.dataset.k]: Number(r.value) }); });
    q('input[data-key]').forEach(i => i.onchange = async () => { if (!i.value.trim()) return; await save({ [i.dataset.key]: i.value.trim() }, 'Key saved'); C.has[i.dataset.key] = true; delete C.cfg[i.dataset.key]; rerender(); });
    q('[data-clear]').forEach(b => b.onclick = async () => { await save({ [b.dataset.clear]: '' }, 'Key removed'); C.has[b.dataset.clear] = false; delete C.cfg[b.dataset.clear]; rerender(); });
    q('[data-help]').forEach(a => a.onclick = () => call('help', { what: a.dataset.help }));
    q('[data-open]').forEach(b => b.onclick = () => call('open', { what: b.dataset.open }));
    q('[data-go]').forEach(a => a.onclick = () => { const b = document.querySelector(`#nav [data-v="${a.dataset.go}"]`); if (b) b.click(); });
    q('[data-do]').forEach(b => b.onclick = async () => {
      const d = b.dataset.do;
      if (d === 'clearLife' && !window.confirm('Forget every conversation you two ever had? This cannot be undone.')) return;
      try { const r = await call(d); window.toast && window.toast((['checkUpdates', 'calendarTest', 'socialTest', 'telegramTest', 'telegramUnpair', 'localBrainTest', 'lifeCopyNow', 'lifeRestore'].includes(d)) && typeof r === 'string' ? r : { connectBrain: 'A setup window opened. Follow it, then come back.', clearHistory: 'Conversation cleared', clearLife: 'All conversations forgotten', checkUpdates: 'Checked for updates' }[d]); if (d === 'checkUpdates') { try { C.updates = await call('updateStatus'); rerender(); } catch {} } if (d === 'clearHistory') { C.history = 0; rerender(); } }
      catch (e) { window.toast && window.toast(e.message); }
    });
    q('[data-hermes]').forEach(b => b.onclick = async () => {
      const d = b.dataset.hermes; b.disabled = true;
      window.toast && window.toast({ hermesInstall: 'The Hermes installer opened in a new window.', hermesStart: 'Starting Hermes…', hermesTest: 'Asking Hermes…' }[d]);
      try { const r = await call(d); if (d === 'hermesTest') window.toast && window.toast('Hermes: ' + r.answer); else hermesHero(main); }
      catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; }
    });
    if (v === 'hermes') hermesHero(main);
    if (v === 'brain') fillModels(main);
    if (v === 'hearing') micSection(main);
    if (v === 'voices') { voiceSection(main, rerender); faceSection(main, rerender); }
    q('[data-fu-add]').forEach(b => b.onclick = async () => {
      const a = {}; q('[data-fu]').forEach(i => { a[i.dataset.fu] = i.value.trim(); });
      try { C.followups = await call('followupAdd', a); rerender(); window.toast && window.toast('Added'); } catch (e) { window.toast && window.toast(e.message); }
    });
    q('textarea[data-k]').forEach(i => i.onchange = () => save({ [i.dataset.k]: i.value.trim() }));
    q('textarea[data-twin="about"],textarea[data-twin="style"]').forEach(t => t.onchange = async () => { try { C.twin = await call('twinSave', { [t.dataset.twin]: t.value }); window.toast && window.toast('Saved'); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-twin-add]').forEach(b => b.onclick = async () => { const t = document.querySelector('textarea[data-twin="samples"]'); if (!t || !t.value.trim()) return; C.twin = await call('twinSamples', { text: t.value }); rerender(); window.toast && window.toast('Saved'); });
    q('[data-twin-learn]').forEach(b => b.onclick = async () => { b.disabled = true; window.toast && window.toast('Reading your messages…'); try { const r = await call('twinLearn'); C.twin = r; rerender(); window.toast && window.toast('Learned your style'); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-twin-forget]').forEach(b => b.onclick = async () => { C.twin = await call('twinForget'); rerender(); window.toast && window.toast('Forgotten'); });
    q('[data-home-scan]').forEach(b => b.onclick = async () => { b.disabled = true; window.toast && window.toast('Looking around your Wi-Fi…'); try { const r = await call('homeScan'); C.home = { ...(C.home || {}), list: r.list, at: r.at }; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-home-add]').forEach(b => b.onclick = async () => { try { await call('homeOpen', { domain: b.dataset.homeAdd }); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-guard-check]').forEach(b => b.onclick = async () => { b.disabled = true; window.toast && window.toast('Checking…'); try { C.guardResult = await call('guardCheck'); rerender(); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-guard-fix]').forEach(b => b.onclick = async () => { b.disabled = true; try { window.toast && window.toast(await call('guardFix', { fix: b.dataset.guardFix })); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-files-undo]').forEach(b => b.onclick = async () => { try { const r = await call('filesUndo', { id: b.dataset.filesUndo }); C.files = { ...(C.files || {}), history: r.history }; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } });
    const dataCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.data = { current: r.current, charts: r.charts }; if (r.said) C.dataSaid = r.said; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { C.dataSaid = e.message; rerender(); window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-data-pick]').forEach(b => b.onclick = () => dataCall(b, 'dataPick'));
    q('[data-data-open]').forEach(b => b.onclick = () => { const v = ((document.querySelector('[data-data-file]') || {}).value || '').trim(); if (!v) { window.toast && window.toast('Type a file name or paste a link'); return; } dataCall(b, 'dataOpen', { file: v }); });
    q('[data-data-summary]').forEach(b => b.onclick = () => dataCall(b, 'dataSummary'));
    const dataQ = (b, chart) => { const v = ((document.querySelector('[data-data-q]') || {}).value || '').trim(); if (!v) { window.toast && window.toast('Type a question first'); return; } window.toast && window.toast('Working it out…'); dataCall(b, 'dataAsk', { question: v, chart }); };
    q('[data-data-ask]').forEach(b => b.onclick = () => dataQ(b, false));
    q('[data-data-chart]').forEach(b => b.onclick = () => dataQ(b, true));
    q('[data-chart-open]').forEach(b => b.onclick = () => dataCall(b, 'chartOpen', { id: b.dataset.chartOpen }));
    q('[data-chart-remove]').forEach(b => b.onclick = () => dataCall(b, 'chartRemove', { id: b.dataset.chartRemove }));
    const hireCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.hiring = { roles: r.roles, candidates: r.candidates, cvDir: r.cvDir }; if (r.said) C.hireSaid = r.said; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-hire-role]').forEach(b => b.onclick = () => { const v = k => ((document.querySelector(`[data-hire="${k}"]`) || {}).value || '').trim(); if (!v('title')) { window.toast && window.toast('Type the role first'); return; } hireCall(b, 'hireRole', { title: v('title'), must: v('must'), nice: v('nice'), years: v('years') }); });
    q('[data-hire-role-remove]').forEach(b => b.onclick = () => hireCall(b, 'hireRoleRemove', { title: b.dataset.hireRoleRemove }));
    q('[data-hire-screen]').forEach(b => b.onclick = () => { window.toast && window.toast('Reading the CVs…'); hireCall(b, 'hireScreen', { role: b.dataset.hireScreen }); });
    q('[data-hire-folder]').forEach(b => b.onclick = () => hireCall(b, 'hireFolder'));
    q('[data-hire-open]').forEach(b => b.onclick = () => hireCall(b, 'hireOpen', { id: b.dataset.hireOpen }));
    q('[data-hire-short]').forEach(b => b.onclick = () => hireCall(b, 'hireStatus', { id: b.dataset.hireShort, status: 'shortlisted' }));
    q('[data-hire-reject]').forEach(b => b.onclick = () => hireCall(b, 'hireStatus', { id: b.dataset.hireReject, status: 'rejected' }));
    q('[data-hire-offer]').forEach(b => b.onclick = () => hireCall(b, 'hireOffer', { id: b.dataset.hireOffer }));
    const designCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.designs = { items: r.items, logo: r.logo }; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-design-make]').forEach(b => b.onclick = () => { const v = s => (document.querySelector(s) || {}).value || ''; if (!v('[data-design-topic]').trim()) { window.toast && window.toast('Say what it is about first'); return; } window.toast && window.toast('Drawing…'); designCall(b, 'designMake', { size: v('[data-design-size]'), topic: v('[data-design-topic]').trim(), style: v('[data-design-style]').trim() }); });
    q('[data-design-clip]').forEach(b => b.onclick = () => designCall(b, 'designClip', { id: b.dataset.designClip }));
    q('[data-design-open]').forEach(b => b.onclick = () => designCall(b, 'designOpen', { id: b.dataset.designOpen }));
    q('[data-design-remove]').forEach(b => b.onclick = () => designCall(b, 'designRemove', { id: b.dataset.designRemove }));
    q('[data-design-logo]').forEach(b => b.onclick = () => designCall(b, 'designLogo', {}));
    q('[data-design-logo-clear]').forEach(b => b.onclick = () => designCall(b, 'designLogo', { clear: true }));
    const copyCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.copy = { pieces: r.pieces }; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-copy-write]').forEach(b => b.onclick = () => { const v = s => (document.querySelector(s) || {}).value || ''; if (!v('[data-copy-topic]').trim()) { window.toast && window.toast('Say what it is about first'); return; } window.toast && window.toast('Writing…'); copyCall(b, 'copyWrite', { kind: v('[data-copy-kind]'), platform: v('[data-copy-platform]').trim(), topic: v('[data-copy-topic]').trim() }); });
    q('[data-copy-clip]').forEach(b => b.onclick = () => copyCall(b, 'copyClip', { id: b.dataset.copyClip }));
    q('[data-copy-open]').forEach(b => b.onclick = () => copyCall(b, 'copyOpen', { id: b.dataset.copyOpen }));
    q('[data-copy-remove]').forEach(b => b.onclick = () => copyCall(b, 'copyRemove', { id: b.dataset.copyRemove }));
    const supportCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.support = { notes: r.notes, open: r.open, sent: r.sent }; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('textarea[data-support-notes]').forEach(t => t.onchange = async () => { try { const r = await call('supportNotes', { text: t.value }); C.support = { notes: r.notes, open: r.open, sent: r.sent }; window.toast && window.toast('Saved'); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-support-check]').forEach(b => b.onclick = () => supportCall(b, 'supportCheck'));
    q('[data-support-send]').forEach(b => b.onclick = () => supportCall(b, 'supportSend', { id: b.dataset.supportSend }));
    q('[data-support-done]').forEach(b => b.onclick = () => supportCall(b, 'supportDone', { id: b.dataset.supportDone }));
    const taskCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.tasks = { open: r.open, done: r.done, clients: r.clients, today: r.today }; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-task-add]').forEach(b => b.onclick = () => { const v = s => (document.querySelector(s) || {}).value || ''; taskCall(b, 'taskAdd', { title: v('[data-task-title]').trim(), client: v('[data-task-client]').trim(), due: v('[data-task-due]').trim() }); });
    q('[data-task-done]').forEach(b => b.onclick = () => taskCall(b, 'taskDone', { id: b.dataset.taskDone }));
    q('[data-task-remove]').forEach(b => b.onclick = () => taskCall(b, 'taskRemove', { id: b.dataset.taskRemove }));
    q('[data-task-status]').forEach(b => b.onclick = () => taskCall(b, 'taskStatus'));
    const codeCall = async (b, name, arg) => { b.disabled = true; try { const r = await call(name, arg); C.code = { projects: r.projects, jobs: r.jobs }; rerender(); if (r.said) window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } };
    q('[data-code-rescan]').forEach(b => b.onclick = () => codeCall(b, 'codeProjects'));
    q('[data-code-ask]').forEach(b => b.onclick = () => { const p = document.querySelector('[data-code-project]'), t = document.querySelector('[data-code-task]'); codeCall(b, 'codeAsk', { project: p ? p.value : '', task: t ? t.value.trim() : '' }); });
    q('[data-code-show]').forEach(b => b.onclick = () => codeCall(b, 'codeShow', { id: b.dataset.codeShow }));
    q('[data-code-pr]').forEach(b => b.onclick = () => { window.toast && window.toast('Sending it to GitHub…'); codeCall(b, 'codePr', { id: b.dataset.codePr }); });
    q('[data-code-discard]').forEach(b => b.onclick = () => codeCall(b, 'codeDiscard', { id: b.dataset.codeDiscard }));
    q('[data-lead-find]').forEach(b => b.onclick = async () => { const i = document.querySelector('[data-lead-q]'); b.disabled = true; window.toast && window.toast('Asking Astra Intelligence…'); try { const r = await call('leadsFind', { query: i ? i.value.trim() : '' }); C.leads = r.list; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-lead-import]').forEach(b => b.onclick = async () => { try { const r = await call('leadsImport'); C.leads = r.list; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-lead-mark]').forEach(b => b.onclick = async () => { try { C.leads = await call('leadMark', { id: b.dataset.leadMark, status: b.dataset.status }); rerender(); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-lead-contact]').forEach(b => b.onclick = async () => { try { const r = await call('leadContact', { id: b.dataset.leadContact }); C.leads = r.list; C.followups = r.followups; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-inv-collect]').forEach(b => b.onclick = async () => { b.disabled = true; window.toast && window.toast('Reading your bills…'); try { const r = await call('ledgerCollect', { month: b.dataset.invCollect }); C.ledger = { ...(C.ledger || {}), months: r.months }; rerender(); window.toast && window.toast(r.said); } catch (e) { window.toast && window.toast(e.message); } finally { b.disabled = false; } });
    q('[data-inv-open]').forEach(b => b.onclick = async () => { try { await call('ledgerOpen', { month: b.dataset.invOpen }); } catch (e) { window.toast && window.toast(e.message); } });
    q('[data-inv-folder]').forEach(b => b.onclick = () => call('ledgerFolder').catch(e => window.toast && window.toast(e.message)));
    q('[data-fu-done]').forEach(b => b.onclick = async () => { C.followups = await call('followupDone', { id: b.dataset.fuDone }); rerender(); window.toast && window.toast('Off the list'); });
    q('[data-forget-person]').forEach(b => b.onclick = async () => { const r = await call('forgetPerson', { name: b.dataset.forgetPerson }); C.people = (C.people || []).filter(p => p.name !== b.dataset.forgetPerson); C.facts = r.facts; rerender(); window.toast && window.toast('Forgotten'); });
    q('[data-forget]').forEach(b => b.onclick = async () => { C.facts = await call('forget', { index: Number(b.dataset.forget) }); rerender(); window.toast && window.toast('Forgotten'); });
    const radar = () => { const r = { ...C.cfg.radar }; q('[data-radar]').forEach(el => { const k = el.dataset.radar; r[k] = k === 'enabled' ? el.classList.contains('on') : k === 'watch' ? el.value.split('\n') : Number(el.value); }); return r; };
    q('.sw[data-radar]').forEach(b => b.onclick = async () => { b.classList.toggle('on'); b.setAttribute('aria-checked', b.classList.contains('on')); await save({ radar: radar() }); C.cfg.radar = radar(); });
    q('input[data-radar],textarea[data-radar]').forEach(el => el.onchange = async () => { await save({ radar: radar() }); });
  }

  window.SettingsPanel = {
    SECTIONS,
    has: v => v in SECTIONS,
    async render(v, main) {
      if (!C) { main.innerHTML = '<div class="head"><div><h1>Loading…</h1></div></div>'; C = await call('config'); try { C.updates = await call('updateStatus'); } catch {} try { C.voices = await call('voices'); } catch {} try { C.faces = (await call('faces')).list; } catch {} }
      const sec = SECTIONS[v];
      const draw = () => { main.innerHTML = `<div class="head"><div><h1>${sec.title}</h1><p>${sec.intro}</p></div></div><div class="settings">${body(v)}</div>`; wire(v, main, draw); };
      draw();
    },
    async refresh() { C = await call('config'); }
  };
})();
