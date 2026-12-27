// Things he changes by voice (26 Dec): which brain Jarvis thinks with, how funny he is, and whether he says each step.
const BRAINS = { 'claude-code': 'Claude', codex: 'ChatGPT', groq: 'Groq', openrouter: 'OpenRouter', local: 'the brain on this PC', api: 'the Claude API' };
function brainOf(words) {
  const t = String(words || '').toLowerCase();
  if (/\b(local|offline|own|this pc|on my pc|on the pc|private|ollama|qwen)\b/.test(t)) return 'local';
  if (/\bgroq\b|\bgrok\b|\bfast(?:est)?\b/.test(t)) return 'groq';
  if (/\bopen ?router\b|\bfree\b/.test(t)) return 'openrouter';
  if (/\bchat ?gpt\b|\bgpt\b|\bcodex\b|\bopen ?ai\b/.test(t)) return 'codex';
  if (/\bapi\b/.test(t)) return 'api';
  if (/\b(claude|cloud|normal|usual|best|smart(?:est)?|main)\b/.test(t)) return 'claude-code';
  return '';
}
// Can this brain be used now? '' when yes, else what is missing.
function missing(brain, cfg, { hasClaude = () => true, hasCodex = () => true, localUp = true } = {}) {
  if (brain === 'groq') return cfg.groqApiKey ? '' : 'I need a free Groq key for that. Add it in Settings, Brain.';
  if (brain === 'openrouter') return cfg.openrouterApiKey ? '' : 'I need an OpenRouter key for that. Add it in Settings, Brain.';
  if (brain === 'api') return cfg.anthropicApiKey ? '' : 'I need a Claude API key for that. Add it in Settings, Brain.';
  if (brain === 'codex') return hasCodex() ? '' : "ChatGPT isn't connected on this PC. Codex has to be installed and signed in first.";
  if (brain === 'claude-code') return hasClaude() ? '' : "Claude isn't connected on this PC. Open Settings, Brain, and connect it.";
  if (brain === 'local') return localUp ? '' : "The brain on this PC isn't running. Open Settings, Brain, to set it up.";
  return 'I don\'t have a brain by that name. I can use Claude, ChatGPT, Groq, OpenRouter or the one on this PC.';
}
// "Humour to 65", "be funnier", "stop joking". now: the level he is at.
function level(words, now = 60) {
  const t = String(words || '').toLowerCase(), n = t.match(/(\d{1,3})/);
  if (n) return Math.min(100, Number(n[1]));
  if (/\b(off|zero|none|no|stop|serious)\b/.test(t)) return 0;
  if (/\b(full|max(?:imum)?)\b/.test(t)) return 100;
  if (/\b(more|up|funnier|increase|higher)\b/.test(t)) return Math.min(100, now + 25);
  if (/\b(less|down|lower|decrease|reduce)\b/.test(t)) return Math.max(0, now - 25);
  return null;
}
function humourLine(n) {
  const v = n === undefined || n === null || n === '' ? 60 : Number(n);
  if (!Number.isFinite(v) || (v >= 45 && v <= 75)) return '';   // his usual self
  return `Humour is set to ${v} percent by him: ${v <= 5 ? 'no jokes or teasing at all, warm but plain' : v < 45 ? 'a light touch only, now and then' : v <= 90 ? 'playful, a joke or gentle tease in most replies' : 'as funny as you can be while still being right and short'}. Bad news, money and health are never joked about.`;
}
module.exports = { BRAINS, brainOf, missing, level, humourLine };
