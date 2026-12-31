const { contextBridge, ipcRenderer } = require('electron');

const IN = ['state', 'heard', 'reply', 'step', 'ask', 'ask-closed', 'alert', 'error', 'working', 'record', 'wake-up', 'config',
  'mode', 'nap', 'play', 'stop-audio', 'pause-audio', 'resume-audio', 'barge-drop', 'meeting', 'meeting-flush', 'meeting-line', 'capture', 'talking', 'grab', 'videochat', 'face-look', 'point'];
const OUT = ['voice-now', 'audio-soon', 'audio-more', 'mouse', 'wake', 'text', 'decision', 'audio', 'audio-pcm', 'audio-empty', 'audio-meta', 'frame', 'segment', 'meeting-stop', 'meeting-toggle', 'open-settings', 'sleep', 'quit', 'notice', 'presence', 'played', 'barge-in', 'barge-early', 'barge-audio', 'barge-empty', 'ready', 'face-frames'];

contextBridge.exposeInMainWorld('jarvis', {
  on: (ch, fn) => { if (IN.includes(ch)) ipcRenderer.on(ch, (_e, data) => fn(data)); },
  send: (ch, data) => { if (OUT.includes(ch)) ipcRenderer.send(ch, data); }
});
