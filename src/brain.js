// The brain: turns what you said into a spoken reply plus a list of actions.
// It runs on whatever you already pay for: the Claude Code CLI (your Claude plan),
// the Codex CLI (your ChatGPT plan), or an Anthropic API key.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { catalogForPrompt } = require('./actions');
const { parseReply, systemPrompt } = require('./live');

function buildPrompt(text, cfg, memory, ctx = {}) {
  const now = new Date().toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' });
  const facts = memory.facts.length ? memory.facts.map(f => '- ' + f).join('\n') : '- (nothing yet)';
  const history = memory.history.map(h => `${h.role === 'user' ? 'User' : 'Jarvis'}: ${h.text}`).join('\n') || '(new conversation)';
  const situation = [
    ctx.onCall ? `The user is on a ${ctx.onCall} call right now. Your reply is shown on screen, not spoken.` : '',
    ctx.meeting ? `You are silently taking meeting notes. Recent transcript ("You" = the user, "Call" = other people on the call, "Room" = mixed):\n${ctx.meeting}` : '',
    ctx.accounts ? `Connected accounts:\n${ctx.accounts}` : '',
    ctx.mail ? `Emails you last read out (use the ref to reply):\n${ctx.mail}` : ''
  ].filter(Boolean).join('\n\n');
  return `You are Jarvis, a voice-first assistant living on a Windows PC. You address the user as "${cfg.name}".
You are calm, quick and a little witty, like a trusted butler. "say" must be short spoken English (or the user's language if they spoke Telugu or Hindi): one or two sentences, no lists, no markdown.

Current time: ${now}
${situation ? '\n' + situation + '\n' : ''}
What you know about the user:
${facts}

Recent conversation:
${history}

You can act on the computer with these actions:
${catalogForPrompt()}

Rules:
- Use actions to actually do what was asked. Prefer the fewest actions that get it done.
- Never send, post, pay, buy, delete, or shut down by yourself. Draft it and let the user press send, or mark the action "risky": true so the user is asked first.
- Use "look" only when the user asks you to look, see, read or check something with the camera or on the screen.
- Questions about what the user is doing, working on, reading or watching right now ("what am I doing?", "what is this?", "explain this error", "is this right?") mean: look at the screen ("source": "screen") with their question.
- If the request needs real work over many steps (research, writing files, coding), use "deep_task".
- For mail, GitHub, Azure and hosting use the account actions (email_triage, github_overview…). To send or reply, write the complete message in "body"; the user approves it first.
- If the user tells you a lasting fact about themselves, put it in "remember" (short). Otherwise "".
- "addressed": false if these words were probably said to other people, not to you (talking about Jarvis, quoting someone, half a conversation). Then return no actions.
- If you are unsure what they want, ask one short question in "say" and return no actions.

Reply with only this JSON and nothing else:
{"say": string, "addressed": boolean, "actions": [{"type": string, "risky": boolean, ...fields}], "remember": string}

User just said: "${text.replace(/"/g, "'")}"`;
}

function extractJSON(text) {
  if (!text) return null;
  const end = text.lastIndexOf('}');
  for (let i = text.indexOf('{'); i !== -1 && i < end; i = text.indexOf('{', i + 1)) {
    try { return JSON.parse(text.slice(i, end + 1)); } catch { /* keep looking */ }
  }
  return null;
}

function run(cmd, args, { input, cwd, timeoutMs = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, shell: process.platform === 'win32', windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('the brain took too long')); }, timeoutMs);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 || out.trim()) resolve(out);
      else reject(new Error(err.trim() || `${path.basename(cmd)} exited with code ${code}`));
    });
    if (input) child.stdin.end(input); else child.stdin.end();
  });
}

// Claude Code's native installer puts claude.exe in ~/.local/bin, which an app started
// before the install may not have on its PATH yet.
function claudeCommand() {
  const local = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(local) ? `"${local}"` : 'claude';
}

async function askClaudeCode(prompt, cfg, extraArgs = [], { timeoutMs, cwd } = {}) {
  const args = ['-p', '"Follow the instructions given on standard input."', '--output-format', 'json'];
  if (cfg.claudeModel) args.push('--model', cfg.claudeModel);
  const raw = await run(claudeCommand(), [...args, ...extraArgs], { input: prompt, timeoutMs, cwd });
  const envelope = extractJSON(raw);
  return envelope && typeof envelope.result === 'string' ? envelope.result : raw;
}

