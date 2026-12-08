// "Watch" a YouTube video the way a person skims it: read its captions (or, without captions, its title and description).
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function videoId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : (/^[\w-]{11}$/.test(String(url || '')) ? url : '');
}
const decode = s => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\\n/g, ' ');

// The player data embedded in the watch page.
function playerFrom(html) {
  const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;\s*(?:var\s|<\/script>)/s);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}
// English first, then Hindi, Telugu, then whatever is there; real captions before auto-generated ones.
function pickTrack(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const rank = t => (['en', 'en-IN', 'en-US', 'en-GB'].includes(t.languageCode) ? 0 : /^(hi|te)/.test(t.languageCode) ? 1 : 2) * 2 + (t.kind === 'asr' ? 1 : 0);
  return [...tracks].sort((a, b) => rank(a) - rank(b))[0];
}
function textFromJson3(j) {
  return (j.events || []).map(e => (e.segs || []).map(s => s.utf8 || '').join('')).join(' ').replace(/\s+/g, ' ').trim();
}

async function watch(url, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const id = videoId(url);
  if (!id) throw new Error("That isn't a YouTube link I can open.");
  const res = await fetchImpl(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`YouTube said ${res.status}`);
  const html = await res.text();
  const player = playerFrom(html) || {};
  const d = player.videoDetails || {};
  const title = d.title || decode((html.match(/<meta name="title" content="([^"]*)"/) || [])[1]);
  const channel = d.author || '';
  const description = d.shortDescription || decode((html.match(/<meta name="description" content="([^"]*)"/) || [])[1]);
  const minutes = d.lengthSeconds ? Math.round(d.lengthSeconds / 60) : null;
  let transcript = '';
  const track = pickTrack((((player.captions || {}).playerCaptionsTracklistRenderer) || {}).captionTracks);
  if (track && track.baseUrl) {
    try {
      const c = await fetchImpl(track.baseUrl + '&fmt=json3', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (c.ok) transcript = textFromJson3(await c.json());
    } catch { /* captions blocked: title and description still help */ }
  }
  if (!title && !transcript) throw new Error("I couldn't open that video.");
  return { id, title, channel, minutes, description, transcript, language: track ? track.languageCode : '' };
}

// The newest YouTube link he gave (typed, pasted, or one Jarvis opened).
function lastLink(...texts) {
  for (const t of texts) { const all = String(t || '').match(/https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S+/gi); if (all) return all[all.length - 1]; }
  return '';
}

module.exports = { watch, videoId, pickTrack, textFromJson3, playerFrom, lastLink };
