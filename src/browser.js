// Browser operator (#12): Jarvis works inside websites in his own browser window, step by step.
// He reads the page, picks one step (click, type, choose, scroll, go to a link), shows it on a strip at the
// bottom of the page, and does it. He never types passwords (you sign in yourself, once: the window remembers),
// and anything that would submit, pay, post, send, book or delete waits for your OK first.
//
// The loop here only talks to a `page` object, so it is tested without a browser. main.js gives it a real
// Electron window; PAGE_JS below is what runs inside the website.

const MAX_STEPS = 15;

// Buttons and links whose words mean "this changes something out there".
const RISKY_WORDS = /\b(submit|pay|payment|place (?:the )?order|order now|buy|purchase|checkout|check out|proceed to (?:pay|checkout)|post|publish|tweet|share|send|reply|comment|delete|remove|erase|discard|confirm|book|reserve|transfer|withdraw|donate|subscribe|unsubscribe|sign up|signup|register|create account|apply|upload|save changes|update account|close account|deactivate|cancel (?:order|booking|subscription|account)|log ?out|sign ?out|approve|accept|agree)\b/i;
// Pressing Enter in a search box only searches; anywhere else it may send the form.
const SEARCHY = /\b(search|find|query|look ?up|q)\b/i;

function riskOf(step, item) {
  if (!step) return '';
  if (step.do === 'click' && item) {
    const words = `${item.label || ''} ${item.value || ''}`;
    if (item.type === 'submit' && !SEARCHY.test(words + ' ' + (item.form || ''))) return `press “${clip(item.label || 'Submit', 60)}”`;
    if (RISKY_WORDS.test(words)) return `press “${clip(item.label, 60)}”`;
  }
  if (step.do === 'press' && /^enter$/i.test(step.key || '') && item && item.inForm && !(item.type === 'search' || SEARCHY.test(`${item.label} ${item.name || ''}`))) return `press Enter in “${clip(item.label || 'the form', 60)}” (it sends the form)`;
  return '';
}
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// What the brain sees: the page in a few lines, one numbered line per thing it can use.
function pageForPrompt(snap) {
  const items = (snap.items || []).map(i => `[${i.ref}] ${i.kind}${i.type && i.kind === 'field' ? ` (${i.type})` : ''}: ${clip(i.label, 80) || '(no label)'}${i.value ? ` = “${clip(i.value, 40)}”` : ''}${i.options ? ` options: ${i.options.slice(0, 12).map(o => clip(o, 30)).join(' | ')}` : ''}`);
  return `Page: ${clip(snap.title, 100)}\nAddress: ${clip(snap.url, 200)}\n\nWhat it says:\n${clip(snap.text, 2500)}\n\nThings you can use:\n${items.join('\n') || '(nothing to click yet)'}`;
}

function stepPrompt(goal, snap, history, name = 'sir') {
  return `You are Jarvis, operating a website in a browser window for ${name}. Goal: ${goal}

Steps done so far:
${history.length ? history.map((h, i) => `${i + 1}. ${h}`).join('\n') : '(none yet)'}

${pageForPrompt(snap)}

Choose the ONE next step. Reply with only JSON, one of:
{"do":"click","ref":N,"say":"what you are doing, a few words"}
{"do":"type","ref":N,"text":"...","say":"..."}            (fills a field; never a password)
{"do":"select","ref":N,"value":"option text","say":"..."}
{"do":"press","ref":N,"key":"Enter","say":"..."}
{"do":"goto","url":"https://...","say":"..."}
{"do":"scroll","dir":"down"|"up","say":"..."}
{"do":"login","say":"..."}       (the page needs ${name} to sign in: he types the password himself)
{"do":"done","answer":"one or two spoken sentences: what was done, or what you found"}
{"do":"ask","question":"one short question, when you need a detail only ${name} knows"}
Finding or comparing things (products, prices, reviews): read them from the page text above; scroll only to read further; once you have enough (or after 4 scrolls on a page), say done with the answer: names, prices and why.
Rules: only use refs from the list. Fill a form completely before the button that sends it. If the goal is reached or it is waiting on the final send/pay/post button and he already approved it, say done. Never invent details (addresses, card numbers): ask.`;
}