async function askCodex(prompt, { image, timeoutMs } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-'));
  const file = path.join(dir, 'prompt.txt');
  fs.writeFileSync(file, prompt);
  const args = ['exec', '--skip-git-repo-check'];
  if (image) args.push('-i', `"${image}"`);
  args.push(`"Read the file ${file} and follow its instructions exactly."`);
  try { return await run('codex', args, { timeoutMs }); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function askAPI(content, cfg, maxTokens = 1024) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': cfg.anthropicApiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.apiModel || 'claude-sonnet-5-5', max_tokens: maxTokens, messages: [{ role: 'user', content }] })
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}`);
  const data = await res.json();
  return (data.content || []).map(c => c.text || '').join('');
}

// ---- free cloud brains: Groq (very fast) and OpenRouter (free models), both OpenAI-style chat APIs
const CLOUD = {
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: c => c.groqApiKey, model: c => c.groqModel || 'llama-3.3-70b-versatile', vision: 'meta-llama/llama-4-scout-17b-16e-instruct' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', key: c => c.openrouterApiKey, model: c => c.openrouterModel || '', vision: '' }
};
let freeModels = null;
// OpenRouter's free line-up changes often, so pick from what it offers today.
async function openrouterFree(key, { vision = false } = {}) {
  if (!freeModels) {
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`OpenRouter models ${res.status}`);
    const all = (await res.json()).data || [];
    freeModels = all.filter(m => /:free$/.test(m.id) && Number(m.pricing?.prompt || 0) === 0 && Number(m.pricing?.completion || 0) === 0);
  }
  const pool = vision ? freeModels.filter(m => (m.architecture?.input_modalities || []).includes('image')) : freeModels;
  const prefer = vision ? [/llama-4/, /gemma-3/, /qwen.*vl/, /mistral-small/] : [/llama-3\.3-70b/, /deepseek-chat|deepseek-v3/, /llama-4/, /qwen.*(72|235|32)b/, /gemma-3-27b/, /mistral-small/];
  for (const re of prefer) { const m = pool.find(x => re.test(x.id)); if (m) return m.id; }
  if (!pool.length) throw new Error('OpenRouter has no free ' + (vision ? 'vision ' : '') + 'model right now');
  return pool.sort((a, b) => (b.context_length || 0) - (a.context_length || 0))[0].id;
}
function cloudReady(cfg, which) { return Boolean(CLOUD[which] && CLOUD[which].key(cfg)); }
// First free cloud brain with a key: the one chosen, else Groq, else OpenRouter.
function cloudFor(cfg) { return [cfg.brain, 'groq', 'openrouter'].find(b => cloudReady(cfg, b)) || null; }

async function askChat(which, cfg, messages, { onText, maxTokens = 800, timeoutMs = 45000, vision = false } = {}) {
  const c = CLOUD[which], key = c.key(cfg);
  let model = vision ? c.vision : c.model(cfg);
  if (which === 'openrouter' && (!model || vision)) model = await openrouterFree(key, { vision });
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(c.url, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', 'HTTP-Referer': 'https://github.com/VijayAstranovain/Jarvis', 'X-Title': 'Jarvis' },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: 0.4, stream: Boolean(onText) })
    });
    if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(`${which} ${res.status}: ${t.slice(0, 160)}`); }
    if (!onText) { const d = await res.json(); return String(d.choices?.[0]?.message?.content || ''); }
    let text = '', buf = '';
    const reader = res.body.getReader(), dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try { const delta = JSON.parse(data).choices?.[0]?.delta?.content; if (delta) { text += delta; onText(text); } } catch { /* keep-alive or partial */ }
      }
    }
    return text;
  } finally { clearTimeout(timer); }
}

// One turn with a cloud brain, in the same TO_ME / SAY / JSON shape as the fast brain.
async function thinkCloud(which, text, cfg, memory, ctx, { onSay } = {}) {
  const history = memory.history.slice(-8).map(h => ({ role: h.role === 'user' ? 'user' : 'assistant', content: h.text }));
  let said = false;
  const raw = await askChat(which, cfg, [{ role: 'system', content: systemPrompt(cfg) }, ...history, { role: 'user', content: liveMessage(text, cfg, memory, ctx) }], {
    onText: t => { if (said || !onSay) return; const r = parseReply(t); if (r.toMe && r.say && /JSON:/i.test(t)) { said = true; onSay(r.say); } }
  });
  return raw;
}

async function complete(prompt, cfg, { maxTokens, timeoutMs } = {}) {
  if (CLOUD[cfg.brain] && cloudReady(cfg, cfg.brain)) return askChat(cfg.brain, cfg, [{ role: 'user', content: prompt }], { maxTokens: maxTokens || 1500, timeoutMs: timeoutMs || 90000 });
  if (cfg.brain === 'codex') return askCodex(prompt, { timeoutMs });
  if (cfg.brain === 'api' && cfg.anthropicApiKey) return askAPI(prompt, cfg, maxTokens);
  try { return await askClaudeCode(prompt, cfg, ['--max-turns', '2'], { timeoutMs }); }
  catch (e) { const backup = cloudFor(cfg); if (!backup) throw e; return askChat(backup, cfg, [{ role: 'user', content: prompt }], { maxTokens: maxTokens || 1500, timeoutMs: timeoutMs || 90000 }); }
}

// What the fast brain gets with each command (its instructions are set once, when it starts).
function liveMessage(text, cfg, memory, ctx = {}) {
  const now = new Date().toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' });
  const facts = memory.facts.length ? memory.facts.map(f => '- ' + f).join('\n') : '- (nothing yet)';
  const situation = [
    ctx.onCall ? `${cfg.name} is on a ${ctx.onCall} call right now; your reply is shown on screen, not spoken.` : '',
    ctx.meeting ? `You are silently taking meeting notes. Recent transcript ("You" = ${cfg.name}, "Call" = other people):\n${ctx.meeting}` : '',
    ctx.accounts ? `Connected accounts:\n${ctx.accounts}` : '',
    ctx.mail ? `Emails you last read out (use the ref to reply):\n${ctx.mail}` : ''
  ].filter(Boolean).join('\n\n');
  return `Now: ${now}\nWhat you know about ${cfg.name}:\n${facts}${situation ? '\n\n' + situation : ''}\n\n${cfg.name} said: "${text.replace(/"/g, "'")}"`;
}

