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

async function sarvam(text, cfg) {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': cfg.sarvamApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2400), language_code: cfg.voiceLanguage && cfg.voiceLanguage !== 'auto' ? cfg.voiceLanguage : languageOf(text),
      model: cfg.sarvamModel || 'bulbul:v3', speaker: cfg.sarvamSpeaker || 'shubh', pace: cfg.voicePace || 1.05,
      speech_sample_rate: 24000, output_audio_codec: 'mp3'
    })
  });
  if (!res.ok) throw new Error(`Sarvam voice error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  if (!data.audios || !data.audios[0]) throw new Error('Sarvam returned no audio');
  return { bytes: Buffer.concat(data.audios.map(a => Buffer.from(a, 'base64'))), mime: 'audio/mpeg' };
}

async function elevenlabs(text, cfg) {
  const voice = cfg.elevenlabsVoiceId || 'JBFqnCBsd6RMkjVDRZzb';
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
    body: JSON.stringify({ model: cfg.openaiTtsModel || 'gpt-4o-mini-tts', voice: cfg.openaiVoice || 'onyx', input: text, response_format: 'mp3',
      instructions: 'Calm, warm, confident, like a trusted butler. Natural pace.' })
  });
  if (!res.ok) throw new Error(`OpenAI voice error ${res.status}`);
  return { bytes: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
}

const PROVIDERS = {
  sarvam: { run: sarvam, key: 'sarvamApiKey' },
  elevenlabs: { run: elevenlabs, key: 'elevenlabsApiKey' },
  openai: { run: openai, key: 'openaiApiKey' }
};

// Which cloud voice to use, or null for the Windows voice.
function pickProvider(cfg) {
  const want = cfg.voiceProvider || 'auto';
  if (want === 'windows') return null;
  if (PROVIDERS[want]) return cfg[PROVIDERS[want].key] ? want : null;
  for (const name of ['sarvam', 'elevenlabs']) if (cfg[PROVIDERS[name].key]) return name;   // auto: first key you've added
  return null;
}

async function synthesize(text, cfg) {
  const name = pickProvider(cfg);
  if (!name) return null;
  return { ...(await PROVIDERS[name].run(text, cfg)), provider: name };
}

module.exports = { synthesize, pickProvider, languageOf };
