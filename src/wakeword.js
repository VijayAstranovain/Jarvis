// Is Jarvis being called in what Whisper heard? Covers common spellings and Hindi, Telugu, Kannada, Tamil script.
const NAME = /\b(hey |hi |ok |okay )?(jarvis|jarvees|jaarvis|jarvas|jarves|jervis|javis|jarwis|charvis|jar vis)\b|जार्विस|जारविस|జార్విస్|జార్విస|ಜಾರ್ವಿಸ್|ஜார்விஸ்/i;
// null: not called. { request: true }: called with a request ("Jarvis, are you online?"). { request: false }: just his name.
function calledIn(text) {
  const t = String(text || '');
  if (!NAME.test(t)) return null;
  const rest = t.replace(NAME, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return { request: rest.split(' ').filter(Boolean).length >= 2 };
}
module.exports = { NAME, calledIn };
