// A pretend WhatsApp window that behaves like the real one, for the tests.
function fakeWhatsApp({ chats, search = '', open = '', draft = '', quirks = {} }) {
  const w = { search, open, draft, focus: open ? 'box' : '', sel: false, sent: [], clicks: [] };
  const seg = (text, x1, y, wide = 0) => { const x2 = x1 + (wide || text.length * 8); return { text, x1, x2, x: (x1 + x2) / 2, y, y1: y - 8, y2: y + 8 }; };
  const found = () => (quirks.junk || []).concat(chats).filter(c => !w.search || c.toLowerCase().includes(w.search.toLowerCase()));
  const io = {
    wait: async () => {}, stopped: () => Boolean(w.stop), open: async url => { if (url) { w.open = 'number'; w.draft = decodeURIComponent(url.split('text=')[1]); w.focus = 'box'; } },
    read: async () => quirks.blind ? [seg('System', 5, 5)] : [seg('Chats', 45, 68), ...(quirks.noSearchText && w.search ? [] : [seg(w.search ? (quirks.icon || '') + (quirks.misread || w.search) : 'Search or start a new chat', 93, 122)]), seg('All', 58, 168), seg('Unread 57', 110, 168), seg('Favourites', 207, 168), seg('Groups 14', 308, 168),
      ...found().flatMap((c, i) => [seg(c.length > 24 ? c.slice(0, 22) + '…' : c, 95, 220 + i * 70), seg('1:36 PM', 400, 220 + i * 70), seg('see you, T O M', 95, 244 + i * 70)]),
      ...(w.open ? [seg(quirks.header || w.open, 560, 68), seg('an old message', 600, 300), ...(w.draft ? w.draft.match(/.{1,40}/g).map((l, i) => seg(l, 580, 800 + i * 18)) : [seg('Type a message', 580, 800)])] : [])],
    click: async (x, y) => { w.clicks.push([x, y]); if (y > 200 && x < 400) { const c = found()[Math.round((y - 220) / 70)]; if (c && !quirks.dead) { w.open = c; w.draft = quirks.draft || ''; w.focus = 'box'; } } else if (y > 700) w.focus = 'box'; else if (y > 100 && y < 140) w.focus = 'search'; w.sel = false; },
    keys: async k => { if (k === 'ctrl+f') { if (!quirks.noFind) w.focus = 'search'; w.sel = false; } else if (k === 'ctrl+a') w.sel = true; else if (k === 'enter') { if (w.focus === 'box' && w.open && w.draft) { w.sent.push([w.open, w.draft]); w.draft = ''; } else if (w.focus === 'search' && found()[0]) { w.open = found()[0]; w.focus = 'box'; } } },
    paste: async t => { const f = w.focus === 'search' ? 'search' : w.focus === 'box' ? 'draft' : ''; if (f) w[f] = w.sel ? t : w[f] + t; w.sel = false; if (quirks.lost) w.draft = ''; }
  };
  return { w, io };
}
module.exports = { fakeWhatsApp };
