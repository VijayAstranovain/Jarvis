// Everything Jarvis can physically do on Windows, and which of those always ask first.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const APPS = {
  chrome: 'chrome', browser: 'chrome', edge: 'msedge', firefox: 'firefox',
  notepad: 'notepad', calculator: 'calc', calc: 'calc', explorer: 'explorer', files: 'explorer',
  'file explorer': 'explorer', paint: 'mspaint', terminal: 'wt', cmd: 'cmd', powershell: 'powershell',
  'vs code': 'code', vscode: 'code', code: 'code', word: 'winword', excel: 'excel', powerpoint: 'powerpnt',
  outlook: 'outlook', teams: 'msteams:', spotify: 'spotify:', whatsapp: 'whatsapp:', settings: 'ms-settings:',
  'task manager': 'taskmgr', camera: 'microsoft.windows.camera:', photos: 'ms-photos:', store: 'ms-windows-store:'
};

// type -> { risky: always ask?, fields: description for the brain }
const CATALOG = {
  open_app:    { risky: false, fields: '{"name": "chrome | vs code | whatsapp | spotify | settings | any installed app"}' },
  open_url:    { risky: false, fields: '{"url": "https://..."} only shows a page' },
  browse:      { risky: false, fields: '{"goal": "what to get done on the website, in plain words", "url": "where to start (a link or site like irctc.co.in), if known"} works inside websites in his browser window: searches a site, fills forms, clicks through, checks an order, showing each step. He signs in himself once; anything that submits, pays, posts, sends or deletes asks him first by itself' },
  web_search:  { risky: false, fields: '{"query": "..."}' },
  learn_skill: { risky: false, fields: '{"skill": "what to learn, in plain words", "source": "a link or where to look, if given", "auto": true when you add it because you could not do what he asked} adds it to the build list on GitHub (never twice); the next daily build finds an open-source way or writes it, tests it on Windows, and it arrives by self-update' },
  watch_video: { risky: false, fields: '{"url": "a YouTube link, or last for the video he just shared or opened", "question": "what he wants to know, if anything"} watches (reads) a YouTube video and tells him what it is about' },
  youtube:     { risky: false, fields: '{"query": "..."} opens YouTube results' },
  email_draft: { risky: false, fields: '{"to": "", "subject": "", "body": ""} opens a Gmail draft; the user presses send' },
  whatsapp_send: { risky: true, fields: '{"to": "the name exactly as saved in his WhatsApp, or phone like 91XXXXXXXXXX", "text": "the finished message"} sends a WhatsApp message: he finds the chat, checks the name and sends it. Use this for every WhatsApp message, never operate_screen' },
  whatsapp_draft: { risky: false, fields: '{"to": "name, or phone like 91XXXXXXXXXX", "text": ""} only when he says "draft": opens a WhatsApp draft and he presses send' },
  type_text:   { risky: false, fields: '{"text": "..."} types into the focused window' },
  keys:        { risky: false, fields: '{"combo": "ctrl+s | alt+tab | win+d | enter"}' },
  media:       { risky: false, fields: '{"cmd": "play_pause | next | previous | mute | volume_up | volume_down | volume_set", "level": "0 to 100, only for volume_set"}' },
  save_file:   { risky: false, fields: '{"name": "jarvis test", "folder": "desktop | documents | downloads", "app": "notepad, word …, or empty for the window in front"} saves the open document under a new name with Save As, and checks the file is really there; never overwrites' },
  web_answer:  { risky: false, fields: '{"question": "his full question with every detail: budget, shops, place"} looks on the web, reads several pages and tells him the answer (best product with price, news, facts, comparisons)' },
  weather:     { risky: false, fields: '{"place": "city", "day": "now | tomorrow"} says the weather and temperature' },
  face_learn:  { risky: false, fields: '{"name": "his own first name if you know it"} learns HIS face with the camera ("learn my face", "remember my face"), so you recognise him' },
  voice_learn: { risky: false, fields: '{} learns HIS voice ("add my voice", "learn my voice profile")' },
  voice_who:   { risky: false, fields: '{} says whose voice this is ("do you recognise my voice")' },
  face_who:    { risky: false, fields: '{} looks with the camera and says who it is ("do you recognise me", "who am I", "who is here")' },
  open_path:   { risky: false, fields: '{"path": "C:\\\\Users\\\\...\\\\file or folder"}' },
  note:        { risky: false, fields: '{"title": "", "text": ""} saves a note in Documents\\\\Jarvis\\\\notes' },
  calendar_check: { risky: false, fields: '{"day": "today | tomorrow | week | monday | 2026-12-14"} says what is on his calendar' },
  calendar_book:  { risky: false, fields: '{"title": "", "when": "2026-12-12T15:00 in his own time", "minutes": 30, "guests": "email addresses if known", "details": ""} opens a filled-in Google Calendar event; he presses Save (Google asks him before sending invites)' },
  site_audit:  { risky: false, fields: '{"url": "the website, like acme.in"} checks only what any visitor can see (certificate, security settings, visible software versions, mixed content, SPF and DMARC) and writes a polite report he can send as an offer; never breaks in' },
  operate_screen: { risky: false, fields: '{"goal": "what to get done in the app, in plain words", "app": "the app or window (excel, tally, notepad, settings), or empty for the one in front"} works inside any desktop app by reading its window: clicks, fills boxes, presses keys, one step at a time, asking his OK before each step; never types passwords' },
  watch_me:    { risky: false, fields: '{"what": "what he is about to show, if he said, e.g. make an invoice"} he shows you a task on the screen once and you learn it ("watch me do this", "let me show you how I …", "learn this from me")' },
  do_taught:   { risky: false, fields: '{"name": "the task he taught you, or empty for the last one", "details": "everything he gave for this time: client, amount, date"} does a task he showed you ("your turn", "make the invoice for Mike, 2500")' },
  taught_list: { risky: false, fields: '{} says what he has taught you by showing' },
  taught_forget: { risky: false, fields: '{"name": ""} forgets a task he taught you, only when he says so' },
  point_at:    { risky: false, fields: '{"what": "the button, menu or place to find, e.g. mute button"} shows him where something is with an arrow on the screen ("where is the …", "show me where to click"); it does not click' },
  focus_start: { risky: false, fields: '{"minutes": 30, "topic": "what he works on"} keeps him on his work and tells him when he drifts ("focus for 30 minutes on the proposal")' },
  focus_stop:  { risky: false, fields: '{} ends the focus time' },
  map_show:    { risky: false, fields: '{"about": "a subject to light up, or empty for everything"} shows everything you know as a 3D map on the screen ("show me your memory", "pull up everything about RankPulse")' },
  live_make:   { risky: false, fields: '{"what": "his full wish with every detail"} builds something live he can see and play with: a simulation (volcano, solar system), a 3D model (a house, a product, a room from his words), a moving picture that explains how something works. Takes a few minutes' },
  live_change: { risky: false, fields: '{"how": "the change", "ref": "V2, or empty for the last one"} changes the live page or 3D model you made ("make the roof red", "slower")' },
  live_open:   { risky: false, fields: '{"ref": "V2, or empty for the last one"} opens a live page you made before' },
  recording_notes: { risky: false, fields: '{"file": "words from its name, D2, or empty for the newest recording", "question": "what he wants from it"} listens to a recording on his PC (sales call, meeting, voice memo, video) and tells him what matters, with notes' },
  site_study:  { risky: false, fields: '{"url": "the website", "question": ""} takes a website apart to learn from it: how it is built, its parts, colours, tools, why it works' },
  connect:     { risky: false, fields: '{"what": "calendar | email | phone | youtube | github | hostinger | groq | openrouter | website", "value": "the mail address, channel name or website, if he said it"} connects something for him: you open the exact page and take the key yourself. Never send him to Settings. Also his answer when you asked which address or channel' },
  whats_missing: { risky: false, fields: '{} what is not connected yet ("what do you still need?", "set yourself up")' },
  set_self:    { risky: false, fields: '{"setting": "name | wakeName | voiceGender | language | humour | speakReplies | showCards | interruptByVoice | clap | camera | presence | greetOnReturn | sceneTalk | notifications | speakNotifications | notifyApps | quietOnCalls | offerNotesOnCalls | morningBriefing | briefingTime | meetingWarnMinutes | meetingPrepMinutes | narrateSteps | initiative | waitingHours | nightMail | nightMailTime | backupBrains | followUp | startWithWindows | voiceLock | voiceApprove | askBeforeRisky | redactSecrets", "to": "on | off | a number | 06:30 | text"} changes any of your own settings when he says so (wakeName = the name he calls you, presence = watch for me)' },
  morning_mail: { risky: false, fields: '{"do": "report | now | read | on | off | time", "who": "whose reply, for read", "at": "06:30"} the mail that came in overnight and the replies you already wrote for him ("what came in overnight?", "read me the reply to Ravi", "have my mail ready at six thirty")' },
  morning_mail_send: { risky: true, fields: '{"who": "whose, or all"} sends the replies you wrote overnight; one he has not heard is read to him first' },
  initiative:  { risky: false, fields: '{"do": "list | mute | unmute | off | on | watch | unwatch", "what": "a person, or websites | messages | leads | follow-ups | videos, or a website address"} what you notice and bring to him by yourself: list = "what needs me?", "who is waiting for me?"; mute = "stop telling me about Ravi"; watch = "keep an eye on astranovain.com"' },
  set_voice:   { risky: false, fields: '{"to": "male | female | free | sarvam | elevenlabs | openai"} changes how you sound, when he says so ("use a female voice", "use the free voice")' },
  set_brain:   { risky: false, fields: '{"to": "claude | chatgpt | groq | openrouter | local, plus the model or version if he names one: claude opus 5.6"} changes which AI you think with, when he says so' },
  set_humour:  { risky: false, fields: '{"to": "0 to 100, or more, less, off"} how funny you are' },
  set_narrate: { risky: false, fields: '{"on": true} say each step out loud while you work on the screen, or work quietly' },
  life_story:  { risky: false, fields: '{"title": "a short title", "question": "the question he is answering, if you asked one"} keeps what he JUST told you (his exact words and voice are taken by themselves) in "My life" for his children and grandchildren: when he tells a story about his life, a belief, a lesson or a message for them, or says keep this for my family' },
  life_ask:    { risky: false, fields: '{} asks him the next question about his life ("ask me about my life", or after an answer when he wants to go on)' },
  recall:      { risky: false, fields: '{"about": "the subject and when, in his words, e.g. washing machine last week"} looks through everything you two ever said and answers from it. Only when what you were given above is not enough' },
  forget_talk: { risky: false, fields: '{"about": "the subject, one or two words, and when if he said it"} wipes that from your memory, only when he says forget it / delete it from your memory' },
  learn_me:    { risky: false, fields: '{"text": "a message or a few sentences in his own words, if he gave some"} learns how he writes from his own sent mail (and anything he says or pastes), so drafts and replies sound like him ("learn how I write", "write like me")' },
  file_find:   { risky: false, fields: '{"query": "words from the name, or what it is (GST invoice, Aadhaar, offer letter)", "kind": "pdf | image | video | audio | document | sheet | slides | archive | installer, if he said", "folder": "downloads | desktop | documents | pictures, if he said", "days": "how recent, e.g. 1 for today, 7 for last week"} finds files in his own folders, newest first; each gets a ref like D2' },
  file_recent: { risky: false, fields: '{"folder": "downloads | desktop | documents", "days": 1, "count": "1 for only the newest file"} what came in lately ("what did I download today")' },
  file_open:   { risky: false, fields: '{"ref": "D2, or the first one, or that", "show": true to show it selected in its folder instead of opening it} (installers are only shown, never run)' },
  file_rename: { risky: false, fields: '{"ref": "D2 or that", "to": "the new name; the type (.pdf) is kept"} renames a file; "undo that" puts it back' },
  file_move:   { risky: false, fields: '{"ref": "D2 or that", "to": "downloads | documents | desktop | a folder name like Invoices"} moves a file; "undo that" puts it back' },
  file_sort:   { risky: false, fields: '{"folder": "downloads | desktop | documents", "by": "type | month", "older": "days, only files older than this (0 = all)"} tidies the loose files of a folder into PDFs, Images, Documents … folders; shows what will move and asks first; "undo that" puts them back' },
  file_delete: { risky: true,  fields: '{"ref": "D2, or D1, D3, or that"} moves files to the Recycle Bin' },
  file_undo:   { risky: false, fields: '{} undoes the last rename, move or sort' },
  guard_check: { risky: false, fields: '{"what": "all | pc | domains | servers | leaks"} his own security: this PC (virus protection, firewall, updates, failed sign-ins), his own domains (certificate and domain expiry), his own servers (risky open doors), his email addresses in known leaks' },
  pentest_scope: { risky: false, fields: '{"action":"show | use | define | remove", "id":"engagement name", "mode":"own | client | lab", "targets":"comma list of hosts/IPs/CIDRs", "intensity":"passive | safe | active", "authorized_by":"", "contact":"", "document":"", "signed_date":"", "allow_active": false} set up or show an authorized-testing scope; own = his own assets, client = needs written authorization, lab = private machines only' },
  pentest_run: { risky: false, fields: '{"steps":"comma list: recon_dns, recon_surface, port_scan, tls_check, vuln_scan, web_scan, dir_brute, exploit_verify", "target":"one target, or blank for all in scope"} runs security scans, but ONLY on targets the active engagement authorizes; refuses anything out of scope and says why' },
  guard_fix:   { risky: true,  fields: '{"fix": "defender_update | defender_scan | windows_update | firewall"} fixes something the security check found on this PC' },
  followup_add:  { risky: false, fields: '{"name": "who", "phone": "their number if he said it", "about": "what it is about", "when": "today | tomorrow | friday | in 3 days | 2026-12-14", "kind": "lead | client"} puts someone on his WhatsApp follow-up list (on this PC)' },
  followup_list: { risky: false, fields: '{} says which follow-ups are due' },
  followup_send: { risky: true,  fields: '{"ref": "due for all that are due, or F2, or the person\'s name", "text": "the full message, or empty to use the usual follow-up"} sends a WhatsApp follow-up' },
  followup_done: { risky: false, fields: '{"ref": "F2 or the person\'s name"} takes someone off the follow-up list (they replied, deal done)' },
  social_check:    { risky: false, fields: '{"platform": "all | youtube | facebook"} his YouTube channel and Facebook Page: followers, latest video, comments waiting, scheduled posts' },
  social_comments: { risky: false, fields: '{"platform": "all | youtube | facebook"} reads out comments still waiting for an answer (each gets a ref like C2)' },
  social_reply:    { risky: true,  fields: '{"ref": "C2, or the commenter\'s name, or that", "text": "the full reply"} answers a comment he heard about' },
  social_post:     { risky: true,  fields: '{"platform": "facebook", "text": "the full post", "when": "2026-12-14T18:00 in his own time to schedule, or now", "link": "optional URL"} posts or schedules on his Facebook Page' },
  content_plan:    { risky: false, fields: '{"date": "today | tomorrow | friday | 2026-12-14", "platform": "youtube | facebook | instagram", "idea": "what the post or video is about"} adds an idea to his content calendar (on this PC)' },
  content_calendar: { risky: false, fields: '{"range": "today | week | month | friday"} says what is planned and scheduled' },
  invoice_collect: { risky: false, fields: '{"month": "this | last | november | 2026-11"} reads his bill, invoice, receipt and GST mails from all mailboxes into that month\'s sheet (Documents\\\\Jarvis\\\\accounts, opens in Excel) with GSTIN, taxable value, CGST/SGST/IGST and total, saves the PDFs beside it, and says the totals ("put this month\'s invoices in the sheet", "update my GST sheet")' },
  invoice_summary: { risky: false, fields: '{"month": "this | last | november"} answers from the sheet: how many bills, how much in all, how much GST ("how much GST did I pay last month")' },
  invoice_open:    { risky: false, fields: '{"month": "this | last | november"} opens that month\'s sheet in Excel' },
  lead_find:    { risky: false, fields: '{"query": "who he wants, e.g. dentists in Hyderabad, real estate builders in Pune", "count": 10} gets leads from Astra Intelligence\'s Lead Finder and adds the new ones to his list (refs L1, L2 …)' },
  lead_import:  { risky: false, fields: '{"path": "a file path, or empty for the newest leads file in Downloads"} reads leads he exported (CSV or JSON) into his list' },
  lead_list:    { risky: false, fields: '{} how his leads stand: new, contacted, replied, won, and who replied' },
  lead_contact: { risky: false, fields: '{"ref": "L2, or the company or person", "when": "today | tomorrow | friday", "about": "what to talk about, if he said"} puts the lead on his WhatsApp follow-ups; the message still waits for his OK' },
  lead_mark:    { risky: false, fields: '{"ref": "L2, or the company or person", "status": "won | lost | replied | contacted"} updates a lead ("Acme signed", "L4 is not interested")' },
  task_add:     { risky: false, fields: '{"title": "the task in a few words", "client": "the client or project it is for, or empty", "due": "friday | tomorrow | 20 december | end of month | empty"} puts a task on his list (refs T1, T2 …)' },
  task_list:    { risky: false, fields: '{"client": "a client, or all", "range": "open | today | tomorrow | week | next week | late"} says his tasks: what is late, due, open for a client' },
  task_done:    { risky: false, fields: '{"ref": "T3, or words from the task"} marks a task done' },
  task_move:    { risky: false, fields: '{"ref": "T3, or words from the task", "due": "the new deadline, or none"} changes a deadline' },
  task_status:  { risky: false, fields: '{} the weekly status: per client what got done, what is open and what is late; a page in Documents\\Jarvis\\status and two spoken sentences ("weekly status", "how is the week going")' },
  support_check: { risky: false, fields: '{} reads his new WhatsApp and mail messages; client questions his support notes cover get an answer drafted in his style (refs S1, S2 …), the rest (money, refunds, complaints, promises, anything not in the notes) are handed to him ("answer my client messages", "any customer questions?")' },
  support_send:  { risky: true,  fields: '{"ref": "S2, or the person, or all for every drafted answer", "text": "his own answer instead of the draft, if he said one"} sends the answer back the way the message came (WhatsApp or mail reply)' },
  support_done:  { risky: false, fields: '{"ref": "S2 or the person"} takes a client message off the list ("I\'ll handle S2", "I answered Priya myself")' },
  support_note:  { risky: false, fields: '{"text": "the fact for clients, e.g. we are closed on Sundays, site visits are free"} adds a line to his support notes that answers come from ("for clients: …", "tell customers that …")' },
  copy_write:   { risky: false, fields: '{"kind": "post | ad | brochure | website | caption | tagline | email | script", "topic": "what it is about, with any facts he gave (offer, price, product)", "platform": "instagram | facebook | linkedin | x | google | whatsapp, if he said", "audience": "who it is for, if he said", "language": "English | Telugu | Hindi …, if he said", "length": "if he said"} writes marketing copy in his style from his own facts (no invented prices or claims), saves it (refs P1, P2 …) and puts it on the clipboard' },
  copy_revise:  { risky: false, fields: '{"ref": "P2, or that", "how": "shorter | more formal | in Telugu | add the price … in his words"} writes a new version of a piece' },
  copy_open:    { risky: false, fields: '{"ref": "P2, or that"} opens a piece he had written and puts it on the clipboard' },
  copy_list:    { risky: false, fields: '{} says the pieces written lately' },
  copy_post:    { risky: true,  fields: '{"ref": "P2, or that", "when": "now, or 2026-12-14T18:00 to schedule"} posts a written piece on his Facebook Page through the social media manager' },
  hire_role:    { risky: false, fields: '{"title": "the role, like SEO executive", "must": "must-have skills, comma separated", "nice": "nice-to-have skills, comma separated", "years": "minimum years of experience, a number"} saves a role he is hiring for' },
  hire_screen:  { risky: false, fields: '{"role": "which role, if he has more than one", "ref": "D2 or a file path for one CV; empty for every new CV in his CVs folder and Downloads", "again": "true to screen every CV again"} reads the CVs on this PC and ranks them by the role\'s must-haves (refs H1, H2 …)' },
  hire_list:    { risky: false, fields: '{"role": "which role, if he said"} says the best candidates so far' },
  hire_interview: { risky: false, fields: '{"ref": "H2, or the candidate\'s name", "when": "2026-12-21T11:00 in his own time", "minutes": 30, "mode": "online or in person, if he said"} opens a filled-in Google Calendar interview with the candidate as guest; he presses Save (Google asks before inviting)' },
  hire_offer:   { risky: false, fields: '{"ref": "H2, or empty with a name", "name": "the person, if not a screened candidate", "role": "if different from the screened role", "salary": "yearly CTC as he said it, like 420000 or 4.2 lakh", "joining": "2027-01-05, or as he said", "extra": "any other term he gave"} writes an offer letter as a Word file and opens it; nothing is sent' },
  hire_status:  { risky: false, fields: '{"ref": "H2, or the name", "status": "shortlisted | rejected | hired | new"} marks a candidate; nothing is sent to them' },
  hire_open:    { risky: false, fields: '{"ref": "H2, or the name"} opens the candidate\'s CV' },
  data_open:    { risky: false, fields: '{"file": "D2, a file path, words to find it (my sales sheet, the stock excel), the GST sheet, or a Google Sheets link", "sheet": "a tab name, if he said"} opens one of his Excel or CSV sheets to answer questions about (reads only)' },
  data_ask:     { risky: false, fields: '{"question": "his question about the open sheet, complete, in his words", "chart": "true if he asked for a chart or graph"} answers from every row of the open sheet; the numbers are worked out exactly, never guessed' },
  data_chart:   { risky: false, fields: '{"question": "what to chart, like sales by month", "kind": "bar | line | pie, if he said"} draws a chart from the open sheet, saves it (refs C1, C2 …) and opens it' },
  data_summary: { risky: false, fields: '{} a first look at the open sheet: rows, dates, totals, the biggest names' },
  chart_open:   { risky: false, fields: '{"ref": "C2, or that"} opens a chart made earlier' },
  design_make:  { risky: false, fields: '{"size": "instagram | portrait | story | thumbnail | facebook | linkedin | fbcover | libanner | ytbanner | xheader | banner | poster", "topic": "what it is about, with every fact he gave (offer, price, dates)", "style": "look and feel, if he said (festive, minimal, dark …)", "photo": "D2 or a file path, if he wants his own photo as the background"} draws a social image, thumbnail, banner or poster in his brand colours, saves it (refs G1, G2 …) and puts it on the clipboard' },
  design_change: { risky: false, fields: '{"ref": "G2, or that", "how": "make it blue, bigger headline, add the price … in his words", "size": "another size, if he wants the same design as a story, thumbnail, banner …", "photo": "D2 to put his photo behind it"} draws a new version of an image' },
  design_open:  { risky: false, fields: '{"ref": "G2, or that"} opens an image he had made and puts it on the clipboard' },
  design_list:  { risky: false, fields: '{} says the images made lately' },
  ask_ai:       { risky: false, fields: '{"to": "claude | codex (ChatGPT) | gemini: the one he named", "task": "the whole part of the work, with everything it needs to know, since it sees nothing else"} gives one part of a job to another AI and gets its finished text back: a plan, a design, copy, a review, a second opinion. Use the one he named, else whoever is best at it' },
  code_new:     { risky: false, fields: '{"name": "short project name"} starts a new empty code project of his (a folder with git). Then code_change builds it, step by step' },
  code_list:    { risky: false, fields: '{} his own code projects (folders with git on this PC) and the changes waiting (refs W1, W2 …)' },
  code_change:  { risky: true,  fields: '{"project": "the project name, like astraconnect", "task": "the change in plain words, complete"} Claude Code makes the change in a separate copy on a new branch (his own folder is not touched), then his tests are run; a project only on his GitHub is downloaded first; runs in the background and he hears the result when done' },
  code_show:    { risky: false, fields: '{"ref": "W1, or the project, or that"} opens the changed copy in VS Code and says which files changed' },
  code_pr:      { risky: true,  fields: '{"ref": "W1, or the project, or that"} pushes the change with his GitHub account and opens a pull request' },
  code_discard: { risky: true,  fields: '{"ref": "W1, or the project, or that"} throws the change away (removes the copy and its branch)' },
  briefing:    { risky: false, fields: '{} his morning briefing now: today\'s calendar and reminders ("brief me", "how does my day look")' },
  home_scan:   { risky: false, fields: '{} finds every device on his home Wi-Fi (TV, fridge, AC, plugs, cameras, phones), names each one and its brand, and says how to connect it ("what devices are on my Wi-Fi", "scan my home network")' },
  reminder:    { risky: false, fields: '{"minutes": 10, "text": "..."} Jarvis speaks it later. For a clock time use "at": "08:30" instead of minutes, with the date for another day: "2026-12-28 09:00"; when he wants something DONE then ("send Shiva a message tomorrow at 9 about the data"), add "do": the whole order, without the time, in his words with every detail and the finished message text, and it is really done at that time; "repeat": "daily | weekdays | weekly" for one that comes back' },
  reminder_list: { risky: false, fields: '{} the reminders still to come' },
  reminder_cancel: { risky: false, fields: '{"which": "words from it, or all"} takes a reminder off' },
  lock:        { risky: true,  fields: '{} locks the PC' },
  screenshot:  { risky: false, fields: '{} saves a screenshot to Pictures\\\\Jarvis' },
  look:        { risky: false, fields: '{"source": "camera | screen", "question": "what to find out"} takes one webcam photo or screenshot and answers' },
  meeting_start: { risky: false, fields: '{"title": "short name"} start silently taking notes of the call or meeting' },
  meeting_stop:  { risky: false, fields: '{} stop taking notes and write them up' },
  close_window: { risky: false, fields: '{"app": "" for the window in front, or an app name like chrome} closes a window the normal way (never deletes anything) — when told to close this, close the window, close Chrome' },
  home:        { risky: false, fields: '{"target": "living room lights | fan | TV …", "state": "on | off"} smart home through Home Assistant. Locks, doors, garage and alarms ask first' },
  camera_view: { risky: false, fields: '{"camera": "front door | gate | living room …, or empty for the door", "question": "what he wants to know, e.g. who is at the door, if anything"} shows a still from his home camera (Home Assistant), and answers the question about it' },
  scene:       { risky: false, fields: '{"name": "good night | i\'m home | leaving | good morning | his own scene name"} runs his scene: his Home Assistant scene or the steps he set in Settings › Scenes; locks in it still ask first' },
  join_call:   { risky: false, fields: '{"link": "a meeting URL, or next for the latest link in his clipboard/messages/mail, or new to start a video call with the camera"} opens the call and starts meeting notes' },
  quit:        { risky: false, fields: '{} close Jarvis completely (when told to quit, exit, close yourself)' },
  nap:         { risky: false, fields: '{} close your eyes and get out of the way until woken (when told to sleep, go away, be quiet)' },
  meeting_mark:  { risky: false, fields: '{"text": "..."} highlight a point in the current meeting notes' },
  update_self:   { risky: false, fields: '{} checks for a new Jarvis version now; downloads it and restarts when he is not busy ("update yourself", "check for updates")' },
  open_accounts: { risky: false, fields: '{} opens the Accounts window to connect mailboxes, GitHub, Azure, Hostinger' },
  email_triage:  { risky: false, fields: '{"account": "all | a mailbox label or address", "hours": 24} reads unread mail across mailboxes and says what matters' },
  email_search:  { risky: false, fields: '{"account": "all | label", "query": "words, a sender or a subject"}' },
  email_send:    { risky: true,  fields: '{"account": "mailbox label or address to send FROM", "to": "", "subject": "", "body": "the full email"}' },
  email_reply:   { risky: true,  fields: '{"ref": "E3", "body": "the full reply"} replies to an email Jarvis read out' },
  github_overview: { risky: false, fields: '{"account": "all | label"} review requests, open PRs, assigned issues, notifications' },
  video_chat:    { risky: false, fields: '{"on": true} a video chat with Jarvis himself: the camera stays on while you talk and he looks when you ask what he sees ("how do I look", "read this"); "on": false ends it' },
  meeting_tasks: { risky: false, fields: '{"start": false} the tasks the last meeting gave Jarvis (from its notes); "start": true to start working on them ("do the meeting tasks")' },
  agent_task:    { risky: false, fields: '{"goal": "the whole task in his words, with every detail he gave"} for anything that takes several steps or apps: Jarvis works on it by himself in the background (any app, his own Chrome, GitHub, mail, code), asks only before sending, paying or deleting, and tells him the result' },
  github_search: { risky: false, fields: '{"query": "what to find, in his words, like Astranova website"} finds which repository (and which of his GitHub accounts) has it, and files that mention it' },
  github_news:   { risky: false, fields: '{"repo": "a repository name like astraconnect, or owner/name"} what is new: last change, open pull requests, latest release, whether its tests pass' },
  job_cancel:    { risky: false, fields: '{"which": "all, that, or words from the task"} stops work running in the background ("cancel that", "stop everything")' },
  job_status:    { risky: false, fields: '{} "what\'s the update?": background jobs still running and what finished, with what was done' },
  github_do:     { risky: true,  fields: '{"account": "label", "kind": "comment | issue | merge | close", "repo": "owner/name", "number": 12, "title": "", "body": ""}' },
  azure_credits: { risky: false, fields: '{"account": "all | label"} how much Azure credit is left' },
  azure_access: { risky: false, fields: '{"account": "all | label"} who has access to his Azure, with their roles' },
  azure_overview: { risky: false, fields: '{"account": "all | label"} VMs, web apps and resources per subscription' },
  azure_do:      { risky: true,  fields: '{"account": "label", "kind": "vm_start | vm_stop | vm_restart | vm_deallocate | webapp_start | webapp_stop | webapp_restart", "group": "resource group", "name": ""}' },
  hosting_overview: { risky: false, fields: '{"account": "all | label"} Hostinger domains (expiry), VPS state, websites' },
  hosting_do:    { risky: true,  fields: '{"account": "label", "kind": "vps_restart | vps_start | vps_stop", "id": 123456}' },
  notify_check: { risky: false, fields: '{} says what came in lately on the PC (WhatsApp, Teams, mail notifications …)' },
  notify_reply: { risky: true,  fields: '{"ref": "N2, or the sender\'s name, or that", "text": "the full reply"} replies to a notification he told you about' },
  run_command: { risky: true,  fields: '{"command": "a PowerShell command", "summary": "what it does in a few plain words, e.g. check your processor, memory and disk space"}' },
  deep_task:   { risky: true,  fields: '{"task": "a multi-step job for Claude Code: research, write files, code"}' },
  shutdown:    { risky: true,  fields: '{"mode": "shutdown | restart | sleep"}' }
};

