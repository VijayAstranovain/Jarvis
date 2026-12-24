// Talk to Jarvis from your phone through Telegram (idea from Open Ultron, Apache-2.0).
// You make your own bot with @BotFather and paste its token in Settings. Jarvis then pairs with ONE Telegram chat:
// yours, by you sending the bot "/start <code>" with the code Settings shows. Every other chat is ignored.
// Your messages go through the same brain and the same rules as typing at the PC; anything risky asks you here
// ("reply yes or no") and does nothing without your yes. Replies come back as text only: nothing is said out loud
// or shown on the PC's screen, so people at home don't hear or see your messages.
const crypto = require('crypto');

const API = token => `https://api.telegram.org/bot${token}`;
const YES = /^(yes|y|ok|okay|allow|do it|haan|ha|sure)[.!]?$/i;
const NO = /^(no|n|skip|don'?t|stop|cancel|nahi|na)[.!]?$/i;

const newCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();   // 6 characters, e.g. 3F9A1C

function createTelegram({ getConfig, setConfig, log = () => {}, onMessage, fetchImpl = (...a) => fetch(...a), pollMs = 30 }) {
  let running = false, offset = 0, waiting = null, stopper = null;

  async function call(method, body) {
    const cfg = getConfig();
    const res = await fetchImpl(`${API(cfg.telegramToken)}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: stopper && stopper.signal });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok) { const e = new Error(`Telegram ${method}: ${j.description || res.status}`); e.status = res.status; throw e; }
    return j.result;
  }
  const reply = (text) => { const cfg = getConfig(); if (!cfg.telegramChatId || !text) return Promise.resolve(); return call('sendMessage', { chat_id: cfg.telegramChatId, text: String(text).slice(0, 4000) }).catch(e => log('telegram: ' + e.message)); };

  // A risky step while you're away: asked here, answered here. No answer in 3 minutes means no.
  // One question at a time: a second one waits its turn. drop: a promise that settles when it was answered at the PC.
  let line = Promise.resolve();
  function ask(question, ttl = 180000, { drop = null } = {}) { const p = line.then(() => askNow(question, ttl, drop)); line = p.catch(() => {}); return p; }
  function askNow(question, ttl, drop) {
    return new Promise(resolve => {
      if (drop) drop.then(() => { if (waiting && waiting.resolve === done) { reply('Sorted at the PC.'); done(false); } else resolve(false); });
      const timer = setTimeout(() => { if (waiting && waiting.resolve === done) waiting = null; reply('No answer, so I skipped it.'); resolve(false); }, ttl);
      function done(ok) { clearTimeout(timer); waiting = null; resolve(ok); }
      waiting = { resolve: done };
      reply(`${question}\n\nReply yes or no.`);
    });
  }

  async function handleUpdate(u) {
    const m = u.message || u.edited_message;
    if (!m || !m.chat || typeof m.text !== 'string') return;
    const cfg = getConfig(), text = m.text.trim(), chat = String(m.chat.id);
    if (!cfg.telegramChatId) {
      // Pairing: only "/start CODE" with the code shown in Settings links a chat, and only a private chat.
      const p = text.match(/^\/start\s+([A-F0-9]{6})$/i);
      if (p && cfg.telegramPairCode && p[1].toUpperCase() === String(cfg.telegramPairCode).toUpperCase() && m.chat.type === 'private') {
        setConfig({ telegramChatId: chat, telegramPairCode: '' });
        log(`telegram: paired with ${m.from && m.from.username ? '@' + m.from.username : 'a private chat'}`);
        await reply(`Paired, ${cfg.name || 'sir'}. Message me here any time. What you order, I just do; money and anything you did not order I check with you first.`);
      }
      return;
    }
    if (chat !== String(cfg.telegramChatId)) return;   // not his chat: ignored, never answered
    if (waiting) {
      if (YES.test(text)) return waiting.resolve(true);
      if (NO.test(text)) return waiting.resolve(false);
    }
    if (/^\/start\b/.test(text)) return reply('Already paired. Just type what you need.');
    try {
      await onMessage(text, { reply, ask });
    } catch (e) { log('telegram: ' + e.message); reply(`Sorry, that failed: ${e.message.slice(0, 200)}`); }
  }

  async function loop() {
    let backoff = 2000;
    while (running) {
      try {
        const updates = await call('getUpdates', { offset, timeout: pollMs, allowed_updates: ['message', 'edited_message'] });
        backoff = 2000;
        for (const u of updates) { offset = u.update_id + 1; handleUpdate(u).catch(e => log('telegram: ' + e.message)); }
      } catch (e) {
        if (!running) return;
        if (e.status === 401 || e.status === 404) { log('telegram: the bot token was refused; check it in Settings'); running = false; return; }
        log('telegram: ' + e.message);
        await new Promise(r => setTimeout(r, backoff)); backoff = Math.min(backoff * 2, 60000);
      }
    }
  }

  return {
    start() { const cfg = getConfig(); if (running || !cfg.telegramToken || cfg.telegram === false) return false; running = true; stopper = new AbortController(); loop(); return true; },
    stop() { running = false; if (stopper) stopper.abort(); stopper = null; },
    running: () => running,
    // Settings: check the token and show the bot's name.
    async check() { const me = await call('getMe'); return { username: me.username, name: me.first_name }; },
    reply, ask, handleUpdate,
    newCode
  };
}

module.exports = { createTelegram, newCode, YES, NO };
