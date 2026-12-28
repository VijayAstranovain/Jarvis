// The brain he picks goes first and does everything. When it fails (limit used up, signed out, no answer), his other
// subscriptions step in at once, so Jarvis never goes dead (27 Dec: "I want a fallback, everything when it failed").
// It is never hidden: onStandIn says which one is standing in, once per outage, and the chosen one is tried again soon.
const ORDER = ['claude-code', 'codex', 'groq', 'openrouter', 'api', 'local'];
const KEY = { groq: 'groqApiKey', openrouter: 'openrouterApiKey', api: 'anthropicApiKey' };
const has = (b, cfg) => b === 'local' ? Boolean(cfg.localBrain) : KEY[b] ? Boolean(cfg[KEY[b]]) : true;   // Claude and ChatGPT: tried, and skipped for a while when they aren't on this PC
function chain(cfg, only = null) {
  const first = cfg.brain || 'claude-code', list = [first, ...(cfg.backupBrains === false ? [] : ORDER.filter(b => b !== first && has(b, cfg)))];
  return only ? list.filter(b => only.includes(b)) : list;
}
const MISSING = /ENOENT|not recognized|command not found|is not installed|cannot find/i, SPENT = /limit|quota|429|credit|unauthori|401|403|log ?in|sign(?:ed)? ?(?:in|out)|billing|expired/i;
const restFor = e => MISSING.test(e.message) ? 30 * 60000 : SPENT.test(e.message) ? 10 * 60000 : 45000;
function createBackup({ now = () => Date.now(), log = () => {}, onStandIn = () => {} } = {}) {
  const down = {}; let told = '';
  const api = {
    log, onStandIn,
    reset() { for (const k of Object.keys(down)) delete down[k]; told = ''; },
    // fn(cfgForThatBrain, brain, hasMore) for each brain until one answers. A brain that just failed waits at the back.
    async run(cfg, fn, { only = null } = {}) {
      const all = chain(cfg, only), t = now(), up = all.filter(b => !(down[b] > t)), list = up.length ? [...up, ...all.filter(b => !up.includes(b))] : all;
      if (!list.length) throw new Error('no brain on this PC can do that');
      let first = null, why = '';
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        try {
          const out = await fn(b === cfg.brain ? cfg : { ...cfg, brain: b }, b, i + 1 < list.length);
          delete down[b];
          const mine = cfg.brain || 'claude-code';
          if (b === mine) told = ''; else if (all.includes(mine) && told !== mine + b) { told = mine + b; try { api.onStandIn(mine, b, why); } catch {} }
          return out;
        } catch (e) {
          if (e.message === 'cancelled') throw e;
          if (!first || b === cfg.brain) { first = e; why = e.message; }
          down[b] = now() + restFor(e); api.log(`brain ${b} failed: ${String(e.message).slice(0, 160)}${i + 1 < list.length ? `; ${list[i + 1]} steps in` : ''}`);
        }
      }
      throw first;
    }
  };
  return api;
}
module.exports = { createBackup, chain, ORDER };
