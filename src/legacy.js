// Who he is, for the people who come after him (24 Dec: "my grandchildren should know me, what I am").
// Two things, both made to outlive this PC, this app and every AI company:
// 1. "My life" in Documents › Jarvis: his stories in his exact words, with his voice, as one page any browser opens.
//    Only what he chose to tell for the family; never his private conversations.
// 2. A copy of the whole memory, locked with a family password (AES-256, PBKDF2: public standards), with a page beside
//    it that opens it in any browser without Jarvis. The copy tied to his Windows sign-in would die with the PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { hideSecrets, tokens } = require('./life');

const ROUNDS = 600000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s || 'story').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'story';

// What a grandchild would want to know. One at a time, when he says "ask me about my life".
const QUESTIONS = [
  'Where were you born, and what was home like when you were small?', 'What did your parents teach you that you still live by?', 'What is your happiest memory from childhood?',
  'Who were your grandparents, and what do you remember of them?', 'What were you like at school?', 'What did you dream of becoming when you were young?',
  'What was the hardest time in your life, and what got you through it?', 'How did you start Astranova, and why?', 'What was your first job or your first earning like?',
  'Which decision changed your life the most?', 'What mistake taught you the most?', 'How did you meet the people you love most?', 'What does family mean to you?',
  'What makes you angry, and what makes you laugh?', 'What do you believe about money?', 'What do you believe about God, luck and hard work?', 'What are you most proud of?',
  'What do you regret not doing?', 'Who helped you when nobody else did?', 'What does a good day look like for you?', 'Which food, song and place feel like home?',
  'How do you decide when you are not sure?', 'What do you want your grandchildren to know about you?', 'What advice would you give them for a hard day?', 'How do you want to be remembered?'
];