function parseStep(raw) {
  const s = String(raw || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        const j = JSON.parse(s.slice(start, i + 1));
        if (!j || typeof j.do !== 'string') return null;
        j.do = j.do.toLowerCase();
        if (j.ref !== undefined) j.ref = Number(j.ref);
        return j;
      } catch { return null; }
    }
  }
  return null;
}

// Where to start when he names a site but gives no link.
function startUrl(url, goal) {
  const u = String(url || '').trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(u)) return 'https://' + u;
  const q = u || goal;
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
}

// The loop. page: { open(url), snapshot(), click(ref), type(ref, text), select(ref, value), press(ref, key), scroll(dir), banner(text), settle() }
// think(prompt) -> raw brain text; approve(text) -> bool (his OK); signIn(text) -> bool (he signed in himself).
async function operate({ goal, url = '' }, { page, think, approve, signIn, log = () => {}, name = 'sir', maxSteps = MAX_STEPS }) {
  if (!String(goal || '').trim()) throw new Error('What should I do on the website?');
  const history = [];
  await page.open(startUrl(url, goal));
  await page.settle();
  let bad = 0;
  for (let n = 0; n < maxSteps; n++) {
    const snap = await page.snapshot();
    const step = parseStep(await think(stepPrompt(goal, snap, history, name)));
    if (!step) { if (++bad >= 2) throw new Error("I couldn't work out the page."); continue; }
    const item = Number.isFinite(step.ref) ? (snap.items || []).find(i => i.ref === step.ref) : null;
    const label = clip(step.say || '', 80);
    log(`browser step ${n + 1}: ${JSON.stringify(step).slice(0, 200)}`);
    if (step.do === 'done') { await page.banner('Done'); return clip(step.answer || 'Done.', 400); }
    if (step.do === 'ask') { await page.banner('Waiting for you'); return clip(step.question || 'What should I fill in?', 300); }
    if (step.do === 'login') {
      await page.banner('Please sign in yourself, then tap Done');
      const ok = await signIn(`Sign in on ${hostOf(snap.url)} yourself, in the Jarvis browser window. I never type passwords. Tap Done when you're in.`);
      if (!ok) return `Stopped: I waited for you to sign in to ${hostOf(snap.url)}.`;
      history.push(`${name} signed in himself`); await page.settle(); continue;
    }
    if (['click', 'type', 'select', 'press'].includes(step.do) && !item) { history.push(`(tried ref ${step.ref}, which is not on the page)`); if (++bad >= 3) throw new Error('The page kept changing under me.'); continue; }
    if (step.do === 'type' && item && (item.type === 'password' || /\b(password|passcode|pin|otp|cvv|cvc)\b/i.test(item.label))) {
      history.push(`(did not type into "${item.label}": ${name} types secrets himself)`);
      await page.banner('Please type it yourself, then tap Done');
      const ok = await signIn(`Please type your ${/otp/i.test(item.label) ? 'code' : 'password'} into “${clip(item.label, 40)}” yourself. Tap Done when it's in.`);
      if (!ok) return 'Stopped: that needs your password, and I never type passwords.';
      continue;
    }
    const risk = riskOf(step, item);
    if (risk) {
      await page.banner(`Needs your OK: ${risk}`);
      const ok = await approve(`On ${hostOf(snap.url)}: ${risk}\n\nDone so far:\n${history.slice(-6).map(h => '• ' + h).join('\n') || '• (nothing yet)'}`, `${risk} on ${hostOf(snap.url)}`);
      if (!ok) { await page.banner('Stopped: you said no'); return `Okay, I stopped before the ${hostOf(snap.url)} page could ${/press/.test(risk) ? 'send anything' : 'change anything'}. It's open for you.`; }
    }
    await page.banner(label || describeStep(step, item));
    try {
      if (step.do === 'click') await page.click(step.ref);
      else if (step.do === 'type') await page.type(step.ref, String(step.text ?? ''));
      else if (step.do === 'select') await page.select(step.ref, String(step.value ?? ''));
      else if (step.do === 'press') await page.press(step.ref, String(step.key || 'Enter'));
      else if (step.do === 'scroll') await page.scroll(step.dir === 'up' ? 'up' : 'down');
      else if (step.do === 'goto') { if (!/^https?:\/\//i.test(String(step.url || ''))) throw new Error('only web links'); await page.open(step.url); }
      else { history.push(`(unknown step "${step.do}")`); continue; }
      history.push(describeStep(step, item) + (risk ? ' (approved)' : ''));
    } catch (e) { history.push(`${describeStep(step, item)} failed: ${clip(e.message, 80)}`); }
    await page.settle();
  }
  await page.banner('Paused: too many steps');
  return `I took ${maxSteps} steps and stopped there. The page is open for you.`;
}

function describeStep(s, item) {
  const what = item ? `“${clip(item.label, 50)}”` : '';
  switch (s.do) {
    case 'click': return `Clicked ${what}`;
    case 'type': return `Typed “${clip(s.text, 40)}” into ${what}`;
    case 'select': return `Chose “${clip(s.value, 40)}” in ${what}`;
    case 'press': return `Pressed ${s.key || 'Enter'} in ${what}`;
    case 'scroll': return `Scrolled ${s.dir === 'up' ? 'up' : 'down'}`;
    case 'goto': return `Went to ${clip(s.url, 80)}`;
    default: return s.do;
  }
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'the website'; } };

// ---- runs inside the website (Electron executeJavaScript). Kept as plain strings so nothing leaks between pages.
const PAGE_JS = {
  snapshot: `(() => {
    const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
    const txt = s => String(s || '').replace(/\\s+/g, ' ').trim();
    const labelOf = el => {
      const byId = el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      const wrap = el.closest('label');
      const lab = el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(' ').map(id => txt((document.getElementById(id) || {}).innerText)).join(' ').trim()
        || (byId && txt(byId.innerText)) || (wrap && wrap !== el && txt(wrap.innerText)) || el.placeholder || el.title;
      if (lab) return txt(lab);
      if (el.tagName === 'INPUT' && /^(submit|button)$/i.test(el.type)) return txt(el.value);
      return txt(el.innerText || el.textContent) || txt((el.querySelector('img[alt]') || {}).alt) || el.name || '';
    };
    document.querySelectorAll('[data-jarvis-ref]').forEach(el => el.removeAttribute('data-jarvis-ref'));
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=searchbox],[role=textbox],[contenteditable=""],[contenteditable=true]';
    const items = []; let ref = 1;
    for (const el of document.querySelectorAll(sel)) {
      if (items.length >= 150) break;
      if (el.closest('#jarvis-strip') || !vis(el) || el.disabled) continue;
      const tag = el.tagName.toLowerCase(), role = el.getAttribute('role') || '';
      const field = /^(input|textarea|select)$/.test(tag) || el.isContentEditable || /textbox|searchbox|combobox/.test(role);
      const type = tag === 'select' ? 'choice' : tag === 'textarea' || el.isContentEditable ? 'text' : (el.type || role || '').toLowerCase();
      const button = !field || /^(submit|button|reset|image)$/.test(type);
      const it = { ref, kind: tag === 'a' || role === 'link' ? 'link' : button ? 'button' : /^(checkbox|radio)$/.test(type) ? type : 'field', type: button && tag === 'button' ? (el.type || 'button') : type, label: labelOf(el).slice(0, 120) };
      if (it.kind === 'field' && type !== 'password' && 'value' in el && el.value) it.value = String(el.value).slice(0, 60);
      if (type === 'password' && el.value) it.value = '••••';
      if (/^(checkbox|radio)$/.test(type)) it.value = el.checked ? 'checked' : '';
      if (tag === 'select') it.options = [...el.options].map(o => txt(o.text)).slice(0, 30);
      if (el.form || el.closest('form')) { it.inForm = true; const f = el.form || el.closest('form'); it.form = txt((f.getAttribute('aria-label') || f.getAttribute('role') || f.action || '')).slice(0, 80); }
      if (el.name) it.name = String(el.name).slice(0, 40);
      el.setAttribute('data-jarvis-ref', String(ref));
      items.push(it); ref++;
    }
    const strip = document.getElementById('jarvis-strip');
    const body = document.body ? txt(String(document.body.innerText || '').replace(strip ? strip.innerText : '\\u0000', '')) : '';
    /* The text around where the page is scrolled to, so scrolling shows him new results (the first 4,000
       characters never changed, and he scrolled a shop's list fifteen times looking for prices: Dec 24). */
    const at = Math.max(0, Math.floor(body.length * (scrollY / Math.max(1, document.documentElement.scrollHeight)) - 1500));
    return { url: location.href, title: document.title, text: body.slice(at, at + 9000), items };
  })()`,
  find: ref => `document.querySelector('[data-jarvis-ref="${Number(ref)}"]')`,
  click: ref => `(() => { const el = ${PAGE_JS.find(ref)}; if (!el) throw new Error('not on the page'); el.scrollIntoView({ block: 'center' }); el.focus && el.focus(); el.click(); return true; })()`,
  type: (ref, text) => `(() => { const el = ${PAGE_JS.find(ref)}; if (!el) throw new Error('not on the page'); el.scrollIntoView({ block: 'center' }); el.focus();
    const v = ${JSON.stringify(String(text))};
    if (el.isContentEditable) { document.execCommand('selectAll', false, null); document.execCommand('insertText', false, v); return true; }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
  select: (ref, value) => `(() => { const el = ${PAGE_JS.find(ref)}; if (!el) throw new Error('not on the page'); const want = ${JSON.stringify(String(value).toLowerCase())};
    const o = [...el.options].find(o => o.text.trim().toLowerCase() === want || o.value.toLowerCase() === want) || [...el.options].find(o => o.text.toLowerCase().includes(want));
    if (!o) throw new Error('no such option'); el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return o.text.trim(); })()`,
  press: (ref, key) => `(() => { const el = ${PAGE_JS.find(ref)} || document.activeElement; const k = ${JSON.stringify(String(key))}; el.focus && el.focus();
    const ev = t => el.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, keyCode: k === 'Enter' ? 13 : 0, which: k === 'Enter' ? 13 : 0, bubbles: true, cancelable: true }));
    const go = ev('keydown'); ev('keypress'); ev('keyup');
    if (go && k === 'Enter' && el.form) { el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }
    return true; })()`,
  scroll: dir => `window.scrollBy({ top: ${dir === 'up' ? -0.8 : 0.8} * innerHeight, behavior: 'instant' }), true`,
  // The strip at the bottom of the page: what Jarvis is doing right now.
  banner: text => `(() => { let s = document.getElementById('jarvis-strip');
    if (!s) { s = document.createElement('div'); s.id = 'jarvis-strip'; s.setAttribute('style', 'position:fixed;z-index:2147483647;bottom:14px;left:50%;transform:translateX(-50%);max-width:80vw;padding:8px 16px;border-radius:999px;background:#0a0f18ee;color:#e8f1ff;font:600 13px/1.3 Segoe UI,system-ui,sans-serif;box-shadow:0 4px 18px #0006;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'); (document.body || document.documentElement).appendChild(s); }
    s.textContent = 'Jarvis · ' + ${JSON.stringify(String(text))}; return true; })()`
};

module.exports = { operate, riskOf, parseStep, stepPrompt, pageForPrompt, startUrl, describeStep, PAGE_JS, RISKY_WORDS, MAX_STEPS };
