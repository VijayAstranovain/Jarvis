// When Jarvis may speak without being asked (incoming-message briefs, radar, security, meeting warnings, "Online").
// Only when someone is at the PC (the camera's presence check, when "Watch for me" is on), and from 11 PM to 7 AM
// only for urgent things. Anything not said is kept and said when he's back. Home danger (smoke, a leak) is always said.

const isNight = (d = new Date()) => { const h = d.getHours(); return h >= 23 || h < 7; };

// watching: the camera presence check is on (Settings: camera on and "Watch for me"). Off: today's behaviour (no check).
// present: the presence check saw someone. who (optional, from face recognition): 'owner' | 'family' | 'unknown' | ''.
// private: the item is his own (messages, his updates): only for him, never read to family or a stranger.
function decide({ watching = false, present = true, urgent = false, danger = false, now = new Date(), who = '', private: mine = false } = {}) {
  if (danger) return { speak: true };
  if (isNight(now) && !urgent) return { speak: false, why: 'night' };
  if (watching && !present) return { speak: false, why: 'away' };
  if (who === 'unknown') return { speak: false, why: 'someone I don\'t know' };
  if (who === 'family' && mine) return { speak: false, why: 'not his own face' };
  return { speak: true };
}

// The things not said yet, oldest first; each may expire (a meeting warning after the meeting starts).
function createHold({ max = 20 } = {}) {
  let items = [];
  const live = now => (items = items.filter(i => !(i.until && i.until <= now)));
  return {
    add(item, now = Date.now()) {
      live(now);
      if (!item || !item.text || items.some(i => i.text === item.text)) return;
      items.push({ at: now, ...item });
      if (items.length > max) items = items.slice(-max);
    },
    // Takes out (and returns) the items ok(item) allows; the rest stay.
    take(ok = () => true, now = Date.now()) {
      live(now);
      const out = items.filter(ok);
      items = items.filter(i => !out.includes(i));
      return out;
    },
    size: (now = Date.now()) => live(now).length
  };
}

// One short thing to say for what was kept: the first three, then how many more are on screen.
function combine(items) {
  const texts = (items || []).map(i => String(i.text).trim().replace(/([^.!?])$/, '$1.'));
  if (!texts.length) return '';
  if (texts.length === 1) return texts[0];
  const more = texts.length > 3 ? ` And ${texts.length - 3} more.` : '';
  return `While you were away: ${texts.slice(0, 3).join(' ')}${more}`;
}

module.exports = { isNight, decide, createHold, combine };
