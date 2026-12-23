// Secrets never go to a cloud AI (idea from Open Ultron, Apache-2.0). Jarvis reads his messages, mail and
// notifications; bank OTPs, card numbers, passwords and API keys in them are hidden before any text leaves the PC
// for Groq, OpenRouter, OpenAI or Claude. The brain sees "[OTP hidden]" and can say there is one, never what it is.
// The brain on this PC (Ollama/Magnitude) gets the text as it is: it never leaves the machine.

// Luhn check, so order numbers and phone numbers aren't mistaken for cards.
function luhn(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g   // signed tokens (JWT)
];
const OTP_WORDS = '(?:otp|one[ -]?time (?:password|passcode|pin|code)|verification code|security code|login code|sign[- ]?in code|auth(?:entication)? code|passcode|2fa code|confirmation code|your code|code is|code:)';
// "OTP is 482913", "482913 is your OTP", "Use 4829 to verify", "code: 48-29-13"
const OTP_AFTER = new RegExp(`(${OTP_WORDS}[^\\d\\n]{0,30}?)(\\d[\\d -]{2,9}\\d)(?!\\d)`, 'gi');
const OTP_BEFORE = new RegExp(`(?<!\\d)(\\d{4,8})(\\s+(?:is|as)\\s+(?:your|the)\\s+[^\\n]{0,40}?${OTP_WORDS.slice(0, -1)}|otp|code))`, 'gi');
const OTP_USE = /\b(use|enter)\s+(\d{4,8})\s+(to|as|for)\b/gi;

function redact(input) {
  let text = String(input ?? ''), count = 0;
  const hit = label => { count++; return label; };
  for (const re of KEYS) text = text.replace(re, () => hit('[key hidden]'));
  // "password: xyz", "pwd = xyz", "PIN is 1234", "UPI PIN 1234"
  text = text.replace(/\b(password|passwd|pwd|pass ?code|m?pin|upi pin|atm pin|cvv|cvc)(\s*(?:is|:|=|-)?\s*)(?!\[)(\S{3,64})/gi,
    (m, k, sep, v) => /^(hidden|reset|change|changed|expired|expires|for|of|to|and|the|your|a|an|was|will|has|is)$/i.test(v) ? m : k + sep + hit('[hidden]'));
  // Card numbers: 13-19 digits, spaces or dashes allowed, passing the Luhn check.
  text = text.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, m => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && luhn(d) ? hit('[card number hidden]') : m; });
  // Aadhaar (12 digits in fours) after card numbers (a card's first 12 digits look the same).
  text = text.replace(/(?<![\d-])\d{4}[ -]\d{4}[ -]\d{4}(?![ -]?\d)/g, () => hit('[Aadhaar hidden]'));
  // Bank account numbers written out in full.
  text = text.replace(/\b(a\/?c(?:count)?\.?\s*(?:no\.?|number|num)?\s*[:#-]?\s*)(\d{9,18})\b/gi, (m, k) => k + hit('[account number hidden]'));
  text = text.replace(OTP_AFTER, (m, pre, code) => code.replace(/\D/g, '').length >= 4 && code.replace(/\D/g, '').length <= 8 ? pre + hit('[OTP hidden]') : m);
  text = text.replace(OTP_BEFORE, (m, code, rest) => hit('[OTP hidden]') + rest);
  text = text.replace(OTP_USE, (m, a, code, b) => `${a} ${hit('[OTP hidden]')} ${b}`);
  return { text, count };
}

// Chat messages ({role, content}) for a cloud model; images and other parts pass through.
function redactMessages(messages) {
  let count = 0;
  const out = messages.map(m => {
    if (typeof m.content === 'string') { const r = redact(m.content); count += r.count; return { ...m, content: r.text }; }
    if (Array.isArray(m.content)) return { ...m, content: m.content.map(p => p && p.type === 'text' ? (() => { const r = redact(p.text); count += r.count; return { ...p, text: r.text }; })() : p) };
    return m;
  });
  return { messages: out, count };
}

module.exports = { redact, redactMessages, luhn };
