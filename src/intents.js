// Clear, common commands that never need to wait on (or be misread by) the brain.
// Returns a plan like the brain's, or null to let the brain decide.
const plan = (say, actions) => ({ say, addressed: true, actions, remember: '' });

// "show my follow-ups", "list follow-ups", "any follow-ups due", "what follow-ups do I have today", "my follow-ups".
const FU = "follow[ -]?ups?";
const WHEN = "(?: (?:due|pending|for today|today|this week|list))*";
const FOLLOWUP_ASKS = [
  `^(?:please |can you |could you )?(?:show|list|read|tell|give|check|open)(?: me)?(?: out)?(?: all)?(?: (?:my|the|today'?s|pending|due|open))* ${FU}${WHEN}$`,
  `^(?:are there |do i have |is there )?any(?: more| new)? ${FU}${WHEN}$`,
  `^(?:what|which|how many) ${FU}(?: do i have| are (?:there|due|pending)| have i got)?${WHEN}$`,
  `^(?:my|pending|today'?s|due|open)(?: (?:my|pending|today'?s|due|open))* ${FU}${WHEN}$`,
  `^${FU}(?: list| due| pending| for today| today)+$`
].map(x => new RegExp(x, 'i'));
const askFollowups = t => FOLLOWUP_ASKS.some(rx => rx.test(String(t).trim().replace(/[?.!]+$/, '')));

// A repository named in the sentence: "the Jarvis repo", "repo rankpulse", "github repo Jarvis", "repository called hrms".
const NOT_A_REPO = new Set(['my', 'the', 'a', 'an', 'your', 'own', 'our', 'this', 'that', 'which', 'every', 'all', 'its', 'his', 'her', 'github', 'git', 'hub', 'new', 'same', 'other', 'any', 'one', 'code', 'i', 'you', 'to', 'in', 'on', 'of', 'is', 'and', 'or', 'not', 'just', 'go', 'open', 'check', 'see', 'repo', 'repos', 'repository', 'repositories', 'thing', 'things', 'want', 'dont', "don't", 'coding', 'are', 'were', 'it', 'about', 'there', 'what', 'whats', "what's"]);
function namedRepo(t) {
  const s = String(t || '');
  const ok = w => w && !NOT_A_REPO.has(w.toLowerCase()) && /[a-z]/i.test(w);
  let m;
  for (const rx of [/\b(?:repo|repository|project)(?: (?:called|named))? ([A-Za-z][\w.-]{1,40}(?:\/[\w.-]{1,60})?)/gi, /\b([A-Za-z][\w.-]{1,40}(?:\/[\w.-]{1,60})?) (?:repo|repository)\b/gi]) {
    rx.lastIndex = 0;
    while ((m = rx.exec(s))) if (ok(m[1])) return m[1];
  }
  return '';
}

