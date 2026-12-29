// Natural voices. Each returns { bytes: Buffer, mime } for the overlay to play (and lip-sync to).
//   sarvam     - Indian voices: English, Telugu, Hindi and mixed. Key from dashboard.sarvam.ai
//   elevenlabs - very natural English; default voice "George", a calm British man
//   openai     - natural English voices, using the same OpenAI key as Whisper
// Anything missing or failing falls back to the built-in Windows voice.

function languageOf(text) {
  if (/[ఀ-౿]/.test(text)) return 'te-IN';   // Telugu script
  if (/[ऀ-ॿ]/.test(text)) return 'hi-IN';   // Devanagari (Hindi)
  if (/[஀-௿]/.test(text)) return 'ta-IN';
  if (/[ಀ-೿]/.test(text)) return 'kn-IN';
  return 'en-IN';
}

// Male or female (Settings › Voice). Every provider honours it; a speaker you pick must match it,
// otherwise the provider's default voice for that gender is used.
// Sarvam bulbul:v3 speakers (docs.sarvam.ai). Older names (anushka, manisha, vidya) only worked on bulbul:v2:
// on v3 Sarvam rejected them, so Jarvis fell back to the male Windows voice. They map to v3 voices now.
const VOICES = {
  sarvam: {
    male: ['shubh', 'aditya', 'rahul', 'rohan', 'kabir', 'amit', 'dev', 'ratan', 'varun', 'manan', 'sumit', 'aayan', 'ashutosh', 'advait', 'anand', 'tarun', 'sunny', 'mani', 'gokul', 'vijay', 'mohit', 'rehan', 'soham'],
    female: ['ishita', 'priya', 'kavya', 'shreya', 'neha', 'ritu', 'pooja', 'simran', 'roopa', 'tanya', 'shruti', 'suhani', 'kavitha', 'rupali']
  },
  openai: { male: ['onyx', 'ash', 'echo', 'fable'], female: ['nova', 'shimmer', 'coral', 'sage'] },
  // ElevenLabs premade voices: George (calm British man) and Alice (clear British woman).
  elevenlabs: { male: ['JBFqnCBsd6RMkjVDRZzb'], female: ['Xb7hH8MSUJpSbSDYk0k2'] },
  // Windows voices, best first. English (India) voices Ravi and Heera where installed.
  windows: { male: ['Microsoft George', 'Microsoft George Desktop', 'Microsoft Ryan', 'Microsoft Ravi', 'Microsoft David Desktop', 'Microsoft David'],
    female: ['Microsoft Hazel', 'Microsoft Hazel Desktop', 'Microsoft Heera', 'Microsoft Susan', 'Microsoft Zira Desktop', 'Microsoft Zira'] }
};
const OLD_SARVAM = { anushka: 'ishita', manisha: 'priya', vidya: 'kavya', arya: 'shreya', abhilash: 'aditya', karun: 'rahul', hitesh: 'rohan' };
const genderOf = cfg => (cfg.voiceGender === 'female' ? 'female' : 'male');

// The voice a provider should use for this config.
function voiceFor(provider, cfg) {
  const g = genderOf(cfg), list = VOICES[provider][g];
  if (provider === 'sarvam') { const s = String(cfg.sarvamSpeaker || '').toLowerCase(); const v = OLD_SARVAM[s] || s; return list.includes(v) ? v : list[0]; }
  if (provider === 'openai') { const v = String(cfg.openaiVoice || '').toLowerCase(); return list.includes(v) ? v : list[0]; }
  if (provider === 'elevenlabs') {
    const id = String(cfg.elevenlabsVoiceId || '').trim();
    const known = [...VOICES.elevenlabs.male, ...VOICES.elevenlabs.female];
    return id && !known.includes(id) ? id : list[0];   // your own voice ID wins; otherwise George or Alice
  }
  return list;   // windows: names to try in order
}

async function sarvam(text, cfg) {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': cfg.sarvamApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2400), language_code: cfg.voiceLanguage && cfg.voiceLanguage !== 'auto' ? cfg.voiceLanguage : languageOf(text),
      model: cfg.sarvamModel || 'bulbul:v3', speaker: voiceFor('sarvam', cfg), pace: cfg.voicePace || 1.05,
      speech_sample_rate: 24000, output_audio_codec: 'mp3'
    })
  });
  if (!res.ok) throw new Error(`Sarvam voice error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  if (!data.audios || !data.audios[0]) throw new Error('Sarvam returned no audio');
  return { bytes: Buffer.concat(data.audios.map(a => Buffer.from(a, 'base64'))), mime: 'audio/mpeg' };
}

async function elevenlabs(text, cfg) {
  const voice = voiceFor('elevenlabs', cfg);
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': cfg.elevenlabsApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: cfg.elevenlabsModel || 'eleven_flash_v2_5' })
  });
  if (!res.ok) throw new Error(`ElevenLabs voice error ${res.status}`);
  return { bytes: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
}

async function openai(text, cfg) {
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.openaiApiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.openaiTtsModel || 'gpt-4o-mini-tts', voice: voiceFor('openai', cfg), input: text, response_format: 'mp3',
      instructions: `Calm, warm, confident, like a trusted ${genderOf(cfg) === 'female' ? 'personal assistant' : 'butler'}. Natural pace.` })
  });
  if (!res.ok) throw new Error(`OpenAI voice error ${res.status}`);
  return { bytes: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
}

const PROVIDERS = {
  sarvam: { run: sarvam, key: 'sarvamApiKey' },
  elevenlabs: { run: elevenlabs, key: 'elevenlabsApiKey' },
  openai: { run: openai, key: 'openaiApiKey' }
};

// The voices to try, in order. The one he picked goes first; on Auto it is the free voice on this PC. When one fails, the
// free one takes over at once, and the Windows voice is always there at the end. He never has to choose.
let local = null; const resting = {};
const useLocal = v => { local = v; };
function voicesFor(cfg, text = '') {
  const want = cfg.voiceProvider || 'auto'; if (want === 'windows') return [];
  // A voice with a key costs him money (his Sarvam key also runs Astraconnect's calls), so it speaks only when he picked
  // that one himself. Automatic is the free voice on this PC, then Windows, and never a key.
  const here = local && local.can(text) ? ['pc'] : [], keyed = PROVIDERS[want] && cfg[PROVIDERS[want].key] ? [want] : [];
  const t = Date.now(), list = [...keyed, ...here]; return [...list.filter(n => !(resting[n] > t)), ...list.filter(n => resting[n] > t)];
}
const pickProvider = (cfg, text) => voicesFor(cfg, text)[0] || null;
async function synthesize(text, cfg, { log = () => {} } = {}) {
  let last = null;
  for (const name of voicesFor(cfg, text)) {
    try {
      const out = name === 'pc' ? { ...(await local.speak(text, genderOf(cfg))), voice: 'the free voice on this PC' } : { ...(await PROVIDERS[name].run(text, cfg)), voice: voiceFor(name, cfg) };
      delete resting[name]; return { ...out, provider: name };
    } catch (e) { last = e; resting[name] = Date.now() + 5 * 60000; log(`voice ${name} failed: ${e.message}`); }
  }
  if (last) throw last;
  return null;
}

module.exports = { synthesize, pickProvider, voicesFor, useLocal, languageOf, voiceFor, genderOf, VOICES };