function planFrom(raw) {
  const r = parseReply(raw);
  if (r.say !== null || r.json) return {
    say: r.say || 'Done.', addressed: r.toMe !== false,
    actions: Array.isArray(r.json?.actions) ? r.json.actions.slice(0, 8) : [],
    remember: typeof r.json?.remember === 'string' ? r.json.remember.trim() : ''
  };
  const j = extractJSON(raw);
  if (j && (j.say || j.actions)) return { say: String(j.say || 'Done.'), addressed: j.addressed !== false, actions: Array.isArray(j.actions) ? j.actions.slice(0, 8) : [], remember: typeof j.remember === 'string' ? j.remember : '' };
  return { say: String(raw || '').trim().slice(0, 300) || "Sorry, I didn't catch that.", addressed: true, actions: [], remember: '' };
}

async function think(text, cfg, memory, ctx, { live, onSay, log = () => {} } = {}) {
  if (CLOUD[cfg.brain]) {
    if (!cloudReady(cfg, cfg.brain)) throw new Error(`Add your ${cfg.brain === 'groq' ? 'Groq' : 'OpenRouter'} key in Settings › Brain.`);
    return planFrom(await thinkCloud(cfg.brain, text, cfg, memory, ctx, { onSay }));
  }
  try { return await thinkClaude(text, cfg, memory, ctx, { live, onSay, log }); }
  catch (e) {
    // Claude Code not set up or not answering: a free cloud brain keeps Jarvis talking.
    const backup = cloudFor(cfg);
    if (!backup || e.message === 'cancelled') throw e;
    log(`brain fell back to ${backup}: ${e.message}`);
    return planFrom(await thinkCloud(backup, text, cfg, memory, ctx, { onSay }));
  }
}

async function thinkClaude(text, cfg, memory, ctx, { live, onSay, log = () => {} } = {}) {
  if (live && cfg.brain === 'claude-code' && cfg.fastBrain !== false) {
    try {
      const history = memory.history.slice(-8).map(h => `${h.role === 'user' ? cfg.name : 'Jarvis'}: ${h.text}`).join('\n');
      const raw = await live.ask(liveMessage(text, cfg, memory, ctx), { onSay, history });
      const r = parseReply(raw);
      if (r.say !== null || r.json) return {
        say: r.say || 'Done.', addressed: r.toMe !== false,
        actions: Array.isArray(r.json?.actions) ? r.json.actions.slice(0, 8) : [],
        remember: typeof r.json?.remember === 'string' ? r.json.remember.trim() : ''
      };
      if (raw.trim()) return { say: raw.trim().slice(0, 300), addressed: true, actions: [], remember: '' };
    } catch (e) { if (e.message === 'cancelled') throw e; log('fast brain unavailable, using the standard one: ' + e.message); }
  }
  // Claude Code missing: complete() hands this to a free brain, which may answer in either format.
  return planFrom(await complete(buildPrompt(text, cfg, memory, ctx), cfg));
}

// Turn raw account data (mail, GitHub, Azure, hosting) into a short spoken briefing.
async function summarize(what, data, cfg, instruction = '') {
  const prompt = `You are Jarvis briefing ${cfg.name} out loud about ${what}. ${instruction}
Speak in two to four short sentences, no markdown, no lists, no email addresses read out in full unless needed. Never invent anything that is not in the data.

Data:
${String(data).slice(0, 24000)}`;
  const out = await complete(prompt, { ...cfg, claudeModel: cfg.liveModel || 'haiku' }, { maxTokens: 400, timeoutMs: 90000 });
  return String(out).trim().slice(0, 900);
}