function match(raw, name = 'Jarvis') {
  const who = String(name || 'Jarvis').replace(/[^\p{L} ]/gu, '') || 'Jarvis';
  const t = String(raw || '').trim().replace(new RegExp(`^(hey |ok |okay |hi )?(jarvis|${who})[,.!]?\\s*`, 'i'), '').replace(/[.!?]+$/, '');
  if (!t || t.length > 300) return null;
  // Several questions in one sentence (credits, who has access, how many apps: 26 Dec) are all answered.
  if (/\bazure\b/i.test(t)) {
    const money = /\b(credits?|balance)\b/i.test(t), who = /\b(who|people|users?)\b.*\baccess\b|\baccess\b.*\b(who|people|users?)\b/i.test(t), what = /\b(apps?|websites?|sites?|vms?|servers?|machines?|resources?)\b/i.test(t);
    if (who || (money && what)) return plan('Checking Azure.', [money && { type: 'azure_credits', account: 'all' }, who && { type: 'azure_access', account: 'all' }, what && { type: 'azure_overview', account: 'all' }].filter(Boolean));
  }
  if (t.length > 120) return null;
  let m;
  if (/\bazure\b/i.test(t) && /\b(credits?|balance)\b/i.test(t)) return plan('Checking your Azure credits.', [{ type: 'azure_credits', account: 'all' }]);
  if (/\bazure\b/i.test(t) && /\b(up|down|running|status|check|how|website|site|app|vm|working)\b/i.test(t)) return plan('Checking Azure.', [{ type: 'azure_overview', account: 'all' }]);
  if (/\bhostinger\b/i.test(t)) return plan('Checking Hostinger.', [{ type: 'hosting_overview', account: 'all' }]);
  // HR and recruiter (#33): "screen the CVs", "screen the resumes for the SEO role", "open H2's CV".
  if ((m = t.match(/^(?:please )?(?:screen|check|go through|review|rank)(?: all)?(?: the| my)?(?: new)? (?:cvs?|resumes?|résumés?|applications?|candidates?)(?: for (?:the )?(.{2,60}?)(?: role| job| position| opening)?)?$/i))) return plan('', [{ type: 'hire_screen', role: m[1] || '' }]);
  if ((m = t.match(/^(?:please )?open (h\d{1,3})(?:'s)? (?:cv|resume)$/i))) return plan('', [{ type: 'hire_open', ref: m[1].toUpperCase() }]);
  // Data analyst (#32): "open my sales sheet", "analyse D2", "analyse <google sheet link>", "chart sales by month".
  if ((m = t.match(/^(?:please )?(?:analy[sz]e|look at|read|load|open)(?: the| my)? (.{2,80}?) (?:sheet|spreadsheet|excel(?: sheet| file)?|xlsx|csv(?: file)?|workbook)$/i)) && !/^(google|chrome)$/i.test(m[1]) && !(/^(?:please )?open\b/i.test(t) && /\b(gst|invoices?|bills?|accounts?)\b/i.test(m[1]))) return plan('', [{ type: 'data_open', file: m[1] }]);
  if ((m = t.match(/^(?:please )?(?:analy[sz]e|look at)(?: the)? (d\d{1,3}|https?:\/\/docs\.google\.com\/spreadsheets\/\S+)$/i))) return plan('', [{ type: 'data_open', file: m[1] }]);
  if ((m = t.match(/^(?:please )?(?:make |draw )?(?:an? )?(bar |line |pie )?(?:chart|graph) (?:of |for |showing )?(.{3,})$/i))) return plan('', [{ type: 'data_chart', question: m[2], ...(m[1] ? { kind: m[1].trim().toLowerCase() } : {}) }]);
  if ((m = t.match(/^(?:please )?(?:open|show(?: me)?) (c\d{1,4})$/i))) return plan('', [{ type: 'chart_open', ref: m[1].toUpperCase() }]);
  // Designer's helper (#31): "make an Instagram post image for our Diwali offer", "a YouTube thumbnail for my SEO video",
  // "make G1 blue", "G1 as a story", "open G1".
  if ((m = t.match(/^(?:please )?(?:make|create|design|draw|give me)(?: me)? (?:an? |the |one )?((?:[\w-]+ ){0,4}?(?:image|picture|pic|graphic|creative|thumbnail|banner|poster|cover(?: image| photo)?|header image))(?: for (instagram|insta|facebook|fb|linkedin|youtube|whatsapp|twitter|my website|the website))?\s+(?:about|on|for|saying)\s+(.{3,})$/i))) {
    return plan('', [{ type: 'design_make', size: require('./designer').sizeOf(`${m[1]} ${m[2] || ''}`), topic: m[3] }]);
  }
  if ((m = t.match(/^(?:please )?(?:make|redo|change|turn|draw|do) (g\d{1,4}) (?:as |into |in )?(.{2,})$/i))) return plan('', [{ type: 'design_change', ref: m[1].toUpperCase(), how: m[2] }]);
  if ((m = t.match(/^(?:please )?(?:open|show(?: me)?) (g\d{1,4})$/i))) return plan('', [{ type: 'design_open', ref: m[1].toUpperCase() }]);
  // Copywriter (#30): "write an Instagram post about our Diwali offer", "make P1 shorter", "post P1 on Facebook".
  if ((m = t.match(/^(?:please )?(?:write|draft|create|make|give me)(?: me)? (?:an? |some |the |\d+ |five |ten |three )?((?:(?:instagram|insta|facebook|fb|linkedin|twitter|whatsapp|youtube|google|meta) )?(?:post|ad copy|ads?|brochure(?: text)?|flyer|website (?:text|copy)|landing page(?: text)?|home ?page(?: text)?|captions?|taglines?|slogans?|newsletter|marketing email|(?:reel|video) script))(?: for (?:instagram|insta|facebook|fb|linkedin|twitter|google))?\s+(?:about|on|for)\s+(.{3,})$/i))) {
    const k = require('./copywriter').kindOf(m[1] + ' ' + (t.match(/ for (instagram|insta|facebook|fb|linkedin|twitter|google)\b/i) || ['', ''])[1]);
    return plan('', [{ type: 'copy_write', kind: k.kind, platform: k.platform, topic: m[2] }]);
  }
  if ((m = t.match(/^(?:please )?(?:make|rewrite|redo|write) (p\d{1,4})(?: again)? (.{3,})$/i))) return plan('', [{ type: 'copy_revise', ref: m[1].toUpperCase(), how: m[2] }]);
  if ((m = t.match(/^(?:please )?post (p\d{1,4})(?: on (?:my )?(?:facebook|fb)(?: page)?)?(?: now)?$/i))) return plan('', [{ type: 'copy_post', ref: m[1].toUpperCase(), when: 'now' }]);
  if ((m = t.match(/^(?:please )?(?:open|show(?: me)?) (p\d{1,4})$/i))) return plan('', [{ type: 'copy_open', ref: m[1].toUpperCase() }]);
  // Customer support (#29): "answer my client messages", "send S1", "send the answers", "I'll handle S2", "for clients: …".
  if (/^(?:please )?(?:answer|check|reply to|handle|go through)(?: my| the| all)? (?:new )?(?:client|customer|support)(?: messages| questions| queries| enquiries| inquiries| mails| emails)?$|^(?:any|are there any) (?:new )?(?:client|customer|support) (?:messages|questions|queries|enquiries|inquiries)(?: today)?$/i.test(t)) return plan('', [{ type: 'support_check' }]);
  if ((m = t.match(/^(?:please )?send (?:the )?(?:answer(?: to)? |reply(?: to)? )?(s\d{1,4})$/i))) return plan('', [{ type: 'support_send', ref: m[1].toUpperCase() }]);
  if (/^(?:please )?send (?:all )?(?:the |my )?(?:drafted |client |support )?(?:answers|replies)(?: to (?:the )?clients)?$/i.test(t)) return plan('', [{ type: 'support_send', ref: 'all' }]);
  if ((m = t.match(/^(?:i'?ll (?:handle|take|answer) (s\d{1,4})(?: myself)?|(s\d{1,4}),? i'?ll (?:handle|take|answer) (?:it|that)(?: myself)?|close (s\d{1,4}))$/i))) return plan('', [{ type: 'support_done', ref: (m[1] || m[2] || m[3]).toUpperCase() }]);
  if ((m = t.match(/^(?:for (?:clients|customers)|tell (?:clients|customers)(?: that)?|support note)\s*[:,-]?\s*(.{6,})$/i))) return plan('', [{ type: 'support_note', text: m[1] }]);
  // Project manager (#28): "add a task for Acme: send the quote by Friday", "what's due this week", "T3 is done", "weekly status".
  if ((m = t.match(/^(?:please )?(?:add|create|put|new)(?: a| an| the)? (?:task|to-?do)(?: to my list)?(?: for ([\w&'. -]{2,30}?)(?:\s*[:,-]\s*|\s+to\s+)|\s*[:,-]\s*|\s+(?:to\s+)?)(.{3,})$/i)) && !/^for\b/i.test(m[2])) {
    let title = m[2].replace(/^(?:that i need to |i need to )/i, ''), due = '';
    const d = title.match(/^(.+?)\s+(?:by|before|due|on)\s+(.{3,30})$/i) || title.match(/^(.+?)\s+(today|tomorrow|this week|next week|end of (?:the )?(?:week|month))$/i);
    if (d && require('./tasks').dueKey(d[2])) { title = d[1]; due = d[2]; }
    return plan('', [{ type: 'task_add', title, client: (m[1] || '').trim(), due }]);
  }
  if (/^(?:please )?(?:give me |write |make |prepare |do )?(?:the |my )?weekly (?:status|report|update)(?: report)?$|^how is (?:the|my) week going$/i.test(t)) return plan('', [{ type: 'task_status' }]);
  if ((m = t.match(/^(?:mark |tick )?(t\d{1,4})(?: as)?(?: is)? (?:done|finished|complete|completed)$|^(?:mark|tick) (t\d{1,4})(?: as)? (?:done|finished|complete|completed)$/i))) return plan('', [{ type: 'task_done', ref: (m[1] || m[2]).toUpperCase() }]);
  if ((m = t.match(/^(?:what(?:'s| is)|anything|is anything|what do i have) (due|late|overdue|open|pending)(?: (today|tomorrow|this week|next week))?(?: for ([\w&'. -]{2,30}))?$/i))) return plan('', [{ type: 'task_list', client: (m[3] || '').trim(), range: /late|overdue/i.test(m[1]) ? 'late' : (m[2] || (/due/i.test(m[1]) ? 'week' : 'open')).toLowerCase() }]);
  if ((m = t.match(/^(?:what are |show |list |read )?(?:my |the )?(?:open )?tasks(?: for ([\w&'. -]{2,30}))?$/i))) return plan('', [{ type: 'task_list', client: (m[1] || '').trim(), range: 'open' }]);
  // Coder (#27): "in the astraconnect project, add a dark mode switch", "open the pull request", "show me the changes".
  if ((m = t.match(/^(?:please )?(?:in|on|for) (?:my |the |our )?([\w.-]+(?: [\w.-]+)?) (?:project|repo|repository|code)[,:]?\s+(.{6,})$/i))) return plan('', [{ type: 'code_change', project: m[1], task: m[2].replace(/^(?:please |can you |could you )/i, '') }]);
  if (/^(?:please )?(?:open|make|create|raise|send) (?:a |the |my )?(?:pull request|pr)(?: for (?:it|that|this|the change))?(?: on github)?$|^send (?:it|that|the change) to github$/i.test(t)) return plan('', [{ type: 'code_pr', ref: 'that' }]);
  if (/^(?:please )?(?:show|open) (?:me )?(?:the|those|your) (?:code )?changes$/i.test(t)) return plan('', [{ type: 'code_show', ref: 'that' }]);
  if (/^(?:please )?(?:throw|throw away|discard|scrap|drop) (?:that|the|this) change(?: away)?$|^throw (?:that|the|this) change away$/i.test(t)) return plan('', [{ type: 'code_discard', ref: 'that' }]);
  if (/^(?:what|which|list|show)(?: me)? (?:are )?(?:my |the )?(?:code )?projects(?: do i have)?$|^what projects do i have$/i.test(t)) return plan('', [{ type: 'code_list' }]);
  // Learns by watching, points, focus, the memory map, live pages, brain and humour by voice (26 Dec).
  if ((m = t.match(/^(?:please )?(?:(?:now )?watch (?:me(?: (?:do|doing) (?:this|it|that))?|what i(?:'m| am)? do(?:ing)?|how i (.{3,60}?))|learn (?:this|it) from me|let me show you(?: (?:this|how (?:it'?s done|to do (?:it|this)|i (.{3,60}?))))?|i(?:'ll| will) show you how(?: to| i)? ?(.{3,60}?)?)(?: now| once| carefully)?$/i))) return plan('', [{ type: 'watch_me', what: m[1] || m[2] || m[3] || '' }]);
  if ((m = t.match(/^(?:ok(?:ay)?,? )?(?:now )?(?:it'?s )?your turn(?: now)?(?:[,.:]? *(?:and |now )?(?:do (?:it|the same) )?(?:for |with |this time )?(.{2,}))?$/i))) return plan('', [{ type: 'do_taught', name: '', details: (m[1] || '').trim() }]);
  if (/^what (?:have i|did i) (?:taught|teach|shown?) you(?: to do)?$|^what can you do that i (?:taught|showed) you$/i.test(t)) return plan('', [{ type: 'taught_list' }]);
  if ((m = t.match(/^(?:please )?(?:point (?:to|at|out)|show me where)(?: me)? (.{3,60}?)(?: is| are)?(?: on (?:the|my|this) screen)?$/i)) || (m = t.match(/^where(?:'s| is| are) (the .{2,50}?(?:button|icon|option|menu|link|tab|box|field|toggle|switch))(?: here| on (?:the|my|this) (?:screen|page))?$/i))) return plan('', [{ type: 'point_at', what: m[1] }]);
  if ((m = t.match(/^(?:please )?(?:(?:start |begin )?(?:a )?focus(?: mode| time| session)?|help me focus|keep me focused)(?: on (.{3,60}?))?(?: for (\d{1,3}|half an|an?) ?(minutes?|mins?|hours?))?(?: on (.{3,60}))?$/i)) && !/^(?:me|it|that|this)$/i.test(m[1] || '') && !/ me$/i.test(t)) return plan('', [{ type: 'focus_start', topic: (m[1] || m[4] || '').trim(), minutes: m[2] ? Math.round((/^half/i.test(m[2]) ? 0.5 : /^an?$/i.test(m[2]) ? 1 : Number(m[2])) * (/hour/i.test(m[3]) ? 60 : 1)) : 30 }]);
  if (/^(?:please )?(?:stop|end|finish|cancel) (?:the |my )?focus(?: mode| time| session)?$/i.test(t)) return plan('', [{ type: 'focus_stop' }]);
  if (/^(?:please )?(?:show|open|bring up|pull up)(?: me)? (?:your|the|my) (?:memory(?: map)?|brain(?: map)?|second brain|mind)$|^(?:show me )?(?:everything|what all|all) (?:that )?you know$/i.test(t)) return plan('', [{ type: 'map_show', about: '' }]);
  if ((m = t.match(/^(?:please )?(?:show|pull up|bring up|light up)(?: me)? (?:everything|all|whatever) (?:you know |we have |we know )?(?:about|on) (.{2,60})$/i))) return plan('', [{ type: 'map_show', about: m[1] }]);
  if ((m = t.match(/^(?:please )?(?:set |put |turn |change |make )?(?:your |the )?humou?r(?: level| setting)?(?: (?:to|at))? ?(\d{1,3})(?: ?%| percent)?$/i)) || (m = t.match(/^(?:please )?(?:be (more funny|less funny|funnier|more serious|serious)|(stop joking|no jokes|no more jokes)|(?:turn |put )?(?:your |the )?humou?r (up|down|off))$/i))) { const w = (m[1] || m[2] || m[3] || ''); return plan('', [{ type: 'set_humour', to: /more serious|less funny/i.test(w) ? 'less' : /funn/i.test(w) ? 'more' : /serious|jok/i.test(w) ? 'off' : w }]); }
  if (/\b(?:your|brain|model|ai|think)\b/i.test(t) && (m = t.match(/^(?:please )?(?:i )?(?:switch|change|move)(?: your| the)?(?: brain| model| ai)? (?:to|over to) (?:the |your )?(claude|chat ?gpt|gpt|codex|groq|grok|open ?router|local(?: brain| model)?|offline(?: brain| model)?)((?: (?:code|version|haiku|sonnet|opus|fable|sol|astra|terra|luna|(?:point |dot )?\d+(?:\.\d+)?))*)(?: brain| model| ai)?$/i)) || (m = t.match(/^(?:please )?(?:think|use|work) (?:with |using )?(claude|chat ?gpt|codex|groq|open ?router|the local (?:brain|model)|your local brain) (?:as your brain|to think|from now on|now)$/i))) return plan('', [{ type: 'set_brain', to: (m[1] + (m[2] || '')).trim() }]);
  if (/^(?:please )?(?:say|tell me|speak)(?: out loud)? (?:each|every|your) steps?(?: out loud| aloud)?(?: (?:as|while) you .*)?$/i.test(t)) return plan('', [{ type: 'set_narrate', on: true }]);
  if (/^(?:please )?(?:don'?t (?:say|tell me|speak) (?:each|every|your|the) steps?|work (?:quietly|silently)|stop (?:saying|telling me) (?:each|every|your) steps?)(?: out loud| aloud)?$/i.test(t)) return plan('', [{ type: 'set_narrate', on: false }]);
  // Video chat with Jarvis himself: the camera stays on and he looks when you ask about what he sees.
  if (/^(?:(?:ok|okay|so) )?(?:can|could|shall) (?:we|you) (?:have|do|start) (?:a )?video chat(?: with me)?$|^(?:start |let'?s (?:do |have )?)(?:a )?video chat(?: with me)?$|^video chat(?: with me)?$|^(?:turn|switch) on (?:the )?video chat$/i.test(t)) return plan('', [{ type: 'video_chat', on: true }]);
  if (/^(?:stop|end|close|finish|turn off|switch off) (?:the )?video chat$/i.test(t)) return plan('', [{ type: 'video_chat', on: false }]);
  // Everyday commands: done at once, whatever brain he uses.
  if (/^(?:please )?(?:take|grab|capture)(?: me)? (?:a |the )?screen ?shot(?: now)?$/i.test(t)) return plan('', [{ type: 'screenshot' }]);
  if (/^(?:please )?(?:lock)(?: (?:my|the|this))? (?:computer|pc|laptop|screen|system)$/i.test(t)) return plan('', [{ type: 'lock' }]);
  if ((m = t.match(/^(?:please )?(?:turn|put|bring)(?: (?:the|my))? volume (up|down)$|^(?:please )?(?:turn|put) (up|down) (?:the |my )?volume$|^(?:please )?(raise|increase|lower|decrease|reduce) (?:the |my )?volume$|^volume (up|down)$/i))) return plan('', [{ type: 'media', cmd: /up|raise|increase/i.test(m[1] || m[2] || m[3] || m[4]) ? 'volume_up' : 'volume_down' }]);
  if (/^(?:please )?close (?:this|the|that)(?: current)? window$/i.test(t)) return plan('', [{ type: 'close_window', app: 'this' }]);
  if (/^(?:please )?(?:start|begin) (?:taking )?(?:the )?(?:meeting )?notes$|^(?:please )?take (?:meeting )?notes$/i.test(t)) return plan('', [{ type: 'meeting_start' }]);
  if (/^(?:please )?(?:stop|end|finish) (?:taking )?(?:the )?(?:meeting )?notes$/i.test(t)) return plan('', [{ type: 'meeting_stop' }]);
  if ((m = t.match(/^(?:please )?(?:set (?:a |an )?reminder|remind me) (?:in|for|after) (?:about )?(\d{1,3}|an?|one|two|three|five|ten|fifteen|twenty|thirty|half an) ?(minutes?|mins?|hours?)(?: from now)?(?:[:,]? ?(?:to|that|about)? (.{2,200}))?$/i)) || ((m = t.match(/^(?:please )?(?:remind me|set (?:a |an )?reminder) (?:to |about |for )?(.{2,200}?) (?:in|after) (\d{1,3}|an?|one|two|three|five|ten|fifteen|twenty|thirty|half an) ?(minutes?|mins?|hours?)$/i)) && (m = [m[0], m[2], m[3], m[1]]))) {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'half an': 0.5 }[m[1].toLowerCase()] ?? Number(m[1]);
    return plan('', [{ type: 'reminder', minutes: Math.max(1, Math.round(n * (/hour/i.test(m[2]) ? 60 : 1))), text: (m[3] || 'Time is up').trim() }]);
  }
  if ((m = t.match(/^(?:please )?(?:note (?:this|that)(?: down)?|make a note|take a note|write (?:this|that) down)(?:[:,]| that| of)? (.{3,400})$/i))) return plan('', [{ type: 'note', title: m[1].split(/\s+/).slice(0, 6).join(' '), text: m[1] }]);
  // "Cancel those jobs", "stop everything", "stop the washing machine search".
  if ((m = t.match(/^(?:please )?(?:cancel|stop|drop|abort)(?: (?:all|both|the|those|these|that|my|every))*(?: (?:running|background|old))* ?(?:jobs?|tasks?|searche?s?|everything|work)(?: (?:you'?re|you are) (?:doing|running))?$/i)) || /^(?:please )?(?:cancel|stop) (?:those|them|all|all of them|everything)$/i.test(t)) return plan('', [{ type: 'job_cancel', which: /\b(?:all|both|those|these|them|jobs|tasks|every|everything)\b/i.test(t) ? 'all' : 'that' }]);
  if ((m = t.match(/^(?:please )?(?:cancel|stop) (?:the |that |my )?(.{4,60}?) (?:search|job|task|research)$/i))) return plan('', [{ type: 'job_cancel', which: m[1] }]);
  // Weather: the answer, not a page (24 Dec).
  if ((m = t.match(/^(?:what'?s|what is|how'?s|how is|tell me|check|read me|get)(?: me)? (?:the )?(?:current )?(?:weather|temperature)(?: like)?(?: (?:right )?now| today| tomorrow)?(?: (?:in|at|for) ([\p{L} .'-]{2,40}?))?(?: (?:right )?now| today| tomorrow)?$/iu))) return plan('', [{ type: 'weather', place: (m[1] || '').trim(), day: /tomorrow/i.test(t) ? 'tomorrow' : 'now' }]);
  // His voice, his face, or both.
  const LEARN = '(?:please )?(?:can you |could you )?(?:learn|remember|save|add|register|enroll?|record|recogni[sz]e)';
  if (new RegExp(`^${LEARN} my (?:voice(?: profile)? and (?:my )?face|face and (?:my )?voice)(?: profile)?(?: now)?$`, 'i').test(t)) return plan('Look at the camera, sir. Hold still, this takes a few seconds.', [{ type: 'voice_learn' }, { type: 'face_learn' }]);
  if (new RegExp(`^${LEARN} my voice(?: profile)?(?: now)?$`, 'i').test(t) && !/recogni/i.test(t)) return plan('', [{ type: 'voice_learn' }]);
  if (/^(?:do|can|did|will) you (?:recogni[sz]e|know|identify|remember) my voice(?: now)?$|^whose voice is (?:this|it)$|^(?:is|have you) (?:my voice|got my voice) (?:saved|added|learned)$/i.test(t)) return plan('', [{ type: 'voice_who' }]);
  // His face.
  if (/^(?:please )?(?:can you )?(?:learn|remember|save|add|register|scan|memori[sz]e) my face(?: now)?$/i.test(t)) return plan('Look at the camera, sir. Hold still, this takes a few seconds.', [{ type: 'face_learn' }]);
  if (/^(?:do|can) you (?:recogni[sz]e|know) (?:me|my face)(?: now)?$|^(?:recogni[sz]e|identify) (?:me|my face)$|^who (?:am i|i am)$|^(?:i (?:have )?(?:just )?added my face[.,]? )(?:just now[.,]? )?(?:who am i|do you (?:know|recogni[sz]e) me)$|^who(?:'s| is) (?:here|in front of you)$|^(?:do you know|tell me) who i am$/i.test(t)) return plan('', [{ type: 'face_who' }]);
  if ((m = t.match(/^(?:please )?(?:set|put|turn|change|make)(?: down| up)? (?:the |my )?(?:system |computer |pc )?volume(?: down| up)? (?:to |at )?(\d{1,3}) ?(?:%|percent)?$/i)) || (m = t.match(/^volume (\d{1,3}) ?(?:%|percent)?$/i))) return plan('', [{ type: 'media', cmd: 'volume_set', level: Number(m[1]) }]);
  if ((m = t.match(/^(?:please )?save (?:this|it|that|the|this file|that file|the file|this note|the note)(?: file| note| document)?(?: (?:to|on|in) (?:the |my )?(desktop|documents|downloads))? as (.{2,80}?)(?: (?:to|on|in) (?:the |my )?(desktop|documents|downloads))?$/i))) return plan('', [{ type: 'save_file', name: m[2], folder: (m[1] || m[3] || 'desktop').toLowerCase() }]);
  // Background jobs: "what's the update?", "is it done?", "how is my task going?"
  if (/^(?:so |and |ok |okay )?(?:what'?s|what is|any) (?:the )?(?:update|status|progress)(?: on (?:it|that|my (?:tasks?|jobs?|work|change)|the (?:tasks?|jobs?|work|change)))?$|^(?:is|are) (?:it|that|my (?:task|job|change)|the (?:task|job|change)s?) (?:done|finished|ready)(?: yet)?$|^how(?:'s| is) (?:my |the )?(?:task|job|work|change) going$|^(?:show|list) (?:my )?(?:background )?jobs$/i.test(t)) return plan('', [{ type: 'job_status' }]);
  // GitHub search: "where is the Astranova website code", "which repo has the login page", "find X in my GitHub".
  if (/^(?:.*\b)?(?:where(?:'s| is| are| does)|which (?:repo|repository|project|account)|find|search(?: for)?|look for|locate)\b.*\b(?:code|repo|repos|repository|git ?hubs?|gits?|project)\b/i.test(t) && !/\b(mail|email|inbox|file on (?:my|the) pc|downloads?)\b/i.test(t)) return plan('Looking through your GitHub.', [{ type: 'github_search', query: t }]);
  if ((m = t.match(/^(?:what'?s|what is|anything) new (?:in|on|with) (?:my |the )?(.+?)(?: repo| repository| project| on github)?$|^(?:any |the )?(?:latest )?updates? (?:in|on|for) (?:my |the )?(.+?)(?: repo| repository| project| on github)?$|^what changed in (?:my |the )?(.+?)(?: repo| repository)?$/i)) && !/\b(mail|calendar|news|world|phone|messages?)\b/i.test(t)) return plan('', [{ type: 'github_news', repo: (m[1] || m[2] || m[3]).trim() }]);
  // "Fix the pending things and push" (24 Dec): real work, so it goes to the background worker with his whole sentence.
  if (/\b(fix|finish|complete|sort out)\b/i.test(t) && /\b(push|pending|all (?:this|these|the) (?:things?|issues?|bugs?|problems?)|this (?:job|log))\b/i.test(t) && !/\b(mail|email|calendar|follow[ -]?ups?)\b/i.test(t)) {
    const own = /\b(?:your|yourself|jarvis)\b/i.test(t) || !namedRepo(t);
    return plan('On it. I\'ll tell you when it\'s done.', [{ type: 'agent_task', goal: own ? `${t} (in the Jarvis repository, his own assistant: find what is pending, fix it, test it, and open a pull request)` : t }]);
  }
  // "Your own GitHub repo", "go to the Jarvis repo", "check the rankpulse repository" (24 Dec): that one repository, not every account.
  if (/\b(git ?hub|repo|repository|code ?base)\b/i.test(t) && !/\b(mail|email|inbox)\b/i.test(t)) {
    const own = /\b(?:your|ur)(?: own)?(?: git ?hub)? (?:repo|repository|code ?base|code|project)\b|\byour own git ?hub\b|\byour(?: own)? git ?hub\b/i.test(t);
    const named = namedRepo(t);
    if (named || own) return plan('', [{ type: 'github_news', repo: named || 'Jarvis' }]);
  }
  if (/\bgit ?hub\b/i.test(t) && /\b(how|check|status|repos?|pr|pull|issues?|notifications?)\b/i.test(t)) return plan('Checking GitHub.', [{ type: 'github_overview', account: 'all' }]);
  if (!/\b(whatsapp|messages?)\b/i.test(t) && (/^(?:so )?what (?:has )?(?:came|come) in (?:over ?night|last night|during the night|while i (?:was asleep|slept))\??$/i.test(t) || /^(?:any(?: new)?|my|the|read(?: me)?(?: my| the)?|tell me(?: my| the)?|give me(?: my| the)?|check(?: my| the)?) (?:over ?night|night'?s|morning) (?:e-?mails?|mails?|report)\??$/i.test(t) || /^any (?:e-?mails?|mails?) (?:over ?night|last night)\??$/i.test(t))) return plan('Let me see.', [{ type: 'morning_mail', do: 'report' }]);
  if (/\b(notifications?|any (new )?messages?|what came in|anything new)\b/i.test(t) && !/\b(send|reply)\b/i.test(t)) return plan('Checking.', [{ type: 'notify_check' }]);
  // Home devices (#20): "what devices are on my wifi", "scan my home network", "find devices at home".
  if (/^(?:please )?(?:scan|check|search) (?:my |the )?(?:home )?(?:wi-?fi|wifi|network)(?: for devices)?$|^what(?:'s| is| are)? (?:devices )?(?:connected )?(?:on|to) my (?:home )?(?:wi-?fi|wifi|network)$|^(?:find|discover|list) (?:the |my )?(?:home |smart )?devices(?: (?:at home|on my (?:wi-?fi|wifi|network)))?$|^what devices are (?:on|connected to) my (?:home )?(?:wi-?fi|wifi|network)$/i.test(t)) return plan('Looking around your Wi-Fi. It takes about half a minute.', [{ type: 'home_scan' }]);
  // Home security (#22) and scenes (#24): "show the front door camera", "who is at the door", "run the movie scene".
  if ((m = t.match(/^(?:please )?(?:show|open|check)(?: me)? (?:the |my )?(.{0,30}?)\s*(?:camera|cctv|cam)$/i))) return plan('', [{ type: 'camera_view', camera: m[1].trim() || 'door' }]);
  if (/^(?:who(?:'s| is) at|who is at|anyone at|is (?:someone|anyone) at) (?:the )?(?:front )?(?:door|gate)$/i.test(t)) return plan('', [{ type: 'camera_view', camera: /gate/i.test(t) ? 'gate' : 'door', question: 'Who is at the door?' }]);
  if ((m = t.match(/^(?:run|start|activate) (?:the |my )?(.{2,30}?) (?:scene|mode|routine)$/i))) return plan('', [{ type: 'scene', name: m[1] }]);
  // Home: "turn on the living room lights", "switch off the fan", "lights off".
  if ((m = t.match(/^(?:please )?(?:turn|switch|put)\s+(on|off)\s+(?:the\s+)?(.+)$/i)) || (m = t.match(/^(?:please )?(?:turn|switch|put)\s+(?:the\s+)?(.+?)\s+(on|off)$/i)) || (m = t.match(/^(?:the\s+)?(.+?\b(?:lights?|lamps?|fan|tv|ac|plug|heater|geyser))\s+(on|off)$/i))) {
    const [state, target] = /^(on|off)$/i.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    if (/\b(computer|pc|laptop|wifi|wi-fi|bluetooth|volume|mic|microphone|camera)\b/i.test(target)) return null;
    return plan(`Turning ${state.toLowerCase()} the ${target}.`, [{ type: 'home', target, state: state.toLowerCase() }]);
  }
  // Cyber guard (#19): "run a security check", "is my pc secure", "check my domains", "have my passwords leaked".
  if (/^(?:please )?(?:run |do )?(?:a |my )?security (?:check|scan)(?: now)?$|^(?:check|scan) my (?:security|pc|computer|laptop)(?: for (?:viruses|security))?$|^is my (?:pc|computer|laptop|system) (?:safe|secure)$/i.test(t)) return plan('Checking.', [{ type: 'guard_check', what: /pc|computer|laptop|system/i.test(t) ? 'pc' : 'all' }]);
  if (/^(?:check|are) my (?:domains|websites?|servers?)(?: (?:safe|secure|ok))?$/i.test(t)) return plan('Checking.', [{ type: 'guard_check', what: /server/i.test(t) ? 'servers' : 'domains' }]);
  if (/(?:have|has|did) my (?:passwords?|emails?|accounts?) (?:been )?(?:leaked|hacked|pwned)/i.test(t)) return plan('Checking.', [{ type: 'guard_check', what: 'leaks' }]);
  // Website security check (#18): "check the security of acme.in", "audit acme.in", "is acme.in secure".
  if (!/^(?:please )?(?:send|email|mail|forward|reply|share|whatsapp)\b/i.test(t) && ((m = t.match(/\b(?:security|secure|audit|ssl|vulnerab\w*)\b.*?\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)/i)) || (m = t.match(/^(?:audit|check)\s+((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,})(?:'s)?(?: (?:security|website|site))?$/i)) || (m = t.match(/\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,})\b.*\b(?:security|secure|audit)\b/i)))) {
    if (!new RegExp('@' + m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t)) return plan(`Checking ${m[1].replace(/^https?:\/\//, '')} the way any visitor sees it.`, [{ type: 'site_audit', url: m[1] }]);
  }
  // File clerk (#16): "sort my downloads", "tidy up the desktop by month", "what did I download today".
  if ((m = t.match(/^(?:please )?(?:sort|tidy|tidy up|clean up|organi[sz]e)(?: up)? (?:my |the )?(downloads?|desktop|documents)(?: folder)?(?: (?:by|into) (type|month|date)s?)?$/i))) {
    return plan('', [{ type: 'file_sort', folder: m[1].toLowerCase().replace(/^download$/, 'downloads'), by: /month|date/i.test(m[2] || '') ? 'month' : 'type' }]);
  }
  if ((m = t.match(/^(?:what'?s|what is|which is|tell me|say|show me)(?: me)? (?:the )?(?:full )?(?:name of )?(?:the )?(?:newest|latest|last|most recent) file(?: (?:in|on) (?:my |the )?(downloads?|desktop|documents)(?: folder)?)?$/i))) return plan('', [{ type: 'file_recent', folder: (m[1] || 'downloads').toLowerCase().replace(/^download$/, 'downloads'), count: 1 }]);
  if (/^what (?:did i|have i) download(?:ed)?(?: today)?$|^(?:any|show(?: me)?|what are(?: my)?) (?:new |recent |latest )?downloads(?: today)?$/i.test(t)) return plan('', [{ type: 'file_recent', folder: 'downloads', days: 1 }]);
  // Lead finder (#26): "find 10 leads for dentists in Hyderabad", "import the leads I downloaded", "how are my leads".
  if ((m = t.match(/^(?:please )?(?:find|get|search|pull)(?: me)?(?: (\d{1,2}))?(?: new| more| fresh)? (?:sales )?leads? (?:for|in|of|from) (.{3,80})$/i))) return plan('Asking Astra Intelligence.', [{ type: 'lead_find', query: m[2].replace(/^astra intelligence\s*(for|about)?\s*/i, ''), count: Number(m[1]) || 10 }]);
  if (/^(?:please )?(?:import|load|read|add) (?:the |my )?leads?(?: file)?(?: (?:i|that i) (?:just )?(?:downloaded|exported))?(?: from (?:downloads|astra intelligence))?$/i.test(t)) return plan('', [{ type: 'lead_import' }]);
  if (/^(?:how are|how're|what about|check|show|any news on|status of) (?:my |the )?(?:sales )?leads(?: doing| going)?$|^(?:did )?any (?:of my )?leads? repl(?:y|ied)$/i.test(t)) return plan('', [{ type: 'lead_list' }]);
  // Accountant's helper (#25): "put this month's invoices in the sheet", "how much GST did I pay last month", "open the GST sheet".
  {
    const mon = (t.match(/\b(last|this|previous) month\b|\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i) || []);
    const month = mon[2] ? mon[2].toLowerCase() : /last|previous/i.test(mon[1] || '') ? 'last' : 'this';
    if (/^(?:please )?(?:open|show)(?: me)? (?:my |the )?(?:gst|invoices?|bills?|accounts?)(?: sheet| excel)(?: for .+)?$/i.test(t)) return plan('', [{ type: 'invoice_open', month }]);
    if (/^(?:please )?(?:put|add|collect|gather|update|refresh|fill|do)\b.{0,40}\b(?:invoices?|bills?|gst|receipts?)\b.{0,30}\b(?:sheet|excel|ledger|spreadsheet)\b/i.test(t) || /^(?:please )?(?:update|refresh|make|prepare) (?:my |the )?(?:gst|invoices?|bills?) (?:sheet|ledger|register)(?: for .+)?$/i.test(t)) return plan('Reading your bills. It takes a minute.', [{ type: 'invoice_collect', month }]);
    if (/^how much (?:gst|tax|did i spend on bills)\b/i.test(t) && !/\b(sales|charge|add)\b/i.test(t)) return plan('', [{ type: 'invoice_summary', month }]);
  }
  // Follow-ups (#15): "send the follow-ups", "who do I need to follow up with", "follow up with Ravi on Friday about the quote".
  if (/^(?:please )?send (?:all |out )?(?:the |my |today'?s )?follow[ -]?ups?(?: now| for today)?$/i.test(t)) return plan('', [{ type: 'followup_send', ref: 'due' }]);
  // Only an explicit ask lists them; "follow-up" inside an ordinary sentence ("he took my follow-up…") is talk.
  if (askFollowups(t)) return plan('', [{ type: 'followup_list' }]);
  if (/^who (?:do|should) i (?:need to )?follow[ -]?up with( today)?$/i.test(t)) return plan('', [{ type: 'followup_list' }]);
  {
    const DAY = '(today|tomorrow|(?:on |next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in \\d+ days?|in a week|next week)';
    const NAME = "([\\p{L}]+(?: (?!(?:today|tomorrow|on|in|next|this|about|regarding|by|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b)[\\p{L}]+)?)";
    const re = new RegExp(`^(?:please |remind me to |i need to |add a )?follow[ -]?up with ${NAME}(?: (?:by |on )?${DAY})?(?: (?:about|regarding|on|for) (.+?))?(?: (?:by |on )?${DAY})?$`, 'iu');
    if ((m = t.match(re)) && !/^(him|her|them|everyone|all)$/i.test(m[1])) {
      return plan('', [{ type: 'followup_add', name: m[1].replace(/\b\p{L}/gu, c => c.toUpperCase()), when: (m[2] || m[4] || 'tomorrow').toLowerCase(), about: m[3] || '' }]);
    }
  }
  // Social (#14): "how is my YouTube doing", "Facebook page stats", "any comments to answer", "what's on my content calendar".
  if (/\bcontent (calendar|plan)\b/i.test(t) && /\b(what|what's|whats|show|read|check|any|how)\b/i.test(t)) {
    const range = (t.match(/\b(today|tomorrow|this month|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i) || ['week'])[0].toLowerCase();
    return plan('', [{ type: 'content_calendar', range: range.replace('this ', '') }]);
  }
  if (/\bcomments?\b/i.test(t) && /\b(any|new|check|read|show|what|answer|reply to|waiting|pending)\b/i.test(t) && !/\b(saying|say|write|post)\b/i.test(t) && t.split(/\s+/).length <= 10) {
    const p = /you ?tube/i.test(t) && !/face ?book/i.test(t) ? 'youtube' : /face ?book/i.test(t) && !/you ?tube/i.test(t) ? 'facebook' : 'all';
    return plan('', [{ type: 'social_comments', platform: p }]);
  }
  if (/\b(you ?tube( channel)?|my channel|face ?book( page)?|my page|socials?|social media)\b/i.test(t) && /\b(how|stats?|statistics|numbers|doing|subscribers?|followers?|views|check|performance|growth)\b/i.test(t) && !/\b(post|upload|search|play|open|watch|video about|reply)\b/i.test(t)) {
    const p = /you ?tube|my channel/i.test(t) && !/face ?book/i.test(t) ? 'youtube' : /face ?book|my page/i.test(t) && !/you ?tube/i.test(t) ? 'facebook' : 'all';
    return plan('', [{ type: 'social_check', platform: p }]);
  }
  // Booking: "book a call with Ravi tomorrow at 3 pm" -> a filled-in event he saves himself.
  if ((m = t.match(/^(?:please )?(?:book|schedule|set up|add|create|put)\s+(?:a |an |my )?(call|meeting|appointment|catch-?up|demo|review|lunch|event)\b(?:\s+with\s+(.+?))?\s+(?:for |on )?(?:(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+)?at\s+(.+)$/i))) {
    const when = require('./calendar').spokenWhen(`${m[3] || ''} at ${m[4]}`);
    if (when) {
      const title = `${m[1].charAt(0).toUpperCase() + m[1].slice(1)}${m[2] ? ' with ' + m[2].replace(/\s+(?:in|on) (?:my |the )?calendar$/i, '').replace(/\b\w/g, c => c.toUpperCase()) : ''}`;
      return plan('', [{ type: 'calendar_book', title, when, minutes: /lunch/i.test(m[1]) ? 60 : 30 }]);
    }
  }
  // Calendar: "what's on my calendar today", "any meetings tomorrow", "brief me".
  if (/^(brief me|(give me )?(my |the )?(morning )?briefing|how does my day look( like)?|what does my day look like|what'?s my day like)$/i.test(t)) return plan('', [{ type: 'briefing' }]);
  // The tasks a meeting gave Jarvis: "check the meeting tasks I assigned you", "do the tasks from the meeting".
  if (/\b(meeting|notes)\b/i.test(t) && /\b(tasks?|assigned|action items?|to-?dos?)\b/i.test(t)) return plan('', [{ type: 'meeting_tasks', start: /^(?:please |now |ok(?:ay)? )?(?:do|start|finish|complete|work on)\b/i.test(t) }]);
  if (/\b(calendar|schedule|agenda|meetings?)\b/i.test(t) && /\b(what|what's|whats|any|do i have|show|read|check|how)\b/i.test(t) && !/\b(book|add|create|set ?up|schedule (a|an|my)|move|cancel|notes|tasks?|assigned)\b/i.test(t)) {
    const day = (t.match(/\b(today|tomorrow|this week|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i) || ['today'])[0].toLowerCase();
    return plan('', [{ type: 'calendar_check', day: day === 'this week' ? 'week' : day }]);
  }
  // Videos: "watch this video and tell me what it's about", "what is that video about", or a pasted link with "watch".
  if ((m = t.match(/(https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S+)/i)) && /\b(watch|summar|learn|about|explain|tell me)\b/i.test(t)) return plan('Watching it.', [{ type: 'watch_video', url: m[1], question: t.replace(m[1], '').trim() }]);
  if (/\b(watch|summari[sz]e|explain)\b.*\b(video|youtube)\b|\bwhat (is|was) (that|this|the) video about\b|\bwhat did you learn\b/i.test(t)) return plan('Watching it.', [{ type: 'watch_video', url: 'last', question: t }]);
  // Big jobs, the way he'd ask Claude: "build me a landing page for …", "research the best CRM and write a report".
  if (/^(please )?(build|make|create|design|develop|code|write|research|prepare|draft)\b/i.test(t) && /\b(website|web ?site|landing page|page|app|application|script|tool|program|code|report|document|doc|proposal|presentation|deck|plan|research|comparison|brochure|blog|article|resume|spreadsheet|dashboard)\b/i.test(t) && t.split(/\s+/).length >= 4) return plan('On it. I\'ll tell you when it\'s ready.', [{ type: 'deep_task', task: t }]);
  if (/^(please )?(update yourself|check for updates?|upgrade yourself|install (the )?updates?)$/i.test(t)) return plan('Checking for updates.', [{ type: 'update_self' }]);
  // New skills: "learn how to …", "go to GitHub and find a skill for …", "update yourself with …", "add a skill to …".
  if ((m = t.match(/^(?:please )?(?:learn(?: how)? to|learn|teach yourself(?: to| how to)?|add (?:a |the )?skill (?:to|for)|update yourself (?:with|to|so you can)|go to github and (?:search|find|look) (?:for )?(?:a |the )?skill (?:to|for)?)\s+(.{4,})$/i))) return plan('Adding that to my build list.', [{ type: 'learn_skill', skill: m[1] }]);
  // Calls: "join my meeting", "join the Google Meet", "let's have a virtual meeting".
  if (/\b(virtual meeting|video call|start a (meet|meeting|call)|new meeting)\b/i.test(t) && !/\bjoin\b/i.test(t)) return plan('Starting a meeting with your camera on.', [{ type: 'join_call', link: 'new' }]);
  if ((m = t.match(/\bjoin\b.*?(https?:\/\/\S+)/i))) return plan('Joining.', [{ type: 'join_call', link: m[1] }]);
  if (/\bjoin\b.*\b(meet|meeting|call|zoom|teams)\b/i.test(t)) return plan('Joining your meeting.', [{ type: 'join_call', link: 'next' }]);
  return null;
}

module.exports = { askFollowups, match };
