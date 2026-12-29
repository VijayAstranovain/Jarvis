// Social media manager (#14): his YouTube channel and Facebook Page.
// Stats, comments still waiting for an answer, replies, scheduled posts and a content calendar.
//
// YouTube: a free YouTube Data API key and his channel (an @handle or the UC… id). The key reads public numbers
// and comments only, so a YouTube reply opens the comment with the reply on the clipboard: he presses Reply.
// Facebook: his Page's id and a Page access token. Replies and posts go out through Facebook, after his OK.
// Keys and tokens live in his local settings only. The content calendar is a file on this PC.
const fs = require('fs');
const path = require('path');
const { dayKey, parseWhen } = require('./calendar');

const YT = 'https://www.googleapis.com/youtube/v3/';
const FB = 'https://graph.facebook.com/v21.0/';
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const num = n => { n = Number(n) || 0; return n >= 1e7 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' million' : n >= 1e5 ? (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' lakh' : n.toLocaleString('en-IN'); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];

// "@astranova", "youtube.com/@astranova", "youtube.com/channel/UC…" or "UC…" -> { id } or { handle }.
function channelRef(text) {
  const t = String(text || '').trim();
  let m = t.match(/(?:youtube\.com\/channel\/)?(UC[\w-]{22})\b/);
  if (m) return { id: m[1] };
  m = t.match(/(?:youtube\.com\/)?(@[\w.-]{3,})/);
  if (m) return { handle: m[1] };
  return t && /^[\w.-]{3,}$/.test(t) ? { handle: '@' + t } : null;
}

// Top-level comments that nobody has answered yet, newest first. His own comments don't count.
function waitingYouTube(threads, ownId) {
  return (threads || []).filter(t => t && t.snippet && !t.snippet.totalReplyCount).map(t => {
    const c = (t.snippet.topLevelComment || {}).snippet || {};
    return { platform: 'youtube', id: t.id, videoId: t.snippet.videoId || c.videoId || '', who: c.authorDisplayName || 'someone', authorId: (c.authorChannelId || {}).value || '', text: c.textOriginal || c.textDisplay || '', at: Date.parse(c.publishedAt) || 0 };
  }).filter(c => c.authorId !== ownId && c.text).sort((a, b) => b.at - a.at);
}
function waitingFacebook(posts, pageId) {
  const out = [];
  for (const p of posts || []) for (const c of ((p.comments || {}).data || [])) {
    if (!c || !c.message || Number(c.comment_count) > 0) continue;
    if (c.from && String(c.from.id) === String(pageId)) continue;
    out.push({ platform: 'facebook', id: c.id, postId: p.id, post: clip(p.message, 60), who: (c.from && c.from.name) || 'someone', text: c.message, at: Date.parse(c.created_time) || 0 });
  }
  return out.sort((a, b) => b.at - a.at);
}

// One spoken line per platform: "YouTube: 1,240 subscribers and 3 comments waiting. Your latest video, X, has 820 views."
function speakYouTube(s) {
  const subs = s.hiddenSubs ? 'subscribers hidden' : plural(Number(s.subs) || 0, 'subscriber').replace(/^\d+/, d => num(d));
  const waiting = s.waiting ? `, and ${plural(s.waiting, 'comment')} waiting for an answer` : ', no comments waiting';
  const latest = s.latest ? ` Your latest video, ${clip(s.latest.title, 70)}, has ${num(s.latest.views)} view${Number(s.latest.views) === 1 ? '' : 's'}${Number(s.latest.likes) > 0 ? ' and ' + num(s.latest.likes) + ' like' + (Number(s.latest.likes) === 1 ? '' : 's') : ''}.` : '';
  return `YouTube: ${subs}${waiting}.${latest}`;
}
function speakFacebook(s) {
  const fans = plural(Number(s.followers) || 0, 'follower').replace(/^\d+/, d => num(d));
  const waiting = s.waiting ? `, ${plural(s.waiting, 'comment')} waiting for an answer` : ', no comments waiting';
  const sched = s.scheduled ? `, ${plural(s.scheduled, 'post')} scheduled` : '';
  return `Facebook${s.name ? ' (' + clip(s.name, 40) + ')' : ''}: ${fans}${waiting}${sched}.`;
}

// Facebook takes scheduled posts between 10 minutes and 30 days ahead.
function checkSchedule(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) throw new Error('When should it go out?');
  if (ms < now + 10 * 60000) throw new Error('Facebook needs a scheduled post at least 10 minutes ahead.');
  if (ms > now + 30 * 864e5) throw new Error('Facebook schedules posts at most 30 days ahead; I added it to your content calendar instead.');
  return Math.floor(ms / 1000);
}