// Vision: answer a question about one image (a webcam frame or a screenshot).
async function see(question, jpeg, cfg, what = 'camera') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-look-'));
  const file = path.join(dir, 'look.jpg');
  fs.writeFileSync(file, jpeg);
  const ask = `This image is ${what === 'screen' ? "a screenshot of the user's screen" : what === 'picture' ? 'a picture the user shared with you (often a screenshot)' : "a photo from the user's webcam, so the user is probably in it"}.
Answer ${cfg.name}'s question in one to three short spoken sentences, no markdown. If text is visible and relevant, read it out accurately.
Question: ${question || 'What do you see?'}`;
  try {
    const cloudSee = which => askChat(which, cfg, [{ role: 'user', content: [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + jpeg.toString('base64') } }] }], { vision: true, maxTokens: 400, timeoutMs: 60000 }).then(t => t.trim());
    if (CLOUD[cfg.brain]) return cloudSee(cfg.brain);
    if (cfg.brain === 'api' && cfg.anthropicApiKey) {
      return (await askAPI([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } }, { type: 'text', text: ask }], cfg, 400)).trim();
    }
    if (cfg.brain === 'codex') return String(await askCodex(ask, { image: file })).trim();
    try {
      const out = await askClaudeCode(`Use the Read tool to open the image file "look.jpg" in the current folder.\n\n${ask}`, cfg,
        ['--allowedTools', 'Read', '--max-turns', '4'], { cwd: dir, timeoutMs: 90000 });
      return String(out).trim();
    } catch (e) { const backup = cloudFor(cfg); if (!backup) throw e; return cloudSee(backup); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Turn a meeting transcript into notes.
async function meetingNotes(meeting, cfg) {
  const prompt = `Write meeting notes in Markdown from this transcript.
Channels: "You" is ${cfg.name} (the user's microphone). "Call" is the other people, heard through the PC speakers. "Room" is a single microphone that may contain everyone.
If the user had no headphones, the "You" channel may contain echoes of "Call" lines: ignore duplicates.
Speech recognition makes mistakes: fix obvious ones from context, never invent facts.

Use exactly these sections, skipping any that would be empty:
# <a short title for the meeting>
**Date:** ${new Date(meeting.start).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' })} · **Length:** ${Math.max(1, Math.round(meeting.duration() / 60000))} min${meeting.app ? ` · **On:** ${meeting.app}` : ''}
## Summary (3-5 sentences)
## Key points
## Decisions
## Action items (a checklist: "- [ ] who: what (by when)")
## Open questions
${meeting.highlights.length ? `\nThe user asked to highlight these:\n${meeting.highlights.map(h => '- ' + h.text).join('\n')}\n` : ''}
Transcript:
${meeting.text()}`;
  const out = await complete(prompt, cfg, { maxTokens: 3000, timeoutMs: 240000 });
  return String(out).trim();
}

// Radar: uses Claude Code with web search to scan what you asked it to watch.
async function radar(cfg, memory) {
  const prompt = `You are Jarvis's radar for ${cfg.name}. Search the web now for the latest on each of these:
${cfg.radar.watch.map(w => '- ' + w).join('\n')}
What you know about the user: ${memory.facts.join('; ') || 'nothing yet'}.
Only report things that changed in the last few hours AND matter enough to interrupt someone (a big price move, a deadline, a risk, a clear opportunity).
Reply with only JSON: {"alerts":[{"title":string,"detail":string,"level":"red"|"amber"}]}. Use an empty list if nothing is worth interrupting for.`;
  const raw = await askClaudeCode(prompt, cfg, ['--allowedTools', 'WebSearch', 'WebFetch', '--max-turns', '10'], { timeoutMs: 240000 });
  const data = extractJSON(raw);
  return Array.isArray(data?.alerts) ? data.alerts.slice(0, 3) : [];
}

// Deep task: hands a bigger job to Claude Code, working inside Documents\Jarvis\work.
async function deepTask(task, cfg, workDir) {
  fs.mkdirSync(workDir, { recursive: true });
  const prompt = `${task}\n\nWork inside the current folder. Save anything you produce here. When done, reply with one or two plain spoken sentences saying what you did and where the result is.`;
  const raw = await askClaudeCode(prompt, cfg, ['--allowedTools', 'WebSearch', 'WebFetch', 'Read', 'Write', 'Edit', '--max-turns', '30'], { timeoutMs: 600000, cwd: workDir })
    .catch(e => `I couldn't finish that: ${e.message}`);
  return String(raw).trim().slice(0, 600);
}

module.exports = { askChat, openrouterFree, cloudFor, planFrom, liveMessage, think, see, summarize, meetingNotes, radar, deepTask, extractJSON, buildPrompt, claudeCommand };