function seal(text, password) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.pbkdf2Sync(String(password).normalize('NFKC'), salt, ROUNDS, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv), data = Buffer.concat([c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
  return JSON.stringify({ format: 'jarvis-memory-1', how: 'PBKDF2-HMAC-SHA256 key, AES-256-GCM, tag at the end of data, everything base64', rounds: ROUNDS, salt: salt.toString('base64'), iv: iv.toString('base64'), data: data.toString('base64') });
}
function open(sealed, password) {
  const b = JSON.parse(sealed); if (b.format !== 'jarvis-memory-1') throw new Error('That is not a copy of his memory.');
  const raw = Buffer.from(b.data, 'base64'), key = crypto.pbkdf2Sync(String(password).normalize('NFKC'), Buffer.from(b.salt, 'base64'), b.rounds, 32, 'sha256');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(b.iv, 'base64')); d.setAuthTag(raw.subarray(raw.length - 16));
  try { return Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8'); } catch { throw new Error('That family password does not open it.'); }
}

const STYLE = 'body{font:18px/1.6 Georgia,serif;max-width:720px;margin:40px auto;padding:0 20px;color:#222;background:#fdfbf7}h1{font-size:34px;margin-bottom:0}h2{margin:44px 0 4px}small{color:#666}audio{width:100%;margin-top:10px}input,button{font:inherit;padding:8px 12px}pre{white-space:pre-wrap;font:inherit}p{white-space:pre-wrap}';
const OPENER = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open the memory</title><style>${STYLE}</style>
<h1>Open the memory</h1><p>Choose the file "memory.jarvis" from this folder and type the family password. It opens here, on this computer; nothing is sent anywhere.</p>
<p><input type="file" id="f" aria-label="Memory file"> <input type="password" id="p" placeholder="Family password" aria-label="Family password"> <button id="b">Open</button></p><div id="s" role="status"></div><pre id="o"></pre>
<script>
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
document.getElementById('b').onclick=async()=>{const s=document.getElementById('s'),o=document.getElementById('o');s.textContent='Opening…';o.textContent='';
try{const b=JSON.parse(await document.getElementById('f').files[0].text());
const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(document.getElementById('p').value.trim().normalize('NFKC')),'PBKDF2',false,['deriveKey']);
const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:un(b.salt),iterations:b.rounds},k,{name:'AES-GCM',length:256},false,['decrypt']);
const m=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un(b.iv)},key,un(b.data))));
const day=t=>new Date(t).toLocaleString();s.textContent=m.name+', saved '+day(m.at);
o.textContent='WHAT HE TOLD\\n'+m.facts.map(f=>'- '+f).join('\\n')+'\\n\\nDIARY\\n'+m.days.map(d=>d.d+': '+d.x).join('\\n')+'\\n\\nCONVERSATIONS\\n'+m.lines.map(l=>day(l.t)+'  '+(l.r==='user'?(l.w||m.name):'Jarvis')+': '+l.x).join('\\n');
}catch(e){s.textContent='It did not open. Check the file and the password.';}};
</script></html>`;

function createLegacy({ dir, name = () => 'sir', password = () => '', copyTo = () => '', now = () => Date.now(), log = () => {} }) {
  const index = path.join(dir, 'stories.json');
  const load = () => { try { const s = JSON.parse(fs.readFileSync(index, 'utf8')); return { stories: s.stories || [], asked: s.asked || [] }; } catch (e) { if (fs.existsSync(index)) throw new Error('I could not read your stories, so I left them alone.'); return { stories: [], asked: [] }; } };
  const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', text); fs.renameSync(f + '.tmp', f); };
  function page(s) {
    put(path.join(dir, 'My life.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name())}: my life</title><style>${STYLE}</style><h1>My life</h1><small>${esc(name())}, in his own words</small>${s.stories.map(x => `<h2>${esc(x.title)}</h2><small>${esc(new Date(x.t).toLocaleDateString('en-IN', { dateStyle: 'long' }))}${x.question ? ' · ' + esc(x.question) : ''}</small><p>${esc(x.text)}</p>${x.voice ? `<audio controls preload="none" src="voice/${encodeURIComponent(x.voice)}"></audio>` : ''}`).join('')}</html>`);
    put(path.join(dir, 'READ ME FIRST.txt'), `This folder is about ${name()}, for his family.\r\n\r\n"My life.html" has his stories in his own words and voice. Open it in any browser.\r\n"memory.jarvis" is everything he and Jarvis, his assistant, said to each other. It is locked. Open it with "Open the memory.html" and the family password.\r\nWithout the family password nobody can open it, so keep that password somewhere safe outside this computer.\r\nKeep copies of this whole folder in more than one place.\r\n`);
  }
  function mirror() {
    const to = String(copyTo() || '').trim(); if (!to) return;
    try { if (!fs.existsSync(to)) return log('my life: the second place is not there right now'); fs.cpSync(dir, path.join(to, 'My life'), { recursive: true }); } catch (e) { log('my life: copy failed: ' + e.message); }
  }
  return {
    stories: () => load().stories.map(x => ({ title: x.title, text: x.text })),
    // His exact words. voice: the recording of him saying it, when he spoke.
    tell({ title, text, question = '', voice = null }) {
      text = hideSecrets(String(text || '').trim()); if (!text) throw new Error('Tell me the story, sir, and I will keep it.');
      const s = load(), t = now(); let file = '';
      if (voice && voice.length) { file = `${new Date(t).toISOString().slice(0, 10)}-${slug(title)}-${String(t).slice(-6)}.webm`; fs.mkdirSync(path.join(dir, 'voice'), { recursive: true }); fs.writeFileSync(path.join(dir, 'voice', file), voice); }
      s.stories.push({ t, title: String(title || 'A story').slice(0, 120), text, ...(question ? { question } : {}), ...(file ? { voice: file } : {}) });
      put(index, JSON.stringify(s, null, 1)); page(s); mirror();
      return s.stories.length;
    },
    // The next thing worth asking him, never one he was asked before.
    ask() { const s = load(), q = QUESTIONS.find(x => !s.asked.includes(x)); if (!q) return ''; s.asked.push(q); put(index, JSON.stringify(s, null, 1)); return q; },
    lastAsked: () => { const a = load().asked; return a[a.length - 1] || ''; },
    // For the family asking about him: only the stories he told for them.
    context(text) {
      const { stories } = load(); if (!stories.length) return '';
      const q = tokens(text), fit = stories.map(x => ({ x, n: tokens(`${x.title} ${x.text} ${x.question || ''}`).filter(w => q.includes(w)).length })).sort((a, b) => b.n - a.n || b.x.t - a.x.t).slice(0, 4);
      return `Stories ${name()} told for his family (share them warmly, as his friend telling about him; never pretend to be him, never add to them):\n${fit.map(({ x }) => `- ${x.title}: "${x.text.slice(0, 1200)}"`).join('\n')}`;
    },
    forget(about) {
      const q = tokens(about), s = load(), hit = x => q.length && q.every(w => tokens(`${x.title} ${x.text}`).includes(w)), gone = s.stories.filter(hit);
      if (!gone.length) return 0;
      const places = [dir, copyTo() && path.join(copyTo(), 'My life')].filter(Boolean);
      for (const x of gone) if (x.voice) for (const p of places) fs.rmSync(path.join(p, 'voice', x.voice), { force: true });
      s.stories = s.stories.filter(x => !hit(x)); put(index, JSON.stringify(s, null, 1)); page(s); mirror(); return gone.length;
    },
    // The whole memory, locked. The one before is kept beside it, in case a write is cut short.
    backup(memory) {
      if (!password()) return false;
      const f = path.join(dir, 'memory.jarvis'), sealed = seal(JSON.stringify({ name: name(), at: now(), ...memory }), password());
      put(f, sealed); put(path.join(dir, 'Open the memory.html'), OPENER); page(load()); mirror(); return true;
    },
    stats: () => { let n = 0; try { n = load().stories.length; } catch {} let at = 0; try { at = fs.statSync(path.join(dir, 'memory.jarvis')).mtimeMs; } catch {} return { stories: n, backupAt: at, dir }; }
  };
}
module.exports = { createLegacy, seal, open, QUESTIONS, OPENER };
