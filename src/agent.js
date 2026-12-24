// The agent loop (docs/ASSISTANT.md): one goal, any tool. The brain picks one action at a time from everything
// Jarvis can do, sees what came back, and picks the next, until the goal is met or it needs Vijay. Reading and
// looking are just done; anything that speaks for him or can't be undone goes through the trust policy (asks).
// It ends with a short summary he can hear: what was done, what was found, what waits for him.
//
// Pure: the brain (think), the tools (execute) and the OK (approve) are given, so it is tested without Windows.

const { extractJSON } = require('./brain');
const trust = require('./trust');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function agentPrompt({ goal, context = '', catalog, steps, name = 'sir', stepsLeft }) {
  return [
    `You are Jarvis, ${name}'s assistant on his Windows PC, working on a task by yourself, one step at a time.`,
    `Task: ${goal}`,
    context ? `\nWhat you know:\n${context}` : '',
    '\nTools (one per step, as {"type": ..., fields}):',
    catalog,
    '\nHow to work:',
    '- Find things out before you answer: search GitHub, open the website, read the mail. Never guess a fact you can check.',
    '- A question about the world (best product, prices, news, comparisons): web_answer first; it reads several sites at once. Use the browser only for what that cannot answer.',
    '- Any app on this PC: operate_screen with that app (whatsapp, chrome, excel …). Websites he is already signed into: operate_screen with app "chrome" (his own browser).',
    '- Code changes: code_change. Phone messages, memory across days, routines: hermes.',
    '- Anything that sends, posts, pays, deletes or speaks for him is checked with him for you: just choose it when it is right.',
    '- Never type passwords or one-time codes; if a sign-in is needed, stop and say so.',
    `- At most ${stepsLeft} more steps. Stop as soon as the task is done or only he can continue.`,
    steps.length ? `\nDone so far:\n${steps.map((s, i) => `${i + 1}. ${s.label} → ${s.status}${s.out ? ': ' + clip(s.out, 400) : ''}`).join('\n')}` : '',
    '\nReply with JSON only, one of:',
    '{"thought": "why, in a few words", "action": {"type": "...", ...}}',
    '{"done": true, "summary": "one to three spoken sentences, said like a person: the verdict first with a small reaction (Good news, sir: …; Hmm, nothing under budget, but …), then what you found and anything that waits for him. Don\'t read his task back or list the steps you took.", "tell": true}',
    '("tell": false only when nothing happened that he needs to hear about.)'
  ].filter(Boolean).join('\n');
}

// deps: think(prompt) -> text; execute(action) -> result text; normalize(list) -> list; describe(action) -> label;
// approve(action, label, why) -> boolean (his OK); rules() -> trust rules; catalog() -> tools text; log
function createAgent({ think, execute, normalize, describe, approve, rules = () => [], catalog, log = () => {}, name = () => 'sir', maxSteps = 20 }) {
  return {
    async run({ goal, context = '', tools = null, stopped = () => false }) {
      const steps = [];
      for (let i = 0; i < maxSteps; i++) {
        let raw;
        if (stopped()) return { done: false, summary: 'Stopped, as you asked.', tell: false, steps };
        try { raw = await think(agentPrompt({ goal, context, catalog: catalog(tools), steps, name: name(), stepsLeft: maxSteps - i })); }
        catch (e) { return { done: false, summary: `I couldn't finish: my brain didn't answer (${clip(e.message, 120)}).`, tell: true, steps }; }
        const r = extractJSON(String(raw || '')) || {};
        if (r.done) return { done: true, summary: clip(r.summary || 'Done.', 600), tell: r.tell !== false, steps };
        const [a] = normalize([r.action]);
        if (!a || (tools && !tools.includes(a.type))) { steps.push({ label: `(unusable step: ${clip(JSON.stringify(r.action || r), 80)})`, status: 'skipped' }); continue; }
        if (stopped()) return { done: false, summary: 'Stopped, as you asked.', tell: false, steps };
        const label = describe(a).split('\n')[0];
        const d = trust.decide(a, rules());
        if (d.ask) {
          const ok = await approve(a, describe(a), d.why).catch(() => false);
          if (!ok) { steps.push({ label, status: 'he said no' }); log(`agent: ${label}: not approved`); continue; }
        }
        try {
          const out = await execute(a);
          steps.push({ label, status: 'done', out: clip(out ?? '', 1500) });
          log(`agent: ${label}: done`);
        } catch (e) {
          steps.push({ label, status: 'failed', out: clip(e.message, 300) });
          log(`agent: ${label}: failed: ${e.message}`);
        }
      }
      const did = steps.filter(s => s.status === 'done').map(s => s.label);
      return { done: false, summary: `I stopped after ${maxSteps} steps without finishing. ${did.length ? 'Done so far: ' + did.slice(-3).join('; ') + '.' : ''}`.trim(), tell: true, steps };
    }
  };
}

module.exports = { createAgent, agentPrompt };
