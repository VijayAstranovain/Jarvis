// Reply lag (#1): measure each step, and get the first spoken word out as early as possible.
//   - splitSentences: speak sentence by sentence, so the voice for sentence 1 plays while sentence 2 is made
//   - createSentenceStream: while the brain is still writing, hand over each finished sentence at once
//   - createLagTimer: how long hearing, thinking and the first word took, written to jarvis.log

// "Opening Chrome. Then I'll check your mail!" -> ['Opening Chrome.', "Then I'll check your mail!"]
// Very short pieces ("Sure.") are joined to the next one, so the voice doesn't stutter.
function splitSentences(text, minLen = 12) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const parts = raw.match(/[^.!?।]+(?:[.!?।]+["'”’)]*|$)(?=\s|$)/g) || [raw];
  const out = [];
  for (const p of parts.map(s => s.trim()).filter(Boolean)) {
    if (out.length && out[out.length - 1].length < minLen) out[out.length - 1] += ' ' + p;
    else out.push(p);
  }
  return out;
}

// The first piece he says is short, so his voice for it is ready in about half the time: a long sentence is cut at a
// comma. Measured on two cores: "Your meeting with Ravi is at four," 0.6 s, the whole sentence 1.0 to 1.5 s.
function speakParts(text) {
  return splitSentences(text).flatMap((p, n) => {
    const out = []; let rest = p;
    while (rest.length > (n || out.length ? 110 : 45)) { const m = rest.slice(0, n || out.length ? 100 : 70).match(n || out.length ? /^.{40,}[,;:](?=\s)/ : /^.{12,}?[,;:](?=\s)/); if (!m || rest.length - m[0].length < 12) break; out.push(m[0]); rest = rest.slice(m[0].length).trim(); }
    return out.concat(rest);
  });
}

// The SAY line as far as it has been written (it may not have its newline yet).
function partialSay(text) {
  const m = String(text || '').match(/SAY:[ \t]*([^\n]*)(\n?)/i);
  return m ? { text: m[1].replace(/^\s+/, ''), complete: Boolean(m[2]) || /JSON:/i.test(text) } : null;
}

// Feed it the reply as it grows; emit(sentence) fires once per finished sentence, in order.
function createSentenceStream(emit, { minLen = 12 } = {}) {
  let sent = 0, ended = false;   // characters of the SAY text already handed over
  return {
    push(sayText, complete = false) {
      if (ended) return;
      const rest = String(sayText || '').slice(sent);
      if (complete) { ended = true; if (rest.trim()) emit(rest.trim()); return; }
      // A sentence is finished when its end mark is followed by a space (more is coming).
      const re = /[.!?।]+["'”’)]*\s/g;
      let m, cut = -1;
      while ((m = re.exec(rest))) { if (m.index + m[0].length >= minLen) { cut = m.index + m[0].length; break; } }
      if (cut > 0) { emit(rest.slice(0, cut).trim()); sent += cut; this.push(sayText, false); }
    },
    get ended() { return ended; }
  };
}

function createLagTimer(log = () => {}, now = () => Date.now()) {
  let marks = {};
  return {
    start(name = 'wake') { marks = { [name]: now() }; },
    // A new request starts its own count: anything from an earlier one (a first word spoken before he
    // stopped talking) is dropped, so the log never shows negative times (24 Dec).
    mark(name) {
      const t = now();
      const after = { stopped: ['heard', 'planned', 'firstWord'], heard: ['planned', 'firstWord'] }[name];
      if (after) { for (const k of after) delete marks[k]; marks[name] = t; return; }
      if (!(name in marks)) marks[name] = t;
    },
    marks: () => ({ ...marks }),
    // One line for jarvis.log, e.g. "lag: hearing 640 ms, thinking to first word 910 ms, you stopped to first word 1550 ms"
    report() {
      const m = marks, ms = (a, b) => (m[a] != null && m[b] != null && m[b] >= m[a] ? m[b] - m[a] : null);
      const parts = [];
      const hear = ms('stopped', 'heard'), think = ms('heard', 'firstWord'), total = ms('stopped', 'firstWord') ?? ms('heard', 'firstWord');
      if (hear != null) parts.push(`hearing ${hear} ms`);
      if (think != null) parts.push(`thinking to first word ${think} ms`);
      if (ms('heard', 'planned') != null) parts.push(`full plan ${ms('heard', 'planned')} ms`);
      if (total != null) parts.push(`you stopped to first word ${total} ms${total > 1500 ? ' (slow)' : ''}`);
      const line = parts.length ? 'lag: ' + parts.join(', ') : '';
      if (line) log(line);
      marks = {};
      return { line, hear, think, total };
    }
  };
}

module.exports = { speakParts, splitSentences, partialSay, createSentenceStream, createLagTimer };
