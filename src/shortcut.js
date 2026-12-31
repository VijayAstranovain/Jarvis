// The installer never makes a lost shortcut again: once it is gone during an update, it takes that as "he deleted it"
// (31 Dec: Jarvis was running and could not be found in Start). So Jarvis looks for his own shortcut and puts it back.
const path = require('path');
function heal({ exists, write, appData, desktop, exe, id, log = () => {} }) {
  const menu = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Jarvis.lnk');
  if (exists(menu)) return [];                       // still in Start: a missing desktop icon is his own choice
  const link = { target: exe, icon: exe, iconIndex: 0, appUserModelId: id, description: 'Jarvis' }, made = [];
  for (const p of [menu, desktop && path.join(desktop, 'Jarvis.lnk')]) if (p && !exists(p) && write(p, link)) made.push(p);
  log(made.length ? `my shortcut was gone, put back in ${made.length} place(s)` : 'my shortcut is gone and could not be put back');
  return made;
}
module.exports = { heal };
