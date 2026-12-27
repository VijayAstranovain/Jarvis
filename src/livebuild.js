// "Show me how a volcano works", "build me a 3D house with two floors" (26 Dec): Jarvis writes a small live page and opens
// it. "Make the lava slower" changes it. One tool for simulations, 3D models and explaining something by drawing it.
// The page is code a brain wrote, so it runs locked in: no internet, no files, no way into Jarvis.
const fs = require('fs');
const path = require('path');
const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const RULES = `Rules for the page:
- One complete HTML document. All CSS and JavaScript inside it. No other files, no links, no fonts or pictures from the internet: there is no internet.
- For 3D use three.js with exactly: <script type="module"> import * as THREE from 'three'; ... </script>. Only the core is there: no OrbitControls or other add-ons, so write dragging to turn and the wheel to zoom yourself. For 2D use a canvas or SVG.
- It fills the window at any size and handles resize. Dark, calm background, good light and shadow, real proportions, smooth motion.
- Short labels in plain words where they teach something, readable, never over each other. Sliders or buttons for the one to four things worth playing with, each with a clear label, all in one small panel that can be used with the keyboard.
- True to how the thing really works. Where you simplify, one small line says so.
- It must run without errors. No placeholder parts.`;
const makePrompt = (what, name) => `Build one live page for ${name}, who asked his assistant: "${what}"
Think what he wants to see and understand, or what the object looks like in real life, and make that well.
${RULES}
Reply with only the HTML, starting with <!doctype html>.`;
const changePrompt = (html, how, name) => `Here is a live page. ${name} says: "${how}"
Make exactly that change and keep everything else as it is.
${RULES}
Reply with only the full new HTML, starting with <!doctype html>.

${html}`;
const fixPrompt = (html, errors) => `This page has errors when it runs:\n${errors.slice(0, 5).join('\n')}\n\nFix them, change nothing else.\n${RULES}\nReply with only the full HTML, starting with <!doctype html>.\n\n${html}`;
function takeHtml(raw) {
  const s = String(raw || ''), a = s.search(/<!doctype html|<html/i), b = s.toLowerCase().lastIndexOf('</html>');
  if (a < 0 || b < a) throw new Error('the page came out unfinished');
  return s.slice(a, b + 7);
}
// The page as it is opened: where three.js is, and a policy that lets nothing in or out.
function locked(html, threeUrl) {
  const head = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' ${threeUrl}; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; worker-src blob:"><script type="importmap">{"imports":{"three":"${threeUrl}"}}</script>`;
  const clean = html.replace(/<meta[^>]+http-equiv=["']?content-security-policy[^>]*>/gi, '').replace(/<script[^>]+type=["']importmap["'][\s\S]*?<\/script>/gi, '');
  return /<head[^>]*>/i.test(clean) ? clean.replace(/<head[^>]*>/i, m => m + head) : clean.replace(/<html[^>]*>/i, m => `${m}<head>${head}</head>`);
}
// think(prompt) -> text. view(html, title) -> errors seen while it ran. dir: where the pages are kept.
function createLive({ dir, think, view, name = () => 'sir', log = () => {} }) {
  const index = path.join(dir, 'pages.json');
  const list = () => { try { return JSON.parse(fs.readFileSync(index, 'utf8')); } catch { return []; } };
  const fileOf = ref => path.join(dir, ref + '.html');
  const keep = (rec, html) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(fileOf(rec.ref), html); fs.writeFileSync(index, JSON.stringify(list().filter(x => x.ref !== rec.ref).concat(rec).slice(-200), null, 1)); };
  async function ready(html, title) {
    let errors = await view(html, title);
    if (!errors.length) return html;
    log('live page: ' + clip(errors.join(' | '), 300));
    html = takeHtml(await think(fixPrompt(html, errors))); errors = await view(html, title);
    if (errors.length) throw new Error('I built it, but it still has a fault: ' + clip(errors[0], 120));
    return html;
  }
  const pick = ref => { const l = list(), r = String(ref || '').toUpperCase(); return l.find(x => x.ref === r) || l[l.length - 1]; };
  return {
    list,
    async make({ what }) {
      if (!String(what || '').trim()) throw new Error('What should I show you?');
      const ref = 'V' + (list().reduce((m, x) => Math.max(m, Number(x.ref.slice(1)) || 0), 0) + 1), title = clip(what, 60);
      const html = await ready(takeHtml(await think(makePrompt(clip(what, 1200), name()))), title);
      keep({ ref, what: clip(what, 200), at: Date.now() }, html);
      return "It's on your screen, sir. Tell me what to change.";
    },
    async change({ ref, how }) {
      const p = pick(ref); if (!p) throw new Error('There is nothing live to change yet.');
      const html = await ready(takeHtml(await think(changePrompt(fs.readFileSync(fileOf(p.ref), 'utf8'), clip(how, 1200), name()))), p.what);
      keep(p, html); return 'Changed. Have a look.';
    },
    async open({ ref } = {}) { const p = pick(ref); if (!p) throw new Error("I haven't built anything live yet."); await view(fs.readFileSync(fileOf(p.ref), 'utf8'), p.what); return null; }
  };
}
module.exports = { createLive, takeHtml, locked, makePrompt };
