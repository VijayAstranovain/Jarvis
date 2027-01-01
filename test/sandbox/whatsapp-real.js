// The WhatsApp hands, old and new, on a window that looks like the real one. node test/sandbox/whatsapp-real.js [whatsapp.js] [old]
const path = require('path'), { ps, comboToSendKeys } = require('../../src/actions'), { SCREEN_PS } = require('../../src/screen'), { openWhatsApp, photo } = require('./window');
const hands = process.argv[3] === 'old' ? null : require('../../src/handhost').createHandHost({ fallback: ps, log: console.log });
const which = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '../../src/whatsapp.js'), WA = require(which), tag = process.argv[3] || 'new', old = tag === 'old';
const copy = t => ps(`Set-Clipboard -Value '${t.replace(/'/g, "''")}'`, 60000), HI = "Hello, I'm Jarvis, an assistant on this PC. Nice to meet you!", LONG = 'Group 7 : Evening Photography Course Members';
const CASES = [
  ['S O M, with another chat open', {}, 'S O M', 'S O M'], ['SOM, saved as S O M', {}, 'SOM', 'S O M'], ['the search picture stays a magnifier', { lens: 1 }, 'S O M', 'S O M'], ['the same, SOM', { lens: 1 }, 'SOM', 'S O M'], ['the same, a longer name', { lens: 1 }, 'Prakash', 'Prakash'],
  ...(old ? [] : [['an old search still in the box', { search: 'City Blood Bank' }, 'S O M', 'S O M'], ['dark theme', { dark: 1 }, 'S O M', 'S O M'], ['bigger text, 150%', {}, 'S O M', 'S O M', { scale: 1.5, w: 1280, h: 690 }], ['smaller text, 100%', {}, 'SOM', 'S O M', { scale: 1, w: 1300, h: 760 }],
    ['slow to show results', { lag: 1800 }, 'S O M', 'S O M'], ['no chat open yet', { open: '', cold: 1 }, 'S O M', 'S O M'], ['the search key does nothing', { nofind: 1 }, 'S O M', 'S O M'], ['a long name, cut in the list', {}, LONG, LONG],
    ['half written words in that chat', { draft: 'S O M' }, 'S O M', ''], ['someone who is not there', {}, 'Ramesh Babu', ''], ['a word only in messages', {}, 'Someone', '']])
];
(async () => {
  let bad = 0, wrong = 0;
  for (const [i, [what, q, who, to, size]] of CASES.entries()) {
    const win = await openWhatsApp(q, size), io = WA.windowsIo({ hands, ps, S: SCREEN_PS, combo: comboToSendKeys, copy, open: async () => {} }), t = Date.now(), logs = []; let said = '';
    if (i === 0) { console.log(`window ${win.ready()}`); console.log('he reads: ' + JSON.stringify((await io.read()).map(s => s.text)).slice(0, 900)); photo(`${tag}-0-before`); }
    try { said = await WA.createWhatsApp({ io, log: l => logs.push(l) }).send(who, HI); } catch (e) { said = 'STOPPED: ' + e.message.slice(0, 200); }
    photo(`${tag}-${i + 1}`); if (!/^Sent/.test(said) && to) try { console.log('   he reads now: ' + JSON.stringify((await io.read()).map(s => s.text)).slice(0, 700)); } catch {}
    await win.close();
    const good = to ? win.sent.length === 1 && win.sent[0][0] === to && win.sent[0][1] === HI && /^Sent/.test(said) : !win.sent.length;
    if (win.sent.some(s => s[0] !== to)) wrong++; if (!good) bad++;
    console.log(`${good ? 'PASS' : 'FAIL'} ${tag}: ${what} (${Math.round((Date.now() - t) / 1000)} s) he said: ${said} | the window says: ${JSON.stringify(win.sent)}${good ? '' : ' | ' + logs.join(' / ')}`);
  }
  if (hands) hands.stop(); console.log(`${tag}: ${CASES.length - bad}/${CASES.length} good, ${wrong} to the wrong person`); process.exit(old ? 0 : bad ? 1 : 0);
})();
