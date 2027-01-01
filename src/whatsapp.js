// Sends one WhatsApp message in the app on this PC, checking with his own eyes at every step. No AI guesses here.
// 28 Dec: WhatsApp's window told Windows only "System menu", so Jarvis pressed keys blind: he typed a name behind an old
// search, pressed Enter, and his wife's message went to the chat that happened to be open. Now:
//   the old search is cleared, the name is looked for in the list, the chat is opened by a click on exactly that name,
//   the name at the top is read, the message is read back in the box, and only then Enter. Anything unclear: nothing is sent.
// `io` reads the window with Windows' own OCR and moves the real mouse; tests give it a pretend window.
const plain = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const key = s => plain(s).replace(/[1l|]/g, 'i').replace(/0/g, 'o').replace(/rn/g, 'm');   // letters OCR mixes up, on both sides
const sound = s => plain(s).replace(/ph/g, 'f').replace(/[cq]/g, 'k').replace(/ee|y/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v').replace(/z/g, 's').replace(/h/g, '').replace(/(.)\1+/g, '$1');
function near(a, b) {
  const x = sound(a), y = sound(b); if (!x || !y || Math.min(x.length, y.length) < 4) return false; if (x === y) return true;
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i]); for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return 1 - d[x.length][y.length] / Math.max(x.length, y.length) >= 0.78;
}
// "Astranova Digital Mark…" in the narrow list is the start of the full name.
const same = (seen, want) => { const s = key(seen), w = key(want); return Boolean(s) && (s === w || (/(\u2026|\.{2,})\s*$/.test(seen) && s.length >= 8 && w.startsWith(s))); };
const words = s => (String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []);
const CHIP = /^(all|unread(?: ?\d+)?|favou?rites|groups(?: ?\d+)?)$/i, BOX = /^[I|l1!.,'\s]{0,2}type a (?:message|reply)/i, HINT = /search or start|start a new chat/i;

// Where things are: the row of filters (All, Unread, Favourites, Groups) spans the chat list. Below it is the list;
// above it and to its right is the name of the open chat; to its right is the conversation.
function layout(seg) {
  const c = seg.filter(s => CHIP.test(s.text.trim())), row = c.map(a => c.filter(b => Math.abs(a.y - b.y) <= Math.max(10, (a.y2 - a.y1) || 0))).sort((a, b) => b.length - a.length)[0] || [];
  if (row.length < 2) return null;
  const y = Math.round(row.reduce((n, s) => n + s.y, 0) / row.length), x2 = Math.max(...row.map(s => s.x2)), h = Math.max(...row.map(s => s.y2 - s.y1), 8);
  const list = seg.filter(s => s.y > y + h && s.x1 < x2).sort((a, b) => a.y - b.y), cut = list.find(s => /^messages$/i.test(s.text.trim()));
  return { list: cut ? list.filter(s => s.y < cut.y) : list, search: seg.filter(s => s.y < y - h / 2 && s.x1 < x2), top: seg.filter(s => s.y < y && s.x1 > x2), right: seg.filter(s => s.x1 > x2), box: seg.find(s => s.x1 > x2 && s.y > y && BOX.test(s.text.trim())) || null };
}

function createWhatsApp({ io, ask = async () => false, names = {}, saveName = () => {}, log = () => {} }) {
  const stop = why => { const e = new Error(`${why} Nothing was sent.`); e.unsent = true; return e; };
  async function see(what, good = () => true, tries = 4) {
    let last = null;
    for (let i = 0; i < tries * 2; i++) {
      if (io.stopped && io.stopped()) throw stop('I stopped.');
      last = layout(await io.read()) || last; if (last && good(last)) return last; await io.wait(300);
    }
    log(`whatsapp: ${what} not seen`); return last;
  }
  let before = null;
  async function search(text) {
    const was = before ? key(before.list.map(s => s.text).join('')) : ''; await io.keys('ctrl+f'); await io.wait(150); await io.keys('ctrl+a'); await io.wait(60); await io.paste(text); await io.wait(300);
    // 31 Dec: the little search picture is read as a letter in front of the name ("O TOM"), so "exactly TOM" never came true.
    // His words may have up to two stray letters around them. If they can't be read at all: the "Search or start a new chat"
    // hint is gone and the message box is still empty, so they did land in the search. The chat itself is still checked by name.
    const k = key(text), at0 = s => { const x = key(s.text), i = x.indexOf(k); return i >= 0 && i <= 2 && x.length - k.length <= 3; };
    const ok = v => v.search.some(s => at0(s) || (k.length > 14 && key(s.text).slice(0, 17).includes(k.slice(0, 14)))) || (Boolean(v.box) && !v.search.some(s => HINT.test(s.text)))
      // 31 Dec: "the name came up, but he didn't click": the results changed and exactly this name is in them. That is enough.
      || (was && key(v.list.map(s => s.text).join('')) !== was && v.list.some(s => same(s.text, text)));
    // The results can come a moment after the words: wait for the list to change before trusting a place in it.
    const settle = async v => { for (let i = 0; i < 9 && was && key(v.list.map(s => s.text).join('')) === was; i++) { await io.wait(300); const n = layout(await io.read()); if (n) v = n; } return v; };
    let v = await see('the search', ok); if (v && ok(v)) return before = await settle(v);
    // The keys did not reach the search box: click it and try once more.
    const at = v && v.search.filter(s => !/^(chats|whatsapp)$/i.test(s.text.trim())).sort((a, b) => b.y - a.y)[0]; if (!at) throw stop("I can't read WhatsApp's window.");
    await io.click(at.x, at.y); await io.wait(200); await io.keys('ctrl+a'); await io.paste(text); await io.wait(300);
    v = await see('the search', ok); if (v && ok(v)) return before = await settle(v);
    log('whatsapp: the search row reads ' + JSON.stringify((v ? v.search : []).map(s => s.text).slice(0, 6)));
    // The search doesn't work, but the chat may be right there in the list.
    if (v && v.list.some(s => same(s.text, text))) return v;
    throw stop("I couldn't search in WhatsApp.");
  }
  const typed = (v, text) => { if (v.box) return false; const want = words(text).slice(-10); if (!want.length) return true; const got = new Set(v.right.flatMap(s => words(s.text))); return want.filter(w => got.has(w)).length / want.length >= 0.6; };
  async function press(text, who) {
    // Read back once more, right before Enter: the right chat and the right words.
    const v = await see('the message in the box', x => typed(x, text) && (!who || x.top.some(s => same(s.text, who))));
    if (!v || !typed(v, text)) throw stop("I couldn't read my message in the box.");
    if (who && !v.top.some(s => same(s.text, who))) throw stop(`The chat at the top isn't ${who} any more.`);
    if (io.stopped && io.stopped()) throw stop('I stopped.');
    await io.keys('enter'); await io.wait(300);
    const after = await see('the empty box', x => Boolean(x.box)); return Boolean(after && after.box);
  }
  async function send(who, text) {
    const said = String(who || '').trim(), body = String(text || '').trim(); if (!said || !body) throw stop(said ? 'There is no message.' : 'Who should it go to?');
    let name = names[plain(said)] || said; await io.open();
    let v = await see('WhatsApp', undefined, 8); if (!v) throw stop("I can't read WhatsApp's window. Is it open and signed in?"); before = v; let spelt = '';
    v = await search(name); let hit = v.list.filter(s => same(s.text, name));
    const bare = name.replace(/[ .]+/g, '');   // "Tom" may be saved as "T O M": WhatsApp's search needs it the way it is saved
    if (!hit.length && /^\p{L}{2,5}$/u.test(bare)) for (const other of [[...bare].join(' '), bare]) { if (hit.length || other.toLowerCase() === name.toLowerCase()) continue; v = await search(other); hit = v.list.filter(s => same(s.text, name)); if (hit.length) spelt = other; }
    if (!hit.length) { v = await see(name, x => x.list.some(s => same(s.text, name)), 3) || v; hit = v.list.filter(s => same(s.text, name)); }
    if (!hit.length) {   // spelled differently in his contacts: look by the first name, and ask before using a near one
      const first = name.split(/\s+/)[0]; if (plain(first).length >= 3 && plain(first) !== plain(name)) v = await search(first);
      const close = [...new Map(v.list.filter(s => near(s.text, name)).map(s => [plain(s.text), s.text.trim()])).values()];
      if (close.length !== 1) throw stop(close.length ? `I found ${close.slice(0, 3).join(' and ')}. Which one is it?` : `There is no chat called ${name} in WhatsApp. How is it saved?`);
      if (!await ask(`I don't see ${name}, but there is ${close[0]}. Is that the one?`)) throw stop('Okay.');
      name = close[0]; names[plain(said)] = name; saveName(names); hit = v.list.filter(s => same(s.text, name));
    }
    if (hit.length > 1) throw stop(`There are ${hit.length} chats called ${name}. Rename one, or tell me the number.`);
    const right = x => x.top.some(s => same(s.text, name));
    for (let k = 0; k < 3; k++) {   // the list moved under the click: look again where the name is now (nothing is typed yet)
      await io.click(hit[0].x, hit[0].y); await io.wait(350); v = await see('the name at the top', right, k ? 4 : 3); if (v && right(v)) break;
      const now = v ? v.list.filter(s => same(s.text, name)) : []; if (now.length !== 1) break; hit = now;
    }
    if (!v || !right(v)) throw stop(`I opened a chat but the name at the top isn't ${name}.`);
    if (!v.box) { v = await see('the message box', x => Boolean(x.box) && right(x), 2) || v; if (!v.box && !await ask(`There is something half written in ${name}'s chat. Shall I replace it?`)) throw stop('Okay.'); }
    if (v.box) { await io.click(v.box.x, v.box.y); await io.wait(120); }
    await io.keys('ctrl+a'); await io.paste(body); await io.wait(200);
    const sure = await press(body, name); if (sure && spelt && !names[plain(said)]) { names[plain(said)] = spelt; saveName(names); }   // next time he looks for it the way it is saved
    log(`whatsapp: ${sure ? 'sent' : 'pressed send, not confirmed'} to ${name}`);
    return sure ? `Sent to ${name} on WhatsApp.` : `I pressed send in ${name}'s chat, but I couldn't see it go. Please have a look.`;
  }
  // By number: WhatsApp itself opens that person's chat with the words already in the box.
  async function sendTo(number, text) {
    await io.open(`whatsapp://send?phone=${number}&text=${encodeURIComponent(text)}`); await io.wait(2500);
    return await press(text, '') ? `Sent to ${number} on WhatsApp.` : `I pressed send for ${number}, but I couldn't see it go. Please have a look.`;
  }
  return { send, sendTo };
}
// The real window: read with Windows' own OCR, a real click, and keys only while WhatsApp is the window in front.
function windowsIo({ ps, S, combo, copy, open, hands = null, stopped = () => false, app = 'whatsapp' }) {
  const wait = ms => new Promise(r => setTimeout(r, ms)), act = hands ? hands.run : ps, look = hands ? hands.look : ps;
  // What the screen says can hold odd characters that would break the list he gets.
  const parse = out => [].concat(JSON.parse(String(out).trim().replace(/[\u0000-\u001f]+/g, ' ') || '[]') || []).filter(w => w && String(w.text || '').trim());
  return {
    stopped, wait,
    open: async url => { await open(url || 'whatsapp://'); await wait(url ? 1500 : 600); },
    read: async () => parse(await look(S.ocr(app, true), 90000)),
    click: (x, y) => act(S.clickPx(x, y), 60000),
    keys: c => act(S.keys(app, combo(c), true), 60000),
    paste: async t => { await copy(t); await act(S.keys(app, '^v', true), 60000); }
  };
}
module.exports = { createWhatsApp, windowsIo, layout, same, near, plain };
