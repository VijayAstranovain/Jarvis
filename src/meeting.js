// Meeting mode: Jarvis listens silently and keeps a transcript.
// Lines come from three channels:
//   you  - your microphone
//   call - the PC's speakers (the other people on a WhatsApp / Teams / Zoom / Meet call)
//   room - your microphone when only Windows dictation is available (can't tell people apart)
// Only YOU can give commands, and only by starting a sentence with "Jarvis".

const WAKE = /(^|[.?!]\s+|\n)\s*(?:(?:hey|ok|okay|hi)[,\s]+)?jarvis\b[\s,.:;!-]*/gi;
const NOISE = /^(thank you\.?|thanks for watching!?|you\.?|bye\.?|\.+|subtitles by.*)$/i;

// "…so the price is fixed. Jarvis, remind me to send the deck." -> { before: "…so the price is fixed.", command: "remind me to send the deck." }
function splitCommand(text) {
  let m, last = null;
  WAKE.lastIndex = 0;
  while ((m = WAKE.exec(text))) last = { index: m.index + m[1].length, end: WAKE.lastIndex };
  if (!last) return null;
  return { before: text.slice(0, last.index).trim(), command: text.slice(last.end).trim() };
}

const mentionsJarvis = text => /\bjarvis\b/i.test(text);
const isStopNotes = cmd => /\b(stop|end|finish|close|done with)\b.*\b(notes?|meeting|recording|listening|call)\b|^(that'?s all|we'?re done|stop)\.?$/i.test(cmd.trim());

function words(s) { return new Set(String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2)); }
function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let common = 0; for (const w of A) if (B.has(w)) common++;
  return common / Math.min(A.size, B.size);
}

function stamp(ms) { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
const WHO = { you: 'You', call: 'Call', room: 'Room', jarvis: 'Jarvis' };

function createMeeting({ title = 'Meeting', start = Date.now(), app = '' } = {}) {
  const lines = [];       // { t, source, text }
  const highlights = [];
  return {
    title, start, app, lines, highlights,
    add(source, text, t = Date.now()) {
      text = String(text || '').trim();
      if (!text || NOISE.test(text)) return null;
      const line = { t, source, text };
      lines.push(line);
      lines.sort((a, b) => a.t - b.t);
      return line;
    },
    mark(text) { highlights.push({ t: Date.now(), text }); },
    // Was this "Jarvis …" from your mic really the call's audio leaking into the mic?
    isEcho(text, t) {
      return lines.some(l => l.source === 'call' && Math.abs(l.t - t) < 45000 && similarity(l.text, text) >= 0.6);
    },
    // Decide what a new line means: a note, a command for Jarvis, or something to ask about.
    classify(source, text, t = Date.now()) {
      if (source === 'call' || source === 'jarvis') return { kind: 'note', note: text };   // other people can never command your Jarvis
      const split = splitCommand(text);
      if (split) {
        if (!split.command) return { kind: 'note', note: split.before };                       // just "Jarvis" on its own
        if (this.isEcho(text, t)) return { kind: 'ask', note: text, command: split.command, reason: 'echo' };
        return { kind: 'command', note: split.before, command: split.command };
      }
      if (mentionsJarvis(text)) return { kind: 'ask', note: text, command: text, reason: 'mention' };
      return { kind: 'note', note: text };
    },
    duration() { return Date.now() - start; },
    tail(chars = 2500) {
      const s = this.text();
      return s.length > chars ? '…' + s.slice(-chars) : s;
    },
    text() { return lines.map(l => `[${stamp(l.t - start)}] ${WHO[l.source] || l.source}: ${l.text}`).join('\n'); },
    sources() { return [...new Set(lines.map(l => l.source))]; }
  };
}

// The action items the notes give to Jarvis ("- [ ] Jarvis: check the GTM tags (by Friday)"): his to-do list.
function jarvisTasks(notes) {
  const sec = String(notes || '').split(/\n(?=## )/).find(x => /^## Action items/i.test(x)) || '';
  return sec.split('\n').map(l => l.match(/^\s*[-*]\s*(?:\[[ x]\]\s*)?\**([^:*]{1,40}?)\**\s*:\s*(.+)$/i)).filter(m => m && /\bjarvis\b/i.test(m[1])).map(m => m[2].trim()).filter(Boolean).slice(0, 10);
}

module.exports = { jarvisTasks, createMeeting, splitCommand, mentionsJarvis, isStopNotes, similarity, stamp };
