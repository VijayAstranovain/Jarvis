// Which microphone Jarvis listens with. Used by the face (listening, claps) and Settings › Hearing (the list and Test).
// Your choice is saved as the device's id and its name: Windows can change the id after an update or a replug,
// so the name finds it again. If the chosen microphone won't open, the others are tried before giving up.
(function (root) {
  // Built-in laptop and webcam microphones first when we have to guess.
  const BUILT_IN = /built-?in|internal|microphone array|intel.*smart sound|realtek|integrated|webcam/i;
  const VIRTUAL = /stereo mix|what u hear|virtual|cable output|voicemeeter|loopback/i;

  // Real microphones from enumerateDevices(): no "default"/"communications" aliases, no virtual sound cards.
  function inputs(devices) {
    return (devices || []).filter(d => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId) && !VIRTUAL.test(d.label || ''));
  }

  // The device id to ask for, or '' for Windows' default. want: { id, label } from settings.
  function pick(devices, want) {
    if (!want || (!want.id && !want.label)) return '';
    const list = inputs(devices);
    const byId = list.find(d => d.deviceId === want.id);
    if (byId) return byId.deviceId;
    const byName = want.label && list.find(d => d.label === want.label);
    return byName ? byName.deviceId : '';
  }

  // The order to try: your choice, then Windows' default, then the rest (built-in ones first).
  function order(devices, want) {
    const first = pick(devices, want);
    const rest = inputs(devices).filter(d => d.deviceId !== first).sort((a, b) => Number(BUILT_IN.test(b.label)) - Number(BUILT_IN.test(a.label))).map(d => d.deviceId);
    // No choice made: the real microphone first. Windows' default can resolve to the "Communications" device,
    // which is quieter and filtered for phone calls, and he heard garbage from it.
    return first ? [first, '', ...rest] : [...rest, ''];
  }

  // Why the microphone can't be used, in plain words. kind: blocked | none | busy | other
  function reason(err) {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return { kind: 'blocked', text: 'Windows is blocking the microphone. Turn on “Let desktop apps access your microphone” in Settings › Privacy & security › Microphone.' };
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return { kind: 'none', text: 'No microphone found. Check it is plugged in and enabled in Windows sound settings.' };
    if (n === 'NotReadableError' || n === 'AbortError') return { kind: 'busy', text: 'The microphone is busy or switched off. Close other apps using it, or pick another one in Settings › Hearing.' };
    return { kind: 'other', text: 'Could not open the microphone' + (err && err.message ? ': ' + err.message : '.') };
  }

  // Opens a microphone. audio: extra constraints (echoCancellation …). Returns { stream, deviceId, label }.
  async function open(want, audio = {}, md = root.navigator && root.navigator.mediaDevices) {
    let devices = [];
    try { devices = await md.enumerateDevices(); } catch {}
    let lastErr = null;
    for (const id of order(devices, want)) {
      try {
        const stream = await md.getUserMedia({ audio: { ...audio, ...(id ? { deviceId: { exact: id } } : {}) } });
        const track = stream.getAudioTracks()[0];
        return { stream, deviceId: id, label: (track && track.label) || '' };
      } catch (e) {
        lastErr = e;
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) break;   // blocked for all of them
      }
    }
    const err = new Error(reason(lastErr).text);
    err.kind = reason(lastErr).kind;
    throw err;
  }

  const api = { inputs, pick, order, reason, open, BUILT_IN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JarvisMic = api;
})(this);
