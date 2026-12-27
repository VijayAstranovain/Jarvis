// Real check: the real Codex program, kept awake by src/codexlive.js, against a pretend ChatGPT service on this machine
// (no account needed). Run: npm i -g @openai/codex && node test/codex-live.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { createCodexLive } = require('../src/codexlive');
let n = 0, efforts = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
  if (!/responses/.test(q.url)) { r.writeHead(404); return r.end('{}'); }
  n++; try { efforts.push(JSON.parse(b).reasoning.effort); } catch { efforts.push('?'); }
  const id = 'm' + n, say = `TO_ME: yes\nSAY: Good morning, sir. This is answer ${n}.\nJSON: {"actions":[],"remember":""}`, e = (t, o) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`);
  r.writeHead(200, { 'content-type': 'text/event-stream' }); e('response.created', { response: { id: 'r' + n } }); e('response.output_item.added', { output_index: 0, item: { type: 'message', role: 'assistant', id, content: [] } });
  const parts = say.match(/[\s\S]{1,14}/g); let i = 0; const t = setInterval(() => { if (i < parts.length) return e('response.output_text.delta', { item_id: id, output_index: 0, content_index: 0, delta: parts[i++] }); clearInterval(t);
    e('response.output_item.done', { output_index: 0, item: { type: 'message', role: 'assistant', id, content: [{ type: 'output_text', text: say }] } }); e('response.completed', { response: { id: 'r' + n, usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }); r.end(); }, 25);
}); });
srv.listen(0, '127.0.0.1', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-codex-')); process.env.CODEX_HOME = home; process.env.NO_PROXY = process.env.no_proxy = '127.0.0.1';
  fs.writeFileSync(path.join(home, 'config.toml'), `model_provider="mock"\n[model_providers.mock]\nname="mock"\nbase_url="http://127.0.0.1:${srv.address().port}/v1"\nwire_api="responses"\nrequires_openai_auth=false\n`);
  const c = createCodexLive({ command: () => process.env.CODEX_BIN || 'codex', getConfig: () => ({ name: 'sir' }), log: m => console.log('  ' + m) }), bad = [], ok = (v, t) => { console.log((v ? 'PASS ' : 'FAIL ') + t); if (!v) bad.push(t); };
  const done = () => { try { c.stop(); } catch {} console.log(bad.length ? 'FAIL codex-live' : 'ALL CHATGPT CHECKS PASSED'); process.exit(bad.length ? 1 : 0); };
  setTimeout(() => { ok(false, 'finished in 3 minutes'); done(); }, 180000);
  try {
    const first = []; for (let i = 0; i < 3; i++) { const t = Date.now(), heard = []; let f = 0; await c.ask('hello ' + i, { onSay: s => { f = f || Date.now() - t; heard.push(s); } }); first.push(f); if (!i) ok(heard.join(' ').startsWith('Good morning, sir.'), 'he starts speaking while it is still writing: ' + heard.join(' | ')); }
    ok(Math.max(first[1], first[2]) < 2500, `awake: first word after ${first.join(', ')} ms (the first one starts it)`);
    ok(efforts.every(x => x === 'low'), 'quick thinking for everyday talk: ' + efforts.join(','));
    const m = await c.models(); ok(m.length > 3 && m.every(x => x.model && x.displayName), `every model is listed: ${m.map(x => x.displayName).join(', ')}`);
    const p = c.ask('a long one').then(() => 'answered', e => e.message); setTimeout(() => c.cancel(), 50); ok(await p === 'cancelled', 'a newer request stops it'); ok(/answer/.test(await c.ask('again')), 'and the next one is answered');
    ok(/answer/.test(await c.once('one job')), 'a job on its own works');
  } catch (e) { ok(false, e.message); }
  done();
});
