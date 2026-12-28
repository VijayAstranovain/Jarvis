// ChatGPT, kept awake: one `codex app-server` that stays running, so an answer doesn't wait for a cold start each time
// (27 Dec log: 24 seconds to his first word). It uses his own ChatGPT sign-in. JSON messages, one per line.
// Same shape as the Claude one in src/live.js: ask() for the conversation, once() for a single job or a picture.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { partialSay, createSentenceStream } = require('./lag');
const { systemPrompt } = require('./live');
const INFO = { usageLimitExceeded: 'usage limit used up', rateLimitExceeded: 'rate limit', unauthorized: 'not signed in (401)', serverOverloaded: 'overloaded', modelNotFound: 'model not found' };
const EFFORTS = ['minimal', 'low', 'none', 'medium'];

function createCodexLive({ command = () => 'codex', args = [], getConfig, log = () => {}, version = '0', threadExtra = {}, firstMs = 20000, instructions = systemPrompt } = {}) {
  let proc = null, up = null, buf = '', seq = 0, calls = new Map(), turns = new Map(), chat = null, now = null, modelList = null;
  const work = () => { const d = path.join(os.tmpdir(), 'jarvis-chatgpt'); fs.mkdirSync(d, { recursive: true }); return d; };   // an empty folder: it talks, it doesn't look around his files
  const send = m => { if (!proc) throw new Error('ChatGPT stopped'); proc.stdin.write(JSON.stringify(m) + '\n'); };
  const rpc = (method, params, ms = 30000) => new Promise((resolve, reject) => {
    const id = ++seq, timer = setTimeout(() => { calls.delete(id); reject(new Error(`ChatGPT did not answer (${method})`)); }, ms);
    calls.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    try { send({ id, method, params }); } catch (e) { calls.get(id).reject(e); calls.delete(id); }
  });
  function gone(e) { proc = null; up = null; chat = null; modelList = null; for (const c of calls.values()) c.reject(e); calls.clear(); for (const t of turns.values()) t.reject(e); turns.clear(); }
  function start() {
    if (up) return up;
    let err = '';
    const p = proc = spawn(command(), ['app-server', ...args], { shell: process.platform === 'win32', windowsHide: true, cwd: work() });
    buf = '';
    p.stdout.on('data', d => { if (proc !== p) return; buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) { let m = null; try { m = JSON.parse(l); } catch { continue; } on(m); } } });
    p.stderr.on('data', d => { err = (err + d).slice(-400); });
    p.stdin.on('error', () => {});
    p.on('error', e => { if (proc === p) gone(e); });
    p.on('close', c => { if (proc === p) { log(`chatgpt closed ${c}${err ? ': ' + err.trim().slice(-200) : ''}`); gone(new Error(err.trim().split('\n').pop() || 'ChatGPT stopped')); } });
    up = (async () => { await rpc('initialize', { clientInfo: { name: 'jarvis', title: 'Jarvis', version }, capabilities: null }); send({ method: 'initialized' }); log('chatgpt is awake'); })();
    up.catch(() => {});
    return up;
  }
  function on(m) {
    if (m.id !== undefined && m.method) return send({ id: m.id, error: { code: -32601, message: 'Jarvis only takes answers here' } });   // it asks to run or change something: no
    if (m.id !== undefined) { const c = calls.get(m.id); if (!c) return; calls.delete(m.id); return m.error ? c.reject(new Error('ChatGPT: ' + (m.error.message || 'error'))) : c.resolve(m.result); }
    const p = m.params || {}, t = turns.get(p.threadId); if (!t) return;
    if (m.method === 'item/agentMessage/delta') { t.text += p.delta || ''; t.onText(t.text); }
    else if (m.method === 'item/completed' && p.item && p.item.type === 'agentMessage') t.last = String(p.item.text || '');
    else if (m.method === 'turn/started' && p.turn) t.turnId = p.turn.id;
    else if (m.method === 'turn/completed') {
      turns.delete(p.threadId); const e = p.turn && p.turn.error, out = t.last || t.text;
      if (out.trim() && !e) t.resolve(out); else { const k = e && e.codexErrorInfo; t.reject(new Error('ChatGPT: ' + ((typeof k === 'string' && INFO[k]) || (e && e.message) || 'no answer'))); }
    }
  }
  async function models() { await start(); if (!modelList) modelList = ((await rpc('model/list', { limit: 100 })).data || []).filter(x => !x.hidden); return modelList; }
  async function effortFor(model) {
    const l = await models().catch(() => []), m = l.find(x => x.model === model || x.id === model) || l.find(x => x.isDefault), can = ((m && m.supportedReasoningEfforts) || []).map(x => x.reasoningEffort || x);
    return EFFORTS.find(x => can.includes(x)) || null;
  }
  async function open(base) {
    await start(); const model = getConfig().codexModel || null;
    const r = await rpc('thread/start', { model, ephemeral: true, cwd: work(), sandbox: 'read-only', approvalPolicy: 'never', baseInstructions: base, ...threadExtra });
    return { id: r.thread.id, model, n: 0, effort: await effortFor(model || r.model) };
  }
  function turn(th, input, { onText = () => {}, timeoutMs = 90000, first = 0 } = {}) {
    return new Promise((resolve, reject) => {
      const t = { text: '', last: '', turnId: '' }, end = f => v => { clearTimeout(a); clearTimeout(b); turns.delete(th.id); f(v); };
      const late = () => { if (t.turnId) rpc('turn/interrupt', { threadId: th.id, turnId: t.turnId }).catch(() => {}); if (chat === th) chat = null; t.reject(new Error('ChatGPT took too long')); };
      const b = setTimeout(late, timeoutMs); let a = first ? setTimeout(late, first) : null;
      Object.assign(t, { onText: s => { clearTimeout(a); onText(s); }, resolve: end(resolve), reject: end(reject) });
      turns.set(th.id, t); th.n++;
      rpc('turn/start', { threadId: th.id, input, ...(th.effort ? { effort: th.effort } : {}) }).then(r => { if (r && r.turn) t.turnId = r.turn.id; }, t.reject);
    });
  }
  const textIn = s => ({ type: 'text', text: String(s), text_elements: [] });
  return {
    async ask(message, { onSay, history = '' } = {}) {
      if (now) throw new Error('busy');
      const me = now = { off: false };
      try {
        if (!chat || chat.n >= 30 || chat.model !== (getConfig().codexModel || null)) { chat = await open(instructions(getConfig())); if (history) message = `Earlier conversation:\n${history}\n\n${message}`; }
        if (me.off) throw new Error('cancelled');
        const stream = createSentenceStream(s => { if (!me.off && onSay) onSay(s); });
        const out = await turn(chat, [textIn(message)], { first: firstMs, onText: t => {
          if (!onSay || stream.ended) return; const to = t.match(/TO_ME:\s*(yes|no)/i); if (!to) return;
          if (to[1].toLowerCase() === 'no') { stream.push('', true); return; } const s = partialSay(t); if (s) stream.push(s.text, s.complete); } });
        if (me.off) throw new Error('cancelled');
        return out;
      } catch (e) { if (me.off) throw new Error('cancelled'); throw e; }
      finally { if (now === me) now = null; }
    },
    // One job on its own: a summary, notes, a look at a picture.
    async once(prompt, { image = '', timeoutMs = 120000 } = {}) {
      const th = await open('Follow the instructions in the message exactly. Answer with the result only. Do not run commands.');
      return turn(th, [textIn(prompt), ...(image ? [{ type: 'localImage', path: image }] : [])], { timeoutMs });
    },
    models,
    cancel() { if (!now) return; const me = now; now = null; me.off = true; if (chat && turns.get(chat.id)) { const t = turns.get(chat.id); if (t.turnId) rpc('turn/interrupt', { threadId: chat.id, turnId: t.turnId }).catch(() => {}); t.reject(new Error('cancelled')); } chat = null; },
    warm() { start().then(async () => { if (!chat && !now) chat = await open(instructions(getConfig())).catch(() => null); }, e => log('chatgpt: ' + e.message)); },
    stop() { chat = null; if (proc) { const p = proc; gone(new Error('cancelled')); p.kill(); } },
    forget() { chat = null; }, running: () => Boolean(proc)
  };
}
module.exports = { createCodexLive };
