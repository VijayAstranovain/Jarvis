// What may appear on screen (#7). By default: only the face, plus a card when he needs your OK
// (and reminders, message alerts, the meeting pill and microphone problems). Everything you said,
// his replies and his steps stay off screen unless "Show conversation" is on in Settings › Voice.
(function (root) {
  // Always shown: they need you, or tell you something you can't hear.
  const ALWAYS = new Set(['ask', 'alert', 'meeting', 'mic', 'camera']);
  // ctx: { conversation, quiet, speaks }
  //   conversation: "Show conversation" is on
  //   quiet: on a call or taking notes, so he can't speak and words are the only way to answer
  //   speaks: "Speak replies" is on
  function shows(kind, ctx) {
    const c = ctx || {};
    if (ALWAYS.has(kind)) return true;
    if (c.conversation) return true;
    switch (kind) {
      case 'reply': case 'error': return Boolean(c.quiet) || c.speaks === false;   // otherwise his voice says it
      case 'heard': case 'working': return Boolean(c.quiet);
      default: return false;   // steps, history, the photo he took
    }
  }
  const api = { shows, ALWAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JarvisOnScreen = api;
})(this);
