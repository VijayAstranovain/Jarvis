const { contextBridge, ipcRenderer } = require('electron');

const IN = ['state', 'heard', 'reply', 'step', 'ask', 'ask-closed', 'alert', 'error', 'working', 'record', 'config',
  'mode', 'nap', 'play', 'stop-audio', 'meeting', 'meeting-flush', 'meeting-line', 'capture'];
const OUT = ['mouse', 'wake', 'text', 'decision', 'audio', 'audio-empty', 'audio-meta', 'frame', 'segment', 'meeting-stop', 'meeting-toggle', 'open-settings', 'notice', 'presence', 'played'];

contextBridge.exposeInMainWorld('jarvis', {
  on: (ch, fn) => { if (IN.includes(ch)) ipcRenderer.on(ch, (_e, data) => fn(data)); },
  send: (ch, data) => { if (OUT.includes(ch)) ipcRenderer.send(ch, data); }
});