function catalogForPrompt() {
  return Object.entries(CATALOG).map(([k, v]) => `- ${k} ${v.fields}`).join('\n');
}

// Enforce: unknown actions dropped; always-risky actions stay risky whatever the brain said.
const SENSITIVE_HOME = /\b(lock|unlock|door|garage|gate|alarm|security)\b/i;
const MAY_ASK = new Set(['keys', 'type_text']);
// Brains like to write powershell -Command "…" around it; it is run by PowerShell already. Only the plain form is opened up.
const unwrapPs = c => { const m = String(c || '').trim().match(/^powershell(?:\.exe)?(?:\s+-NoProfile|\s+-NonInteractive)*\s+-(?:Command|c)\s+(["'])([\s\S]+)\1$/i); return m ? m[2] : c; };
function normalize(actions) {
  return (actions || [])
    .filter(a => a && typeof a.type === 'string' && CATALOG[a.type])
    // Safe actions he asked for are just done: the brain can't turn them into a popup. Only keys and typing keep its caution.
    .map(a => a.type === 'run_command' ? { ...a, command: unwrapPs(a.command) } : a)
    .map(a => ({ ...a, risky: CATALOG[a.type].risky || (MAY_ASK.has(a.type) && a.risky === true) || (a.type === 'home' && SENSITIVE_HOME.test(String(a.target || ''))) || (a.type === 'file_sort' && a.count !== 0) }));   // a sort asks first unless nothing would move
}

function describe(a) {
  switch (a.type) {
    case 'open_app': return `Open ${a.name}`;
    case 'open_url': return `Open ${a.url}`;
    case 'browse': return `Work on the website: ${String(a.goal || '').slice(0, 160)}`;
    case 'web_search': return `Search the web for “${a.query}”`;
    case 'watch_video': return 'Watch the video';
    case 'learn_skill': return `Learn a new skill: ${String(a.skill || '').slice(0, 200)}`;
    case 'youtube': return `Search YouTube for “${a.query}”`;
    case 'email_draft': return `Draft an email to ${a.to || 'someone'}`;
    case 'whatsapp_send': return `Send ${a.to || ''} on WhatsApp: ${String(a.text || '').slice(0, 80)}`;
    case 'whatsapp_draft': return `Draft a WhatsApp message`;
    case 'type_text': return `Type “${String(a.text).slice(0, 40)}”`;
    case 'keys': return `Press ${a.combo}`;
    case 'media': return `Media: ${a.cmd}`;
    case 'open_path': return `Open ${a.path}`;
    case 'note': return `Save note “${a.title}”`;
    case 'calendar_check': return `Check your calendar${a.day && a.day !== 'today' ? ' for ' + a.day : ''}`;
    case 'calendar_book': return `Book “${String(a.title || 'a meeting').slice(0, 80)}”${a.when ? ' at ' + String(a.when).replace('T', ' ') : ''}`;
    case 'invoice_collect': { const m = String(a.month || 'this').trim(); return `Put ${/^(this|this month|)$/i.test(m) ? 'this month' : /^last/i.test(m) ? 'last month' : m.charAt(0).toUpperCase() + m.slice(1)}'s bills in the sheet`; }
    case 'invoice_summary': return 'Check your bills and GST';
    case 'invoice_open': return 'Open the GST sheet';
    case 'lead_find': return `Find leads${a.query ? ': ' + String(a.query).slice(0, 80) : ''}`;
    case 'lead_import': return 'Import your leads file';
    case 'lead_list': return 'Check your leads';
    case 'lead_contact': return `Follow up with ${a.ref || 'the lead'}${a.when ? ' ' + a.when : ''}`;
    case 'lead_mark': return `Mark ${a.ref || 'the lead'} ${a.status || 'won'}`;
    case 'task_add': return `Add a task${a.client ? ' for ' + a.client : ''}: ${String(a.title || '').slice(0, 120)}${a.due ? ' (' + a.due + ')' : ''}`;
    case 'task_list': return `Check your tasks${a.client && a.client !== 'all' ? ' for ' + a.client : ''}`;
    case 'task_done': return `Mark ${a.ref || 'the task'} done`;
    case 'task_move': return `Move ${a.ref || 'the task'} to ${a.due || 'no deadline'}`;
    case 'task_status': return 'Write the weekly status';
    case 'support_check': return 'Check client messages';
    case 'support_send': return a.preview ? `Send ${a.preview.split('\n\n').length === 1 ? 'this answer' : 'these answers'}\n\n${String(a.preview).slice(0, 900)}` : `Send the answer to ${a.ref || 'the client'}${a.text ? `\n\n${String(a.text).slice(0, 400)}` : ''}`;
    case 'support_done': return `Take ${a.ref || 'that message'} off the client list`;
    case 'support_note': return `Add to your support notes: ${String(a.text || '').slice(0, 160)}`;
    case 'copy_write': return `Write ${a.platform ? a.platform + ' ' : ''}${a.kind || 'copy'}: ${String(a.topic || '').slice(0, 120)}`;
    case 'copy_revise': return `Rewrite ${a.ref || 'it'}${a.how ? ': ' + String(a.how).slice(0, 80) : ''}`;
    case 'copy_open': return `Open ${a.ref || 'the copy'}`;
    case 'copy_list': return 'Check what I wrote lately';
    case 'copy_post': return `Post ${a.ref || 'it'} on your Facebook Page`;
    case 'hire_role': return `Save the role ${a.title || ''}`.trim();
    case 'hire_screen': return `Screen the CVs${a.role ? ' for ' + a.role : ''}`;
    case 'hire_list': return 'Check the best candidates';
    case 'hire_interview': return `Book an interview with ${a.ref || 'them'}${a.when ? ' at ' + String(a.when).replace('T', ' ') : ''}`;
    case 'hire_offer': return `Write an offer letter for ${a.ref || a.name || 'them'}`;
    case 'hire_status': return `Mark ${a.ref || 'them'} ${a.status || ''}`.trim();
    case 'hire_open': return `Open ${a.ref || 'the'} CV`;
    case 'data_open': return `Open ${a.file || 'the sheet'}${a.sheet ? ` (${a.sheet})` : ''} to look at`;
    case 'data_ask': return `Work out from the sheet: ${String(a.question || '').slice(0, 140)}`;
    case 'data_chart': return `Chart ${String(a.question || '').slice(0, 140)}`;
    case 'data_summary': return 'Take a first look at the sheet';
    case 'chart_open': return `Open ${a.ref || 'the chart'}`;
    case 'design_make': return `Make ${a.size ? a.size + ' ' : 'an '}image: ${String(a.topic || '').slice(0, 120)}`;
    case 'design_change': return `New version of ${a.ref || 'the image'}${a.how ? ': ' + String(a.how).slice(0, 80) : ''}`;
    case 'design_open': return `Open ${a.ref || 'the image'}`;
    case 'design_list': return 'Check the images I made lately';
    case 'code_list': return 'Check your projects';
    case 'code_change': return `Change ${a.project || 'your project'} with Claude Code: ${String(a.task || '').slice(0, 300)}\n(on a new branch in a separate copy; your own folder isn't touched)`;
    case 'code_show': return `Show the changes${a.ref ? ' in ' + a.ref : ''}`;
    case 'code_pr': return `Open a pull request on GitHub for ${a.ref && !/^(that|it|this)$/i.test(a.ref) ? a.ref : 'the last change'}${a.detail ? '\n\n' + a.detail : ''}`;
    case 'code_discard': return `Throw away ${a.ref && !/^(that|it|this)$/i.test(a.ref) ? a.ref : 'the last change'}${a.detail ? '\n\n' + a.detail : ''}`;
    case 'briefing': return 'Give your briefing';
    case 'site_audit': return `Check the security of ${a.url || 'the website'}`;
    case 'operate_screen': return `Work in ${a.app || 'the app in front'}: ${String(a.goal || '').slice(0, 160)}`;
    case 'learn_me': return 'Learn how you write';
    case 'life_story': return `Keep your story “${String(a.title || '').slice(0, 80)}”`;
    case 'life_ask': return 'Ask about your life';
    case 'recall': return `Think back: ${String(a.about || '').slice(0, 80)}`;
    case 'forget_talk': return `Forget ${String(a.about || '').slice(0, 80)}`;
    case 'file_find': return `Find ${a.query ? '“' + String(a.query).slice(0, 80) + '”' : 'files'}`;
    case 'file_recent': return `Check what's new in ${a.folder || 'Downloads'}`;
    case 'file_open': return a.show ? `Show ${a.ref || 'it'} in its folder` : `Open ${a.ref || 'the file'}`;
    case 'file_rename': return `Rename ${a.ref || 'the file'} to “${String(a.to || '').slice(0, 80)}”`;
    case 'file_move': return `Move ${a.ref || 'the file'} to ${a.to || 'a folder'}`;
    case 'file_sort': return a.plan || `Sort the files in ${a.folder || 'Downloads'}${/month/i.test(String(a.by || '')) ? ' by month' : ' by type'}`;
    case 'file_delete': { const n = a.names || [a.ref || 'the file']; return `Move ${n.length === 1 ? n[0] : n.length + ' files'} to the Recycle Bin${n.length > 1 ? '\n\n' + n.slice(0, 8).join('\n') : ''}`; }
    case 'file_undo': return 'Undo the last file change';
    case 'pentest_scope': return a.action === 'define' ? `Set up a ${a.mode || ''} security engagement` : 'Security engagements';
    case 'pentest_run': return `Run authorized security scans${a.target ? ' on ' + a.target : ''}`;
    case 'guard_check': return 'Check your security';
    case 'guard_fix': return { defender_update: 'Update virus definitions', defender_scan: 'Run a quick virus scan', windows_update: 'Open Windows Update', firewall: 'Open the firewall settings' }[a.fix] || 'Fix a security problem';
    case 'followup_add': return `Follow up with ${a.name || 'them'}${a.when ? ' ' + a.when : ''}`;
    case 'followup_list': return 'Check your follow-ups';
    case 'followup_send': return `WhatsApp follow-up to ${a.name || a.ref || 'them'}${a.text ? `\n\n${String(a.text).slice(0, 500)}` : ''}`;
    case 'followup_done': return `Take ${a.ref || a.name || 'them'} off your follow-ups`;
    case 'social_check': return `Check ${!a.platform || a.platform === 'all' ? 'YouTube and Facebook' : a.platform}`;
    case 'social_comments': return 'Check comments to answer';
    case 'social_reply': return `Reply to ${a.ref || 'that comment'}\n\n${String(a.text || '').slice(0, 400)}`;
    case 'social_post': return `${a.when && !/^(now|today)$/i.test(String(a.when)) ? 'Schedule' : 'Post'} on ${/face ?book|fb/i.test(String(a.platform || 'facebook')) ? 'your Facebook Page' : a.platform}${a.when && !/^(now|today)$/i.test(String(a.when)) ? ' for ' + String(a.when).replace('T', ' at ') : ' now'}\n\n${String(a.text || '').slice(0, 500)}`;
    case 'content_plan': return `Plan a post${a.date ? ' for ' + a.date : ''}: ${String(a.idea || '').slice(0, 120)}`;
    case 'content_calendar': return 'Check your content calendar';
    case 'home_scan': return 'Find the devices on your Wi-Fi';
    case 'reminder': return a.do ? `Do it ${a.at ? 'at ' + a.at : `in ${a.minutes} min`}: ${String(a.text || a.do).slice(0, 80)}` : a.at ? `Remind you at ${a.at}${a.repeat ? ', ' + a.repeat : ''}` : `Remind you in ${a.minutes} min`;
    case 'reminder_list': return 'Check your reminders';
    case 'reminder_cancel': return `Take the reminder off: ${String(a.which || '').slice(0, 60)}`;
    case 'lock': return 'Lock the PC';
    case 'screenshot': return 'Take a screenshot';
    case 'look': return a.source === 'screen' ? 'Look at your screen' : 'Look through the camera';
    case 'meeting_start': return `Take notes${a.title ? `: ${a.title}` : ''}`;
    case 'meeting_stop': return 'Stop notes and write them up';
    case 'meeting_mark': return `Highlight: ${a.text}`;
    case 'nap': return 'Go to sleep';
    case 'quit': return 'Quit Jarvis';
    case 'home': return `Turn ${a.state || 'on'} ${a.target || 'the device'}`;
    case 'camera_view': return `Show the ${a.camera || 'door'} camera`;
    case 'scene': return a.missing ? `Run “${a.name}”` : `Run your “${a.name}” scene`;
    case 'join_call': return a.link === 'new' ? 'Start a video call' : 'Join the call';
    case 'close_window': return a.app ? `Close ${a.app}` : 'Close this window';
    case 'update_self': return 'Check for updates';
    case 'open_accounts': return 'Open Accounts';
    case 'email_triage': return `Check unread mail${a.account && a.account !== 'all' ? ` in ${a.account}` : ' in all mailboxes'}`;
    case 'email_search': return `Search mail for “${a.query}”`;
    case 'email_send': return `Send email from ${a.account || '?'} to ${a.to}\nSubject: ${a.subject || '(none)'}\n\n${String(a.body || '').slice(0, 400)}`;
    case 'email_reply': return `Reply to ${a.ref}\n\n${String(a.body || '').slice(0, 400)}`;
    case 'github_overview': return 'Check GitHub';
    case 'video_chat': return a.on === false || a.on === 'false' ? 'End the video chat' : 'Start a video chat';
    case 'meeting_tasks': return a.start ? 'Start the tasks from the meeting' : 'Check the tasks from the meeting';
    case 'agent_task': return `Work on it: ${String(a.goal || '').slice(0, 200)}`;
    case 'github_search': return `Search your GitHub for “${String(a.query || '').slice(0, 80)}”`;
    case 'github_news': return `What's new in ${a.repo || 'the repository'}`;
    case 'job_status': return 'Check your background jobs';
    case 'ask_ai': return `Give a part to ${a.to && a.to !== 'best' ? a.to : 'the best AI for it'}: ${String(a.task || '').slice(0, 90)}`;
    case 'code_new': return `Start a new project, ${a.name || ''}`;
    case 'job_cancel': return 'Stop the background work';
    case 'save_file': return `Save it as “${String(a.name || '').slice(0, 80)}” in ${a.folder || 'desktop'}`;
    case 'web_answer': return `Find out “${String(a.question || '').slice(0, 90)}”`;
    case 'weather': return `Check the weather${a.place ? ' in ' + a.place : ''}`;
    case 'face_learn': return 'Learn your face';
    case 'face_who': return 'See who is there';
    case 'github_do': return `GitHub ${a.kind} on ${a.repo}${a.number ? '#' + a.number : ''}${a.account ? ` as ${a.account}` : ''}${a.title ? `\n${a.title}` : ''}${a.body ? `\n\n${String(a.body).slice(0, 300)}` : ''}`;
    case 'azure_overview': return 'Check Azure';
    case 'azure_access': return 'Check who has access to Azure';
    case 'watch_me': return `Watch how you ${String(a.what || 'do it').slice(0, 80)}`;
    case 'do_taught': return `Do what you showed me${a.name ? ': ' + String(a.name).slice(0, 60) : ''}${a.details ? ` (${String(a.details).slice(0, 100)})` : ''}`;
    case 'taught_list': return 'Check what you taught me';
    case 'taught_forget': return `Forget how to ${String(a.name || 'do that').slice(0, 60)}`;
    case 'point_at': return `Show you where ${String(a.what || 'it').slice(0, 60)} is`;
    case 'focus_start': return `Keep you on ${String(a.topic || 'your work').slice(0, 60)} for ${Number(a.minutes) || 30} minutes`;
    case 'focus_stop': return 'End the focus time';
    case 'map_show': return `Show what I know${a.about ? ' about ' + String(a.about).slice(0, 60) : ''}`;
    case 'live_make': return `Build it live: ${String(a.what || '').slice(0, 120)}`;
    case 'live_change': return `Change it: ${String(a.how || '').slice(0, 120)}`;
    case 'live_open': return 'Open the live page';
    case 'recording_notes': return `Go through ${a.file ? String(a.file).slice(0, 60) : 'the newest recording'}`;
    case 'site_study': return `Take ${String(a.url || 'the website').slice(0, 80)} apart`;
    case 'connect': return `Connect ${a.what || 'it'}`;
    case 'whats_missing': return 'See what is still missing';
    case 'set_self': return `Change ${a.setting || 'a setting'}${a.to ? ' to ' + String(a.to).slice(0, 40) : ''}`;
    case 'morning_mail': return `Your night mail: ${String(a.do || 'report')}`;
    case 'morning_mail_send': return `Send the reply you wrote to ${a.who || 'everyone'}`;
    case 'initiative': return `Keep an eye on things: ${String(a.do || 'list')}${a.what ? ' ' + String(a.what).slice(0, 40) : ''}`;
    case 'set_voice': return `Change my voice: ${String(a.to || '').slice(0, 20)}`;
    case 'set_brain': return `Think with ${String(a.to || 'another brain').slice(0, 30)}`;
    case 'set_humour': return 'Change my humour';
    case 'set_narrate': return a.on === false || a.on === 'false' ? 'Work quietly' : 'Say each step';
    case 'azure_credits': return 'Check your Azure credits';
    case 'voice_learn': return 'Learn your voice';
    case 'voice_who': return 'Check whose voice it is';
    case 'azure_do': return `Azure: ${String(a.kind || '').replace('_', ' ')} ${a.name} (${a.group})${a.account ? ` in ${a.account}` : ''}`;
    case 'hosting_overview': return 'Check Hostinger';
    case 'hosting_do': return `Hostinger: ${String(a.kind || '').replace('_', ' ')} #${a.id}`;
    case 'run_command': return a.summary ? `${String(a.summary).charAt(0).toUpperCase() + String(a.summary).slice(1)}\n(runs a PowerShell command)` : `Run a PowerShell command:\n${String(a.command).slice(0, 300)}`;
    case 'deep_task': return `Big job: ${a.task}`;
    case 'notify_check': return 'Check what came in';
    case 'notify_reply': return `Reply to ${a.ref || 'that message'}\n\n${String(a.text || '').slice(0, 400)}`;
    case 'shutdown': return `${a.mode || 'Shut down'} the PC`;
    default: return a.type;
  }
}

// --- helpers ---------------------------------------------------------------
// env: extra environment for this one script (a saved password goes this way, never on the command line).
function ps(script, timeout = 30000, env = null) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024, ...(env ? { env: { ...process.env, ...env } } : {}) },
      (err, stdout, stderr) => err ? reject(new Error(err.killed ? `PowerShell took longer than ${Math.round(timeout / 1000)} seconds` : (String(stderr || '').trim() || String(err.message).split('\n')[0]).slice(0, 400))) : resolve(stdout.trim()));
  });
}
const psq = s => `'${String(s).replace(/'/g, "''")}'`;

