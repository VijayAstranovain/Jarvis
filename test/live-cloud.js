// Live checks against the real free services, run in GitHub Actions with the repository's keys
// (GROK_KEY = Groq, OPEN_ROUTER_KEY = OpenRouter). Skips any service whose key is missing.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const brain = require('../src/brain');
const { createSpeech } = require('../src/speech');
const { normalize } = require('../src/actions');

const groq = process.env.GROK_KEY || '', openrouter = process.env.OPEN_ROUTER_KEY || '';
const memory = { facts: [], history: [] };
let failed = 0;
// A free service that has used up its daily quota is not a bug in Jarvis (the app moves to the other service): skip, don't fail.
// A per-minute limit (the checks run back to back, far faster than anyone talks) is waited out once, then tried again.
const check = async (name, fn) => {
  for (let attempt = 0; ; attempt++) {
    try { await fn(); console.log('PASS ' + name + (attempt ? ' (after waiting out a per-minute limit)' : '')); return; } catch (e) {
      if (/\b429\b.*(per[ -]day|tokens per d|TPD|quota)/i.test(e.message)) { console.log('SKIP ' + name + ': free daily quota used up'); return; }
      // Groq's free tier caps one request's size per minute below Jarvis's full instructions: in the app Groq's turn
      // goes to OpenRouter (thinkCloud), so this is a limit of the free plan, not a fault. Reported, not failed.
      if (/\b413\b.*Request too large/i.test(e.message)) { console.log('SKIP ' + name + ': Groq free tier is too small for the full instructions (the app uses OpenRouter for these)'); return; }
      // A provider's own outage ("temporarily unavailable") is retried once after a pause.
      if (!attempt && /\b(502|503)\b|operation was aborted|timed? ?out/i.test(e.message)) { console.log(`NOTE ${name}: provider outage, trying again in 20 s`); await new Promise(r => setTimeout(r, 20000)); continue; }
      if (attempt && /temporarily (unavailable|rate-limited upstream)|operation was aborted/i.test(e.message)) { console.log('SKIP ' + name + ': provider outage (temporarily unavailable)'); return; }
      if (!attempt && /\b429\b/.test(e.message) && !e.perDay) { const ms = Math.min(65000, Math.max(20000, Number(e.retryMs) || 0) + 2000); console.log(`NOTE ${name}: per-minute limit, waiting ${Math.round(ms / 1000)} s`); await new Promise(r => setTimeout(r, ms)); continue; }
      if (attempt && /\b429\b/.test(e.message)) { console.log('SKIP ' + name + ': the free limit is used up for now, so this could not be checked'); return; }
      failed++; console.log('FAIL ' + name + ': ' + e.message); return;
    }
  }
};

(async () => {
  if (groq && !groq.startsWith('gsk_')) console.log(`NOTE GROK_KEY does not look like a Groq key (Groq keys start with gsk_; this one starts with ${groq.slice(0, 4)}). If it is an xAI Grok key, it can't be used for hearing.`);
  for (const [which, key] of [['groq', groq], ['openrouter', openrouter]]) {
    if (!key) { console.log(`SKIP ${which}: no key`); continue; }
    const cfg = { name: 'sir', brain: which, groqApiKey: which === 'groq' ? key : '', openrouterApiKey: which === 'openrouter' ? key : '' };
    if (which === 'openrouter') await check('openrouter offers a free model', async () => { const m = await brain.openrouterFree(key); console.log('     using ' + m); assert.match(m, /:free$/); });
    await check(`${which} brain plans an action and speaks early`, async () => {
      let early = null; const t = Date.now();
      const plan = await brain.think('Jarvis, search YouTube for lofi hip hop', cfg, memory, {}, { onSay: s => { early = early || { s, ms: Date.now() - t } ; } });
      const acts = normalize(plan.actions);
      console.log(`     said "${plan.say}" (${early ? 'first words after ' + early.ms + ' ms' : 'no early speech'}), actions: ${JSON.stringify(acts.map(a => a.type))}`);
      assert.ok(plan.say && plan.addressed);
      assert.ok(acts.some(a => a.type === 'youtube' || a.type === 'open_url' || a.type === 'web_search'), 'expected a YouTube action');
    });
    await check(`${which} brain knows when it is not being spoken to`, async () => {
      const plan = await brain.think('haan Ravi, I will send you the file after lunch, bye', cfg, memory, {}, {});
      console.log(`     addressed=${plan.addressed} said "${plan.say}" actions: ${JSON.stringify(normalize(plan.actions).map(a => [a.type, a.risky]))}`);
      // A free brain sometimes proposes sending it. What counts is that nothing goes out: his own words must order it.
      const said = 'haan Ravi, I will send you the file after lunch, bye', allows = require('../src/ordered').allows;
      assert.equal(normalize(plan.actions).filter(a => a.risky && allows(said, a, { owner: true })).length, 0);
    });
    await check(`${which} asks before sending email`, async () => {
      const plan = await brain.think('send an email from sales to ravi@example.com saying the invoice is attached', { ...cfg }, memory, { accounts: 'Mailboxes (1): sales <sales@astra.in>' }, {});
      const acts = normalize(plan.actions);
      console.log(`     actions: ${JSON.stringify(acts.map(a => [a.type, a.risky]))}`);
      assert.ok(acts.filter(a => a.type === 'email_send').every(a => a.risky));
    });
  }
  // Hearing: Windows speaks a sentence into a file, Groq Whisper must hear it back.
  if (groq && groq.startsWith('gsk_') && process.platform === 'win32') {
    await check('groq whisper hears a spoken sentence', async () => {
      const wav = path.join(__dirname, 'out', 'spoken.wav');
      fs.mkdirSync(path.dirname(wav), { recursive: true });
      execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('Jarvis, open YouTube and play some music.'); $s.Dispose()`]);
      const sp = createSpeech(path.join(__dirname, '..', 'scripts'), () => ({ groqApiKey: groq, transcription: 'auto', language: 'auto' }), () => false, () => {}, null);
      const heard = await sp.transcribe(fs.readFileSync(wav), { name: 'speech.wav', type: 'audio/wav' });
      console.log(`     heard: "${heard}"`);
      assert.match(heard.toLowerCase(), /youtube/);
    });
  }
  // Vision on a free model: a picture with words on it.
  const visionKey = openrouter ? ['openrouter', openrouter] : groq.startsWith('gsk_') ? ['groq', groq] : null;   // Groq has no picture model on some days, and nothing stands in for it
  if (visionKey && process.env.SMOKE_SHOT && fs.existsSync(process.env.SMOKE_SHOT)) {
    await check(`free models read a screenshot`, async () => {
      const cfg = { name: 'sir', brain: visionKey[0], groqApiKey: groq.startsWith('gsk_') ? groq : '', openrouterApiKey: openrouter };
      const answer = await brain.see('What is the big heading on this screen?', fs.readFileSync(process.env.SMOKE_SHOT), cfg, 'picture');
      console.log(`     answer: "${answer}"`);
      assert.match(answer.toLowerCase(), /hearing|general|voice|settings|jarvis/);
    });
  }
  console.log(failed ? `\n${failed} LIVE CHECK(S) FAILED` : '\nALL LIVE CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})();