// The content calendar: { id, date: 'YYYY-MM-DD', platform, idea, status: 'planned' | 'scheduled' | 'posted' } in a file on this PC.
function createContentCalendar(file, { now = () => Date.now(), tz = null } = {}) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(l, null, 1)); };
  return {
    list: load,
    add({ date, platform = '', idea, status = 'planned', time = '' }) {
      idea = clip(idea, 300);
      if (!idea) throw new Error('What is the post about?');
      const day = dayKey(date || 'today', now(), tz);
      if (!day) throw new Error(`I couldn't tell which day "${date}" is.`);
      const l = load();
      const item = { id: 'P' + (l.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1), date: day, time: String(time || ''), platform: String(platform || '').toLowerCase(), idea, status };
      l.push(item); save(l);
      return item;
    },
    remove(id) { const l = load(); const n = l.filter(x => x.id !== id); save(n); return n.length !== l.length; },
    // Planned items from today onward within `days` days (past days drop off).
    between(fromKey, toKey) { return load().filter(x => x.date >= fromKey && x.date < toKey).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); }
  };
}
// "Content calendar this week: Monday, a reel on the new plots (Instagram); Wednesday, the site visit video (YouTube)."
function speakPlan(items, label) {
  if (!items.length) return `Nothing on your content calendar ${label}. Say "plan a post for Friday about …" to add one.`;
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const parts = items.slice(0, 5).map(x => `${label === 'today' ? '' : day(x.date) + ', '}${x.idea}${x.platform ? ' (' + ({ youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn' }[x.platform] || x.platform.replace(/^./, c => c.toUpperCase())) + (x.status === 'scheduled' ? ', scheduled' : '') + ')' : ''}`);
  return `Content calendar ${label}: ${parts.join('; ')}${items.length > 5 ? `; and ${items.length - 5} more` : ''}.`;
}