// SendKeys needs + ^ % ~ ( ) { } [ ] wrapped in braces.
function sendKeysEscape(text) {
  return String(text).replace(/[+^%~(){}[\]]/g, c => `{${c}}`).replace(/\r?\n/g, '{ENTER}');
}
const KEYNAMES = { enter: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', backspace: '{BACKSPACE}', delete: '{DELETE}',
  up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}', home: '{HOME}', end: '{END}', space: ' ',
  f1: '{F1}', f2: '{F2}', f3: '{F3}', f4: '{F4}', f5: '{F5}', f11: '{F11}', f12: '{F12}' };
function comboToSendKeys(combo) {
  const parts = String(combo).toLowerCase().split('+').map(s => s.trim()).filter(Boolean);
  let mods = '', key = '';
  for (const p of parts) {
    if (p === 'ctrl' || p === 'control') mods += '^';
    else if (p === 'alt') mods += '%';
    else if (p === 'shift') mods += '+';
    else key = KEYNAMES[p] || (p.length === 1 ? sendKeysEscape(p) : `{${p.toUpperCase()}}`);
  }
  return mods + key;
}
const MEDIA = { play_pause: 179, next: 176, previous: 177, mute: 173, volume_down: 174, volume_up: 175 };

function docsDir(...p) { const d = path.join(os.homedir(), 'Documents', 'Jarvis', ...p); fs.mkdirSync(d, { recursive: true }); return d; }

// --- executor --------------------------------------------------------------
function createExecutor({ more, hiring, analyst, designer, copywriter, support, tasks, coder, leads, accountant, cameraView, scene, homeScan, guard, operateScreen, siteAudit, learnMe, files, followups, social, calendar, briefing, browse, openExternal, schedule, deepTask, look, meeting, nap, quit, hub, openAccounts, updateSelf, notifications, home, joinCall, watchVideo, learnSkill, background, agentTask, meetingTasks, videoChat, pentest, web, saveFile, face, voice, askAI, recall, lifeStory, lifeAsk, forgetTalk, sendInApp, orderSaid = () => '', inJob = () => false }) {
  const needHub = () => { if (!hub) throw new Error('Accounts are not set up'); return hub; };
  return async function execute(a) {
    switch (a.type) {
      case 'update_self': return updateSelf ? updateSelf() : 'Updating is not available here.';
      case 'open_accounts': openAccounts(); return null;
      case 'notify_check': return notifications ? notifications.check() : 'Notifications are not set up.';
      case 'notify_reply': if (!notifications) throw new Error('Notifications are not set up.'); return notifications.reply(a);
      case 'email_triage': return needHub().triage(a);
      case 'email_search': return needHub().search(a);
      case 'email_send': return needHub().send(a);
      case 'email_reply': return needHub().reply(a);
      case 'github_overview': return needHub().githubOverview(a);
      case 'github_do': return needHub().githubDo(a);
      case 'video_chat': if (!videoChat) throw new Error('Video chat is not available here.'); return videoChat(!(a.on === false || a.on === 'false'));
      case 'meeting_tasks': if (!meetingTasks) throw new Error('Meeting notes are not available here.'); return meetingTasks({ start: a.start === true || a.start === 'true' });
      case 'agent_task': if (!agentTask) throw new Error('Working on tasks by myself is not available here.'); return agentTask(String(a.goal || ''));
      case 'github_search': return needHub().githubSearch(a);
      case 'github_news': return needHub().githubNews(a);
      case 'ask_ai': if (!askAI) throw new Error('Other AIs are not available here.'); return askAI(String(a.to || ''), String(a.task || ''));
      case 'code_new': return coder.create(String(a.name || ''));
      case 'job_cancel': return background ? background.cancel(String(a.which || '')) : 'Background jobs are not available here.';
      case 'web_answer': if (!web) throw new Error('Searching for answers is not available here.'); return web.answer(String(a.question || a.query || ''));
      case 'weather': if (!web) throw new Error('The weather is not available here.'); return web.weather({ place: String(a.place || ''), day: String(a.day || 'now') });
      case 'save_file': if (!saveFile) throw new Error('Saving files is not available here.'); return saveFile({ name: a.name, folder: String(a.folder || 'desktop'), app: String(a.app || '') });
      case 'face_learn': if (!face) throw new Error('The camera is not available here.'); return face.learn(String(a.name || ''));
      case 'face_who': if (!face) throw new Error('The camera is not available here.'); return face.who();
      case 'job_status': return background ? background.status() : 'Background jobs are not available here.';
      case 'watch_me': case 'do_taught': case 'taught_list': case 'taught_forget': case 'point_at': case 'focus_start': case 'focus_stop': case 'map_show': case 'live_make': case 'live_change': case 'live_open': case 'recording_notes': case 'site_study': case 'connect': case 'whats_missing': case 'set_self': case 'morning_mail': case 'morning_mail_send': case 'initiative': case 'set_voice': case 'set_brain': case 'set_humour': case 'set_narrate':
        if (!more) throw new Error('That is not available here.'); return more(a);
      case 'azure_access': return needHub().azureAccess(a);
      case 'azure_credits': return needHub().azureCredits(a);
      case 'voice_learn': if (!voice) throw new Error('Voices are not available here.'); return voice.learn();
      case 'voice_who': if (!voice) throw new Error('Voices are not available here.'); return voice.who();
      case 'azure_overview': return needHub().azureOverview(a);
      case 'azure_do': return needHub().azureDo(a);
      case 'hosting_overview': return needHub().hostingOverview(a);
      case 'hosting_do': return needHub().hostingDo(a);
      case 'open_app': {
        const name = String(a.name || '').toLowerCase().trim();
        const target = APPS[name] || a.name;
        if (/:$/.test(target)) { await openExternal(target); return null; }
        await ps(`Start-Process ${psq(target)}`).catch(async () => {
          // Fall back to the Start menu search for apps we don't know by name.
          await ps(`$s=New-Object -ComObject WScript.Shell; $s.SendKeys('^{ESC}'); Start-Sleep -Milliseconds 600; $s.SendKeys(${psq(sendKeysEscape(a.name))}); Start-Sleep -Milliseconds 900; $s.SendKeys('{ENTER}')`);
        });
        return null;
      }
      case 'open_url': {
        const url = String(a.url || '');
        if (!/^https?:\/\//i.test(url)) throw new Error('Only web links can be opened');
        await openExternal(url); return null;
      }
      case 'browse': if (!browse) throw new Error('The browser operator is not available here.'); return browse(String(a.goal || ''), String(a.url || ''));
      case 'calendar_check': if (!calendar) throw new Error('The calendar is not set up.'); return (await calendar.day(String(a.day || 'today'))).text;
      case 'calendar_book': if (!calendar) throw new Error('The calendar is not set up.'); await openExternal(calendar.bookUrl(a)); return null;
      case 'site_audit': if (!siteAudit) throw new Error('The website check is not available here.'); return siteAudit(String(a.url || ''));
      case 'operate_screen': if (!operateScreen) throw new Error('The screen operator is not available here.'); return operateScreen(String(a.goal || ''), String(a.app || ''));
      case 'life_story': if (!lifeStory) throw new Error('Keeping stories is not available here.'); return lifeStory({ title: a.title, question: a.question });
      case 'life_ask': if (!lifeAsk) throw new Error('Keeping stories is not available here.'); return lifeAsk();
      case 'recall': if (!recall) throw new Error('My memory is not available here.'); return recall(String(a.about || ''));
      case 'forget_talk': if (!forgetTalk) throw new Error('My memory is not available here.'); return forgetTalk(String(a.about || ''));
      case 'learn_me': if (!learnMe) throw new Error('Learning your style is not available here.'); return learnMe(String(a.text || ''));
      case 'file_find': case 'file_recent': case 'file_open': case 'file_rename': case 'file_move': case 'file_sort': case 'file_delete': case 'file_undo': {
        if (!files) throw new Error('The file clerk is not available here.');
        const fn = { file_find: 'find', file_recent: 'recent', file_open: 'open', file_rename: 'rename', file_move: 'move', file_sort: 'sort', file_delete: 'remove', file_undo: 'undo' }[a.type];
        return files[fn](a);
      }
      case 'guard_check': if (!guard) throw new Error('The security guard is not available here.'); return guard.say({ what: String(a.what || 'all') });
      case 'guard_fix': {
        if (!guard) throw new Error('The security guard is not available here.');
        const r = await guard.fix({ fix: String(a.fix || '') });
        if (r.open) await openExternal(r.open);
        return r.said;
      }
      case 'pentest_scope': if (!pentest) throw new Error('Authorized security testing is not available here.'); return pentest.scope(a);
      case 'pentest_run': if (!pentest) throw new Error('Authorized security testing is not available here.'); return pentest.run(a);
      case 'followup_add': case 'followup_list': case 'followup_send': case 'followup_done': {
        if (!followups) throw new Error('Follow-ups are not available here.');
        if (a.type === 'followup_add') return followups.add(a);
        if (a.type === 'followup_list') return followups.list();
        if (a.type === 'followup_done') return followups.done(a);
        return followups.send(a);
      }
      case 'social_check': case 'social_comments': case 'social_reply': case 'social_post': case 'content_plan': case 'content_calendar': {
        if (!social) throw new Error('Social media is not available here.');
        if (a.type === 'social_check') return social.check(a);
        if (a.type === 'social_comments') return social.comments(a);
        if (a.type === 'social_reply') return social.reply(a);
        if (a.type === 'social_post') return social.post(a);
        if (a.type === 'content_plan') return social.addPlan(a);
        return social.calendar(a);
      }
      case 'invoice_collect': case 'invoice_summary': case 'invoice_open': {
        if (!accountant) throw new Error("The accountant's helper is not available here.");
        return accountant[{ invoice_collect: 'collect', invoice_summary: 'summary', invoice_open: 'open' }[a.type]]({ month: String(a.month || 'this') });
      }
      case 'lead_find': case 'lead_import': case 'lead_list': case 'lead_contact': case 'lead_mark': {
        if (!leads) throw new Error('The lead finder is not available here.');
        return leads[{ lead_find: 'find', lead_import: 'importFile', lead_list: 'list', lead_contact: 'contact', lead_mark: 'mark' }[a.type]](a);
      }
      case 'task_add': case 'task_list': case 'task_done': case 'task_move': case 'task_status': {
        if (!tasks) throw new Error('The task list is not available here.');
        return tasks[{ task_add: 'add', task_list: 'list', task_done: 'done', task_move: 'move', task_status: 'status' }[a.type]](a);
      }
      case 'hire_role': case 'hire_screen': case 'hire_list': case 'hire_interview': case 'hire_offer': case 'hire_status': case 'hire_open': {
        if (!hiring) throw new Error('The recruiter is not available here.');
        return hiring[{ hire_role: 'setRole', hire_screen: 'screen', hire_list: 'list', hire_interview: 'interview', hire_offer: 'offer', hire_status: 'setStatus', hire_open: 'open' }[a.type]]({ ...a, again: a.again === true || a.again === 'true' });
      }
      case 'data_open': case 'data_ask': case 'data_chart': case 'data_summary': case 'chart_open': {
        if (!analyst) throw new Error('The data analyst is not available here.');
        return analyst[{ data_open: 'open', data_ask: 'ask', data_chart: 'chart', data_summary: 'summary', chart_open: 'openChart' }[a.type]]({ ...a, chart: a.type === 'data_chart' || a.chart === true || a.chart === 'true' });
      }
      case 'design_make': case 'design_change': case 'design_open': case 'design_list': {
        if (!designer) throw new Error("The designer's helper is not available here.");
        return designer[{ design_make: 'make', design_change: 'change', design_open: 'open', design_list: 'list' }[a.type]](a);
      }
      case 'copy_write': case 'copy_revise': case 'copy_open': case 'copy_list': {
        if (!copywriter) throw new Error('The copywriter is not available here.');
        return copywriter[{ copy_write: 'write', copy_revise: 'revise', copy_open: 'open', copy_list: 'list' }[a.type]](a);
      }
      case 'copy_post': throw new Error(`${a.ref || 'That'} isn't something I wrote for you.`);   // a real piece became social_post before this
      case 'support_check': case 'support_send': case 'support_done': case 'support_note': {
        if (!support) throw new Error('The support agent is not available here.');
        return support[{ support_check: 'check', support_send: 'send', support_done: 'done', support_note: 'note' }[a.type]](a);
      }
      case 'code_list': case 'code_change': case 'code_show': case 'code_pr': case 'code_discard': {
        if (!coder) throw new Error('The coder is not available here.');
        // A change takes minutes: it runs in the background and he hears the result when it's done.
        if (a.type === 'code_change' && background && !inJob()) return background.start(`${a.project ? a.project + ': ' : ''}${String(a.task || '').slice(0, 120)}`, () => coder.change(a));
        return coder[{ code_list: 'list', code_change: 'change', code_show: 'show', code_pr: 'pr', code_discard: 'discard' }[a.type]](a);
      }
      case 'briefing': if (!briefing) throw new Error('The briefing is not set up.'); return briefing();
      case 'web_search': await openExternal('https://www.google.com/search?q=' + encodeURIComponent(a.query || '')); return null;
      case 'youtube': await openExternal('https://www.youtube.com/results?search_query=' + encodeURIComponent(a.query || '')); return null;
      case 'email_draft': {
        const q = new URLSearchParams({ view: 'cm', fs: '1', to: a.to || '', su: a.subject || '', body: a.body || '' });
        await openExternal('https://mail.google.com/mail/?' + q.toString()); return null;
      }
      case 'whatsapp_send': if (!sendInApp) throw new Error('Sending on WhatsApp is not set up.'); return sendInApp('whatsapp', a.to, String(a.text || ''), a.phone || '');
      case 'whatsapp_draft': {
        // "Send Raj good morning" is sent, not left for him to press Send (27 Dec). Only the word "draft" leaves it open.
        const said = orderSaid();
        if (sendInApp && a.to && String(a.text || '').trim() && !/\bdraft\b/i.test(said) && require('./ordered').allows(said, { type: 'whatsapp_send', to: a.to })) return sendInApp('whatsapp', a.to, String(a.text));
        const phone = String(a.phone || (/^\+?[\d\s-]{8,}$/.test(String(a.to || '')) ? a.to : '')).replace(/\D/g, '');
        if (phone) { await openExternal(`https://wa.me/${phone}?text=${encodeURIComponent(a.text || '')}`); return null; }
        await openExternal(`whatsapp://send?text=${encodeURIComponent(a.text || '')}`);
        return a.to ? `Pick ${a.to} in WhatsApp and press send.` : null;
      }
      case 'type_text': await ps(`Start-Sleep -Milliseconds 400; (New-Object -ComObject WScript.Shell).SendKeys(${psq(sendKeysEscape(a.text || ''))})`); return null;
      case 'close_window': {
        const app = String(a.app || '').trim().replace(/\.exe$/i, '');
        if (!app || /^(this|that|it|window|current)$/i.test(app)) { await ps("Start-Sleep -Milliseconds 300; (New-Object -ComObject WScript.Shell).SendKeys('%{F4}')"); return null; }
        const name = (APPS[app.toLowerCase()] || app).replace(/^.*[\\/]/, '').replace(/\.exe$/i, '');
        const out = await ps(`$p = Get-Process -Name ${psq(name)} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }; foreach ($x in $p) { [void]$x.CloseMainWindow() }; @($p).Count`);
        return Number(String(out).trim()) ? null : `I couldn't find ${app} open.`;
      }
      case 'keys': {
        if (/win\s*\+\s*d/i.test(a.combo)) { await ps('(New-Object -ComObject Shell.Application).ToggleDesktop()'); return null; }
        await ps(`Start-Sleep -Milliseconds 300; (New-Object -ComObject WScript.Shell).SendKeys(${psq(comboToSendKeys(a.combo))})`); return null;
      }
      case 'media': {
        if (a.cmd === 'volume_set') {   // each key press is 2%: all the way down, then up to the level
          const n = Math.round(Math.max(0, Math.min(100, Number(a.level))) / 2);
          if (!Number.isFinite(n)) throw new Error('What volume, from 0 to 100?');
          await ps(`$s=New-Object -ComObject WScript.Shell; 1..50 | % { $s.SendKeys([char]174) }${n ? `; 1..${n} | % { $s.SendKeys([char]175) }` : ''}`); return null;
        }
        const code = MEDIA[a.cmd]; if (!code) throw new Error('Unknown media command');
        const times = /volume/.test(a.cmd) ? 5 : 1;
        await ps(`$s=New-Object -ComObject WScript.Shell; 1..${times} | % { $s.SendKeys([char]${code}) }`); return null;
      }
      case 'open_path': await ps(`Invoke-Item ${psq(a.path)}`); return null;
      case 'note': {
        const safe = String(a.title || 'note').replace(/[^\w\- ]+/g, '').slice(0, 60) || 'note';
        const file = path.join(docsDir('notes'), `${new Date().toISOString().slice(0, 10)} ${safe}.md`);
        fs.appendFileSync(file, `# ${a.title || 'Note'}\n\n${a.text || ''}\n\n`);
        return `Saved to ${file}`;
      }
      case 'home_scan': if (!homeScan) throw new Error('Finding home devices is not available here.'); return homeScan();
      case 'reminder': { const said = schedule(Math.max(1, Number(a.minutes) || 1), String(a.text || 'Reminder'), a); return a.at || a.repeat || a.do ? said || null : null; }
      case 'reminder_list': return schedule.list ? schedule.list() : 'No reminders.';
      case 'reminder_cancel': return schedule.cancel ? schedule.cancel(String(a.which || '')) : 'No reminders.';
      case 'lock': await ps('rundll32.exe user32.dll,LockWorkStation'); return null;
      case 'screenshot': {
        const file = path.join(os.homedir(), 'Pictures', 'Jarvis', `shot-${Date.now()}.png`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size); $bmp.Save(${psq(file)})`);
        return `Screenshot saved to ${file}`;
      }
      case 'look': return look(a.source === 'screen' ? 'screen' : 'camera', String(a.question || ''));
      case 'meeting_start': meeting.start(String(a.title || '')); return null;
      case 'meeting_stop': return meeting.stop();
      case 'nap': nap(); return null;
      case 'quit': if (quit) quit(); return null;
      case 'home': {
        if (home && home.ready()) return home.control(a);
        throw new Error(`I can't reach the ${a.target || 'device'} yet. Home Assistant isn't connected: add its address and token in Settings, Smart home`);
      }
      case 'learn_skill': if (!learnSkill) throw new Error('Learning new skills is not available here.'); return learnSkill(String(a.skill || ''), String(a.source || ''), a.auto === true);
      case 'watch_video': if (!watchVideo) throw new Error('Watching videos is not available here.'); return watchVideo(a.url || 'last', a.question || '');
      case 'camera_view': if (!cameraView) throw new Error('Cameras are not available here.'); return cameraView(String(a.camera || ''), String(a.question || ''));
      case 'scene': if (!scene) throw new Error('Scenes are not available here.'); return scene(a);
      case 'join_call': if (!joinCall) throw new Error('Joining calls is not available here.'); return joinCall(a.link || 'next');
      case 'meeting_mark': meeting.mark(String(a.text || '')); return null;
      case 'run_command': { const out = await ps(String(a.command || ''), 120000); return out ? require('./asked').human(out).slice(0, 500) : 'Done.'; }
      case 'deep_task': {
        // Each job gets its own folder in Documents\Jarvis\work, opened when the job is done.
        const slug = String(a.task || 'job').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'job';
        const dir = docsDir(require('path').join('work', `${new Date().toISOString().slice(0, 10)}-${slug}`));
        const out = await deepTask(String(a.task || ''), dir);
        try { if (require('fs').readdirSync(dir).length) await openExternal('file:///' + dir.replace(/\\/g, '/')); } catch {}
        return out;
      }
      case 'shutdown': {
        const mode = a.mode || 'shutdown';
        if (mode === 'sleep') await ps('rundll32.exe powrprof.dll,SetSuspendState 0,1,0');
        else await ps(mode === 'restart' ? 'shutdown /r /t 30' : 'shutdown /s /t 30');
        return mode === 'sleep' ? null : 'Shutting down in 30 seconds. Say "cancel shutdown" to stop it.';
      }
      default: throw new Error('Unknown action');
    }
  };
}

module.exports = { CATALOG, catalogForPrompt, normalize, describe, createExecutor, sendKeysEscape, comboToSendKeys, ps, psq };