// deps: getConfig() -> { youtubeApiKey, youtubeChannel, facebookPageId, facebookPageToken }, plan (content calendar),
// openExternal(url), copy(text). Comments he was told about get refs (C1, C2…) so "reply to C2" works.
// Without any key: YouTube's own public feed of a channel, its 15 newest videos with their views.
const unxml = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function parseFeed(xml) {
  return String(xml || '').split('<entry>').slice(1).map(e => { const g = re => (e.match(re) || [])[1]; return { id: g(/<yt:videoId>([^<]+)</), title: unxml(g(/<title>([^<]*)</)), at: Date.parse(g(/<published>([^<]+)</)), views: Number(g(/<media:statistics views="(\d+)"/)) }; }).filter(v => v.id && v.at && Number.isFinite(v.views));
}
const feedTitle = xml => unxml((String(xml || '').split('<entry>')[0].match(/<title>([^<]*)</) || [])[1]);
// "FinHack" or "@finhack" or a channel link -> { id, title }, or the names that came close.
async function findChannel(name, { getText }) {
  const s = String(name || '').trim(), key = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), id = (s.match(/UC[\w-]{22}/) || [])[0], at = (s.match(/@([\w.-]{3,30})/) || [])[1];
  if (id) return { id, title: feedTitle(await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`)) || s };
  if (at) { const h = await getText(`https://www.youtube.com/@${at}`), x = (h.match(/"externalId":"(UC[\w-]{22})"/) || h.match(/channel_id=(UC[\w-]{22})/) || [])[1]; return x ? { id: x, title: unxml((h.match(/<meta property="og:title" content="([^"]*)"/) || [])[1]) || at } : { names: [] }; }
  const h = await getText(`https://www.youtube.com/results?search_query=${encodeURIComponent(s)}&sp=EgIQAg%253D%253D`), all = [...h.matchAll(/"channelRenderer":\{"channelId":"(UC[\w-]{22})","title":\{"simpleText":"((?:[^"\\]|\\.)*)"/g)].map(m => ({ id: m[1], title: JSON.parse(`"${m[2]}"`) }));
  const hit = all.filter(c => key(c.title) === key(s)); if (hit.length === 1) return hit[0];
  return { names: [...new Set(all.slice(0, 4).map(c => c.title))] };   // two with the same name, or none exactly: he says which
}
function createSocial({ getConfig, plan, openExternal = async () => {}, copy = () => {}, fetchImpl = (...a) => fetch(...a), now = () => Date.now(), tz = null }) {
  let comments = [], nextRef = 1, channelId = '', channelFor = '';
  const cfg = () => getConfig() || {};
  const yt = () => Boolean(cfg().youtubeApiKey && cfg().youtubeChannel);
  const fb = () => Boolean(cfg().facebookPageId && cfg().facebookPageToken);

  async function get(url, what) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetchImpl(url, { signal: ctrl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) throw apiError(body.error, res.status, what);
      return body;
    } catch (e) { if (e.name === 'AbortError') throw new Error(`${what} took too long to answer.`); throw e; }
    finally { clearTimeout(t); }
  }
  async function post(url, form, what) {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw apiError(body.error, res.status, what);
    return body;
  }
  function apiError(err, status, what) {
    const msg = String((err && (err.message || (err.errors && err.errors[0] && err.errors[0].reason))) || '');
    if (status === 401 || status === 403 || /expired|session has been invalidated|invalid.*(token|key)|keyInvalid|API key not valid|permission/i.test(msg)) {
      return new Error(what === 'YouTube' ? 'YouTube refused the key. Check it in Settings › Social.' : 'Facebook refused the Page token (it may have expired). Paste a new one in Settings › Social.');
    }
    if (/quota/i.test(msg)) return new Error(`${what} says today's free limit is used up; try again tomorrow.`);
    return new Error(`${what} said: ${clip(msg || 'error ' + status, 120)}`);
  }
  const ytUrl = (p, q) => YT + p + '?' + new URLSearchParams({ ...q, key: cfg().youtubeApiKey }).toString();
  const fbUrl = (p, q = {}) => FB + p + '?' + new URLSearchParams({ ...q, access_token: cfg().facebookPageToken }).toString();

  async function ytChannel() {
    const ref = channelRef(cfg().youtubeChannel);
    if (!ref) throw new Error('Add your YouTube channel (its @handle) in Settings › Social.');
    const r = await get(ytUrl('channels', { part: 'snippet,statistics,contentDetails', ...(ref.id ? { id: ref.id } : { forHandle: ref.handle }) }), 'YouTube');
    const c = (r.items || [])[0];
    if (!c) throw new Error(`YouTube has no channel called ${ref.id || ref.handle}. Check it in Settings › Social.`);
    channelId = c.id; channelFor = cfg().youtubeChannel;
    return c;
  }
  async function youtube() {
    const c = await ytChannel();
    const st = c.statistics || {};
    let latest = null;
    const uploads = ((c.contentDetails || {}).relatedPlaylists || {}).uploads;
    if (uploads) {
      const pl = await get(ytUrl('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '1' }), 'YouTube').catch(() => ({}));
      const vid = ((pl.items || [])[0] || {}).contentDetails;
      if (vid && vid.videoId) {
        const v = ((await get(ytUrl('videos', { part: 'snippet,statistics', id: vid.videoId }), 'YouTube').catch(() => ({}))).items || [])[0];
        if (v) latest = { id: v.id, title: v.snippet.title, views: v.statistics.viewCount, likes: v.statistics.likeCount, comments: v.statistics.commentCount };
      }
    }
    const waiting = await youtubeComments().catch(() => []);
    return { name: c.snippet && c.snippet.title, subs: st.subscriberCount, hiddenSubs: st.hiddenSubscriberCount === true, views: st.viewCount, videos: st.videoCount, latest, waiting: waiting.length, list: waiting };
  }
  async function youtubeComments() {
    if (!channelId || channelFor !== cfg().youtubeChannel) await ytChannel();
    const r = await get(ytUrl('commentThreads', { part: 'snippet', allThreadsRelatedToChannelId: channelId, maxResults: '50', order: 'time', textFormat: 'plainText' }), 'YouTube');
    return waitingYouTube(r.items, channelId);
  }
  async function facebook() {
    const id = encodeURIComponent(cfg().facebookPageId);
    const page = await get(fbUrl(id, { fields: 'name,followers_count,fan_count' }), 'Facebook');
    const waiting = await facebookComments().catch(() => []);
    const sched = await get(fbUrl(id + '/scheduled_posts', { fields: 'id,message,scheduled_publish_time', limit: '25' }), 'Facebook').then(r => r.data || []).catch(() => []);
    return { name: page.name, followers: page.followers_count ?? page.fan_count, waiting: waiting.length, list: waiting, scheduled: sched.length, scheduledList: sched };
  }
  async function facebookComments() {
    const id = encodeURIComponent(cfg().facebookPageId);
    const r = await get(fbUrl(id + '/posts', { fields: 'id,message,created_time,comments.limit(25){id,message,from,created_time,comment_count}', limit: '10' }), 'Facebook');
    return waitingFacebook(r.data, cfg().facebookPageId);
  }
  const which = p => { p = String(p || 'all').toLowerCase(); return { y: /all|both|you ?tube|yt/.test(p) || !/face ?book|fb/.test(p), f: /all|both|face ?book|fb/.test(p) || !/you ?tube|yt/.test(p) }; };
  const notConnected = () => new Error('No social accounts are connected yet. Add your YouTube channel or Facebook Page in Settings › Social.');
  function remember(list) {
    comments = list.slice(0, 8).map(c => ({ ...c, ref: 'C' + nextRef++ }));
    return comments;
  }

  return {
    ready: () => yt() || fb(),
    status: () => ({ youtube: yt(), facebook: fb() }),
    // His last videos with their views, to see when one is taking off.
    async recent(n = 25) {
      const pub = String(cfg().youtubeChannels || '').split(',').map(x => x.trim().split('|')).filter(x => /^UC[\w-]{22}$/.test(x[0]));
      if (pub.length) {
        const out = []; let bad = null;
        for (const [id, title] of pub) { try { const r = await fetchImpl(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`); if (!r.ok) throw new Error(`YouTube's feed answered ${r.status}`); out.push(...parseFeed(await r.text()).map(v => ({ ...v, channel: title || id }))); } catch (e) { bad = e; } }
        if (!out.length && bad) throw bad; return out;
      }
      if (!yt()) return [];
      const up = (((await ytChannel()).contentDetails || {}).relatedPlaylists || {}).uploads; if (!up) return [];
      const ids = ((await get(ytUrl('playlistItems', { part: 'contentDetails', playlistId: up, maxResults: String(n) }), 'YouTube')).items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
      if (!ids.length) return [];
      return ((await get(ytUrl('videos', { part: 'snippet,statistics', id: ids.join(',') }), 'YouTube')).items || []).map(v => ({ id: v.id, title: v.snippet.title, at: Date.parse(v.snippet.publishedAt), views: Number(v.statistics.viewCount) }));
    },
    // "How is my YouTube doing?" -> one short line per platform.
    async check({ platform = 'all' } = {}) {
      const w = which(platform), lines = [], all = [];
      if (w.y && yt()) { try { const s = await youtube(); lines.push(speakYouTube(s)); all.push(...s.list); } catch (e) { lines.push(`I couldn't read YouTube: ${e.message.replace(/\.$/, '')}.`); } }
      if (w.f && fb()) { try { const s = await facebook(); lines.push(speakFacebook(s)); all.push(...s.list); } catch (e) { lines.push(`I couldn't read Facebook: ${e.message.replace(/\.$/, '')}.`); } }
      if (w.y && !yt() && cfg().youtubeChannels) {   // no key: what the public feed shows
        try { const v = await this.recent(), by = {}; for (const x of v) (by[x.channel] = by[x.channel] || []).push(x); for (const [c, l] of Object.entries(by)) { const t = l.sort((a, b) => b.at - a.at)[0]; lines.push(`On ${c}, your newest video "${clip(t.title, 60)}" has ${t.views.toLocaleString('en-IN')} views.`); } } catch (e) { lines.push(`I couldn't read YouTube: ${e.message.replace(/\.$/, '')}.`); }
      }
      if (!lines.length) { if (w.y && !w.f) throw new Error('YouTube is not connected. Add your channel and key in Settings › Social.'); if (w.f && !w.y) throw new Error('Facebook is not connected. Add your Page in Settings › Social.'); throw notConnected(); }
      remember(all.sort((a, b) => b.at - a.at));
      return lines.join(' ');
    },
    // "Any comments to answer?" -> who said what, briefly, with refs for replying.
    async comments({ platform = 'all' } = {}) {
      const w = which(platform), all = [], errors = [];
      if (w.y && yt()) all.push(...await youtubeComments().catch(e => { errors.push('YouTube: ' + e.message); return []; }));
      if (w.f && fb()) all.push(...await facebookComments().catch(e => { errors.push('Facebook: ' + e.message); return []; }));
      if (!(w.y && yt()) && !(w.f && fb())) throw notConnected();
      if (!all.length) return errors.length ? `I couldn't check: ${errors[0]}` : 'No comments waiting for an answer.';
      const list = remember(all.sort((a, b) => b.at - a.at));
      const say = list.slice(0, 3).map(c => `${c.who} on ${c.platform === 'youtube' ? 'YouTube' : 'Facebook'}: "${clip(c.text, 80)}"`);
      return `${plural(all.length, 'comment')} waiting. ${say.join('. ')}.${all.length > 3 ? ' Say "read more comments" for the rest.' : ''} Tell me what to reply.`;
    },
    // For the brain: the comments he was told about, with refs.
    context() { return comments.map(c => `${c.ref} · ${c.platform} · ${c.who}: ${clip(c.text, 140)}`).join('\n'); },
    find(ref) {
      const r = String(ref || '').trim().toLowerCase();
      if (!r || /^(that|it|this|the last one|latest|the first one|first)$/.test(r)) return comments[0] || null;
      return comments.find(c => c.ref.toLowerCase() === r) || comments.find(c => c.who.toLowerCase().includes(r) || r.includes(c.who.toLowerCase())) || null;
    },
    // Runs only after his OK. Facebook: posted as the Page. YouTube: the comment opens with the reply on the clipboard.
    async reply({ ref, text } = {}) {
      text = String(text || '').trim();
      if (!text) throw new Error('What should the reply say?');
      const c = this.find(ref);
      if (!c) throw new Error("I don't have that comment in front of me. Ask me for the comments first.");
      if (c.platform === 'facebook') {
        if (!fb()) throw new Error('Facebook is not connected.');
        await post(FB + encodeURIComponent(c.id) + '/comments', { message: text, access_token: cfg().facebookPageToken }, 'Facebook');
        comments = comments.filter(x => x !== c);
        return `Replied to ${c.who} on Facebook.`;
      }
      copy(text);
      await openExternal(`https://www.youtube.com/watch?v=${encodeURIComponent(c.videoId)}&lc=${encodeURIComponent(c.id)}`);
      comments = comments.filter(x => x !== c);
      return `${c.who}'s comment is open on YouTube with your reply copied. Press Reply, paste and send.`;
    },
    // Runs only after his OK. Facebook: posted now, or scheduled (10 minutes to 30 days ahead). Everything goes on the content calendar.
    async post({ platform = 'facebook', text, when = '', link = '' } = {}) {
      text = String(text || '').trim();
      if (!text) throw new Error('What should the post say?');
      const p = String(platform || 'facebook').toLowerCase();
      if (!/face ?book|fb/.test(p)) {
        if (plan) plan.add({ date: String(when || 'today').slice(0, 10), platform: /you ?tube/.test(p) ? 'youtube' : p, idea: text });
        return /you ?tube/.test(p) ? 'Videos are uploaded in YouTube Studio; I put it on your content calendar.' : `I can't post on ${p} yet; I put it on your content calendar.`;
      }
      if (!fb()) throw new Error('Facebook is not connected. Add your Page in Settings › Social.');
      const form = { message: text, access_token: cfg().facebookPageToken };
      if (/^https?:\/\//i.test(String(link || ''))) form.link = String(link);
      const at = when && !/^(now|today)$/i.test(String(when)) ? parseWhen(when, tz) : NaN;
      if (Number.isFinite(at)) { form.published = 'false'; form.scheduled_publish_time = String(checkSchedule(at, now())); }
      else if (when && !/^(now|today)$/i.test(String(when))) throw new Error(`I couldn't tell when "${when}" is.`);
      await post(FB + encodeURIComponent(cfg().facebookPageId) + '/feed', form, 'Facebook');
      if (plan) plan.add({ date: Number.isFinite(at) ? String(when).slice(0, 10) : 'today', time: Number.isFinite(at) ? String(when).slice(11, 16) : '', platform: 'facebook', idea: text, status: Number.isFinite(at) ? 'scheduled' : 'posted' });
      if (!Number.isFinite(at)) return 'Posted on your Facebook Page.';
      const d = new Date(at);
      return `Scheduled on Facebook for ${d.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz || undefined })} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz || undefined }).replace(':00', '')}.`;
    },
    // "What's on my content calendar this week?" (planned ideas plus posts scheduled on Facebook).
    async calendar({ range = 'week' } = {}) {
      if (!plan) throw new Error('The content calendar is not available here.');
      const r = String(range || 'week').toLowerCase().trim().replace(/^(on |this )/, '');
      const n = now(), k = w => dayKey(w, n, tz);
      let from = k('today'), to = k('in 7 days'), label = 'this week';
      if (r === 'today') { to = k('tomorrow'); label = 'today'; }
      else if (/month/.test(r)) { to = k('in 30 days'); label = 'this month'; }
      else if (r !== 'week' && k(r)) { from = k(r); to = dayKey('tomorrow', parseWhen(from + 'T12:00', tz), tz); label = r === 'tomorrow' ? 'tomorrow' : 'on ' + new Date(from + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }); }
      return speakPlan(plan.between(from, to), label);
    },
    addPlan(a) {
      if (!plan) throw new Error('The content calendar is not available here.');
      const it = plan.add({ date: a.date || a.when || 'today', platform: a.platform, idea: a.idea || a.text });
      const day = new Date(it.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
      return `Added to your content calendar for ${day}.`;
    },
    async test() {
      const out = [];
      if (yt()) { const c = await ytChannel(); out.push(`YouTube: ${c.snippet && c.snippet.title}`); }
      if (fb()) { const p = await get(fbUrl(encodeURIComponent(cfg().facebookPageId), { fields: 'name' }), 'Facebook'); out.push(`Facebook: ${p.name}`); }
      if (!out.length) throw new Error('Add your YouTube channel and key, or your Facebook Page and token, first.');
      return 'Connected · ' + out.join(' · ');
    }
  };
}

module.exports = { parseFeed, findChannel, createSocial, createContentCalendar, channelRef, waitingYouTube, waitingFacebook, speakYouTube, speakFacebook, speakPlan, checkSchedule };
