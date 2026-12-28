# Jarvis build plan

The queue the scheduled build runs work through, top to bottom. Each run picks up the first unchecked item.
Plan doc: https://claude.ai/artifact/7GsTd9py8iTuVD1o7cdkWF · Progress card: issue #50 · One issue (card) per item, labelled P0/P1/P2.

## Schedule

| When (12:31 PM IST runs) | Priority | Work |
| --- | --- | --- |
| Sun 6 Dec | P0 | First: board and cards up to date (see Tracking). Then #51 connect Hermes behind Jarvis. Then fixes 1–4 (whatever fits; the rest moves to Monday) |
| Mon 7 Dec | P0 | Fixes 5–8 |
| Tue 8 Dec | P0 | Self-update without interrupting; interrupt Jarvis while he speaks |
| Wed 9 – Sat 12 Dec | P1 | Video calls (43), skills 14–19, website security auditor (41), cyber guard (40) |
| Sun 13 – Sat 19 Dec | P2 | Smart home (50, 44–47) built on Hermes's Home Assistant link, then the rest in the order below |

## Tracking (do this at the start of every run)

- Every item has an issue (card) in this repo, labelled P0, P1 or P2. Issue #50 holds the checklist and shows % done.
- Starting an item: comment "Started" on its issue and assign it to VijayAstranovain (In progress).
- Work on a branch `item/<issue number>-<short-name>`, open a pull request whose body says `Closes #<n>` with a short before/after table and the test results (In review).
- The "Test on Windows" check runs on the pull request. When it is green, merge it (squash). The issue closes (Done); tick it in #50 and here.
- If something can't be finished, leave the pull request open with a comment saying what is missing; never leave main broken.
- If a GitHub Projects board for Jarvis exists and is reachable, keep it in sync (GitHub's built-in project automation adds new and updated issues and pull requests and moves them to Done when they close).

## Rules

- Every run first builds open cards labelled `skill-request` (skills Vijay asked Jarvis to learn by voice), oldest first, then continues the schedule.

- Build it, add unit tests (`npm test`) and, for anything on screen, a check in `test/smoke.js`.
- Anything that sends, posts, pays, deletes, restarts, locks/unlocks or changes an account or a device is a risky action: it always asks first (tap or spoken yes).
- Secrets only in the user's local settings, never in the repo. Never scan or test systems the user doesn't own or have permission for (the home Wi-Fi scan is the user's own network).
- Bump the patch version in package.json in each item's pull request so the installed app updates itself.
- Tick the item here with the date and a one-line note, and update the skill's Status in the plan doc if the docs connector is available.
- Each run ends with a short plain-English summary for Vijay: what was built, what passed on Windows, one or two things to try, anything that needs him.


## Now: one assistant (docs/ASSISTANT.md, asked 18 Dec)

- [x] Core: event stream, agent loop over every tool, trust policy with his own rules; "work on it" tasks in any app or his own Chrome, one OK per task, background with a summary (v0.6.47).
- [ ] Conversations: watch incoming chats and mail in context; investigate with read-only tools; draft replies for his OK (or by his trust rules).
- [ ] Connectors and skills: MCP connectors (Netlify, Notion, … from the registry or a pasted address), skills (SKILL.md), a Connectors page in Settings, and installing what a task needs after one OK.
- [ ] Learning: suggest trust rules from what he approves; calls and meetings feed the same stream.
- [x] Kali scanner, phase 2 (asked 19 Dec): scanner/ — a Kali-headless container + a small gated API that runs ONLY the allowlisted, in-scope steps (nmap, nuclei, whatweb, ffuf, nikto, sqlmap), re-enforcing the gate server-side, as background jobs over Tailscale with CPU/memory caps. Jarvis calls it (Settings scannerUrl/scannerKey). Proven end-to-end in the sandbox with real nmap; refuses out-of-scope targets even when asked. Not deployed to the VPS yet (3GB image, resource call for his production server) (v0.6.52).
- [x] Authorized security testing (asked 19 Dec): new Jarvis skill with an authorization gate at its core (src/pentest.js). Three ways a target is authorized — his own assets, a client job with written authorization, or a private practice lab — and nothing else; every scan decision is audited. Scope/gate built and fully unit-tested (9 checks); the tools (nmap/nuclei/ZAP, all free/OSS) run later on an authorized scanner (cloud/Kali), never from the Windows app. Feeds [[hackving]] (v0.6.51).
- [x] Video chat like a colleague (asked 19 Dec): in a video chat he keeps looking, offline (YOLOX-S, OpenCV Zoo, Apache-2.0, src/scene.js), speaks up only when someone comes into view or something is held up, and the brain knows what's in view (v0.6.50). Needs live testing on his PC; later on the Pi 5 with the AI HAT+.
- [x] Cloud brain, step 1 (asked 19 Dec): cloud/setup-brain.sh puts Hermes on a free Oracle Cloud server, reachable only over Tailscale; Settings › Hermes › Cloud brain points Jarvis at it (address + key). Model lists in Settings › Brain now load OpenRouter's full list without a key, with search (v0.6.49). Needs a real server run.
- [x] Face recognition (#7): YuNet + SFace (OpenCV Zoo, MIT / Apache-2.0) on onnxruntime-web's WebAssembly build, offline; Settings › Who can talk › Add a face; unprompted speech checks who is there; video chat with the camera on (v0.6.48). Needs live testing on his PC.

## P0

- [x] #84 Think and act like Vijay (asked 13 Dec; first in the next run). Writes in his style (learned from his sent messages), remembers his yes/no choices and suggests them, knows Astranova, his people and priorities, says what he'd do first. Risky actions still ask; with other people Jarvis says he is Vijay's assistant.
- [x] #59 Watch notifications and messages, and reply (Tue 8 Dec, after self-update). Reads Windows notifications for apps Vijay picks, tells him, drafts replies and sends only after his OK; WhatsApp through Hermes.
- [x] #51 H1: Connect Hermes behind Jarvis (Sun 6 Dec, first). Hermes Agent (Nous Research, MIT, native Windows) takes over memory, learned skills, scheduled jobs (morning briefing, reminders), phone messaging (WhatsApp, Telegram) and the Home Assistant link. Jarvis stays the face, voice and Windows layer; Claude Code stays the main brain. Details on the issue.
- [x] #1 Fix 1: Cut reply lag (Sun 6 Dec). Jarvis takes too long to answer. Measure each step (hearing, thinking, first spoken word) and get the first word out in under ~1.5 s: stream the reply, speak the first sentence while the rest is prepared, keep the fast brain warm.
- [x] #2 Fix 2: Male/female voice choice works (Sun 6 Dec). Choosing a male or female voice in Settings › Voice doesn't change anything. Make each voice provider (Sarvam, ElevenLabs, OpenAI, Windows) honour the choice, with a Preview button.
- [x] #3 Fix 3: Auto language: English stays English (Sun 6 Dec). On Auto, English speech is transcribed in mixed scripts/languages. Keep English as English: detect the language per utterance, fall back to the last language used, never translate the transcript.
- [x] #56 Microphone: pick the built-in mic, and say why when he can't hear (Mon 7 Dec, reported by Vijay).
- [x] #4 Fix 4: Better replies, and always confirm after doing a task (Sun 6 Dec). Replies rated ~2/10. Short, natural, useful answers; after every action say what was done (or what failed).
- [x] #5 Fix 5: Know who is speaking (Mon 7 Dec). Recognise Vijay, Janu (his wife) and guests by voice; answer each by name; stop calling everyone 'sir'. Personal actions (mail, accounts) only for Vijay's voice. Voice samples enrolled once in Settings.
- [x] #6 Fix 6: Remember people introduced by voice (Mon 7 Dec). 'Jarvis, my wife Janu is here' → remember the person, learn her voice from the next sentences, greet her by name.
- [x] #7 Fix 7: Hide transcripts; fewer windows; just act (Mon 7 Dec). No transcript or chat history on screen by default. Only the face, plus a card when he needs an OK. Optional 'show conversation' in Settings.
- [x] #8 Fix 8: Wake by click, clap or 'Hey Jarvis' (Mon 7 Dec). 'Hey Jarvis, open camera, let's have a video call' works in one go. Name detection with Groq Whisper (unfinished work on branch wip/smart-wake), offline fallback, clap and click. Unfinished work for this is on branch `wip/smart-wake`: build on it.
- [x] #9 F1: Self-update without interrupting (Tue 8 Dec). After 'Test on Windows' passes on main, build and publish the installer automatically. Installed Jarvis checks every 2 h, downloads quietly, installs only when idle and not on a call.
- [x] #10 F3: Interrupt Jarvis while he speaks (Tue 8 Dec). Mic stays open while he talks; when the user starts speaking he stops and listens (echo-cancelled so he ignores his own voice).

## P1

- [x] #11 Skill 43: Video calls on command. 'Open camera, start a WhatsApp/Meet call with Janu': opens the camera and the call app; asks before calling anyone.
- [x] #12 Skill 14: Browser operator. Works inside websites in his own browser window: logs in, fills forms, clicks through; shows each step; stops for OK before submit, pay or post.
- [x] #13 Skill 15: Calendar keeper and morning briefing. Google Calendar read and book (sign-in once in Accounts), warns before meetings, spoken morning briefing. **Via Hermes (#51):** Morning briefing and reminders run as Hermes scheduled jobs; Jarvis adds Google Calendar.
- [x] #14 Skill 16: Social media manager. YouTube and Facebook: stats, comments to answer, scheduled posts, content calendar.
- [x] #15 Skill 17: WhatsApp follow-ups. Drafts and sends follow-ups to leads and clients after OK.
- [x] #16 Skill 18: File clerk. Finds, renames and sorts files and downloads; never deletes without OK.
- [x] #17 Skill 19: Screen operator. Clicks and types in any desktop app by looking at the screen, step by step with OK.
- [x] #18 Skill 41: Website security auditor. Checks only what any visitor can see (SSL and expiry, security headers, visible CMS/plugin versions, SPF/DMARC, mixed content) and writes a polite report to send as an offer. Never breaks in.
- [x] #19 Skill 40: Cyber security guard. Vijay's own PCs, accounts, servers and domains: suspicious logins, leaked passwords, updates, open ports on own servers, SSL/domain expiry. Fixes only after OK.

## P2

- [x] #20 Skill 50: Auto-discover home devices. Scan the home Wi-Fi, list every device by IP (fridge, TV, washing machine, phones), identify the brand, connect directly where possible, one-time brand login where needed.
- [x] #21 Skill 44: Smart home control. Lights, fans, AC, TV, geyser, smart plugs (Home Assistant, Smart Life, Alexa, Google Home, brand clouds). **Via Hermes (#51):** Through Hermes's Home Assistant link.
- [x] #22 Skill 45: Home security. CCTV view, doorbell, door lock (lock/unlock after OK). **Via Hermes (#51):** Through Hermes's Home Assistant link.
- [x] #23 Skill 46: Home sensors. Door open at night, gas leak, water tank level: warns right away. **Via Hermes (#51):** Through Hermes's Home Assistant link.
- [x] #24 Skill 47: Scenes. 'Good night', 'I'm home', 'Leaving' run a set of actions. **Via Hermes (#51):** Through Hermes's Home Assistant link.
- [x] #25 Skill 20: Accountant's helper. Invoices and GST mails into a monthly sheet.
- [x] #26 Skill 21: Sales lead finder. Connects to Astra Intelligence for leads and tracks replies.
- [x] #27 Skill 27: Coder in your own projects. Opens repos, makes changes with Claude Code, runs them, opens a pull request.
- [x] #28 Skill 28: Project manager. Tasks across clients, deadlines, weekly status.
- [x] #29 Skill 29: Customer support agent. Answers client email and WhatsApp from notes; hands hard ones to Vijay.
- [x] #30 Skill 30: Copywriter. Posts, ad copy, brochures, website text in Vijay's style.
- [x] #31 Skill 31: Designer's helper. Social images, thumbnails, banners.
- [x] #32 Skill 32: Data analyst. Reads sheets and reports, answers questions, makes charts.
- [ ] #33 Skill 33: HR and recruiter. Screens CVs, schedules interviews, drafts offer letters.
- [ ] #34 Skill 34: Document and contract reader. Flags risky clauses (not legal advice).
- [ ] #35 Skill 35: Shipping clerk. Tracks parcels and courier bookings.
- [ ] #36 Skill 36: Tutor. Explains anything on screen, step by step.
- [ ] #37 Skill 37: Home controller (smart plugs). Covered by #44 where possible; simple smart-plug control.
- [ ] #38 Skill 38: Bookkeeper. Bills, renewals, subscriptions; reminders before due dates.
- [ ] #39 Skill 39: Phone messenger. Talk to Jarvis from the phone over Telegram or WhatsApp. **Via Hermes (#51):** Covered by Hermes's messaging gateway: set up and test, don't build from scratch.
- [ ] #40 Skill 42: Home and family. Reminders per person, shared shopping list, music. **Via Hermes (#51):** Use Hermes memory and scheduled jobs.
- [ ] #41 Skill 48: Personal. Bills, travel bookings, calendar.
- [ ] #42 Skill 49: Learning. Explain, quiz, teach the kids.
- [ ] #43 Skill 12: Market analyst polish. Radar with real sources and holdings; quiet unless something big.
- [ ] #44 Skill 13: Personal memory polish. Better memory of facts; view and delete in Settings. **Via Hermes (#51):** Covered by Hermes memory: connect and show it in Settings › Memory.
- [ ] #45 Skill 22: Meeting stand-in. Joins a call, announces itself as Vijay's assistant, simple points only, hands back for money, promises, decisions.
- [ ] #46 Skill 23: Phone caller. Real number (Twilio); announces itself as an assistant.
- [ ] #47 Skill 24: Video editor. Cuts, captions, exports shorts.
- [ ] #48 Skill 25: Travel and shopping. Searches and books; always stops before paying.
- [ ] #49 Skill 26: Phone companion app. Same Jarvis on the phone, talking to the PC.

## Done

- 6 Dec: #51 Hermes behind Jarvis (PR #52, v0.6.2). Settings › Hermes installs/starts it; a `hermes` action hands it memory, routines, phone messages and home requests over its local API; anything that sends, unlocks or switches asks first.
- 6 Dec: #1 Cut reply lag (PR #53, v0.6.3). Speaks each sentence as soon as it's written, makes the next voice while one plays, keeps the fast brain warm, logs lag per step. Also: start.bat waits for the old Jarvis to close (fixed a flaky Windows check).
- 7 Dec: #2 Male/female voice (PR #54, v0.6.4). One Male/Female choice for every voice, with Preview. Cause: the female Sarvam names were old ones Sarvam now rejects, so he fell back to the male Windows voice.
- 7 Dec: #3 English stays English (PR #55, v0.6.5). On Auto each sentence's language is checked; a doubtful guess is heard again in the last language used. Never translated.
- 7 Dec: #56 Microphone (PR #57, v0.6.6). Settings › Hearing lists every microphone with a Test bar; a broken one falls back to the others; when he can't hear he says why.
- 8 Dec: #9 Self-update (PR #60, v0.6.8; release fix PR #61). Checks every 2 h, downloads quietly, installs when idle and not on a call; 'Jarvis, update yourself' checks now. Needs a GitHub account in Accounts (private repo).
- 8 Dec: #10 Interrupt him while he speaks (PR #62, v0.6.9). While his voice plays an echo-cancelled mic stays open; start talking and he stops and listens, first words kept. His own words coming back are ignored. Switch: Settings › Voice.
- 8 Dec: #59 Notifications and replies (PR #63, v0.6.10). Cards and a short spoken line for apps picked in Settings › Notifications; 'reply saying …' asks first, then goes via Hermes (WhatsApp), the mailbox (mail) or the clipboard. Windows refused notification access on the test machine: check on Vijay's PC.
- 8 Dec: #11 Video calls and #21 Smart home control (PR #64, v0.6.11). Join a call from a link or the newest Meet/Zoom/Teams link; 'virtual meeting' opens Meet with the camera. Lights and plugs via Home Assistant (falls back to Hermes); locks, doors and alarms ask first.
- 8 Dec: #5 Know who is speaking (PR #65, v0.6.12). Settings › Who can talk: offline voice recognition, other voices and the TV ignored, only Vijay's voice approves risky actions.
- 9 Dec: #4 Better replies and confirm after every task (PR #72, v0.6.15). Answers first, no filler; after each task he says what was done ("Chrome is open.") or what failed and why, in plain words.
- 9 Dec: #6 Remember people introduced by voice (PR #73, v0.6.16). 'Jarvis, my wife Janu is here': remembered, three short questions to learn her voice, then greeted by name. Only his voice can introduce; Settings › Memory › People he knows.
- 10 Dec: #7 Hide transcripts (PR #75, v0.6.17). Only the face, plus a card when he needs your OK, reminders, messages and mic problems. No transcript, panel history or step lists; Settings › Voice › *Show conversation* brings them back. On a call or with Speak replies off, replies still show.
- 10 Dec: #8 Wake by 'Hey Jarvis', clap or double-click (PR #76, v0.6.18; built on wip/smart-wake). With a Groq key his name is checked with Whisper: any accent, and 'Hey Jarvis, open camera, let's have a video call' is one request. Approved voices only; stays inside Groq's free limits; Windows' offline listener takes over when Groq fails. Double-click the face to talk.
- 11 Dec: #12 Browser operator (PR #78, v0.6.20). Works inside websites in his own Jarvis browser window, one step at a time with a strip on the page; never types passwords (he signs in himself, once per site); asks before anything that submits, pays, posts, sends or deletes.
- 11 Dec: #13 Calendar keeper and morning briefing (PR #79, v0.6.21). Reads his calendar from its private iCal address (Settings › Calendar, kept on the PC); warns before meetings with 'join the call'; 'book a call with Ravi tomorrow at 3' opens a filled-in Google Calendar event he saves himself; spoken morning briefing with Hermes's reminders.
- 12 Dec: #14 Social media manager (PR #80, v0.6.22). Settings › Social: YouTube channel + free key, Facebook Page + Page token (kept on the PC). 'How is my YouTube doing?', comments waiting for an answer, replies (Facebook posts as the Page; YouTube opens the comment with the reply copied), posts and scheduled posts on the Page, all after his OK; content calendar on the PC, today's plan in the morning briefing.
- 12 Dec: #15 WhatsApp follow-ups (PR #81, v0.6.23). 'Follow up with Ravi on Friday about the quote' puts him on a list on the PC; due ones are said once a day (or in the morning briefing); 'send the follow-ups' shows each message for his OK, then sends via Hermes's WhatsApp or opens a draft; repeats every 3 days, at most 3 times, until they reply. Settings › Follow-ups. Also fixed: Settings › Memory › Forget for people.
- 13 Dec: #16 File clerk (PR #82, v0.6.24). 'Find my GST invoice from last week' searches his own folders newest first (D1, D2 …); open, show in folder, rename (keeps the type), move; 'sort my downloads' shows what will move and asks first; 'undo that' or Undo in Settings › Files puts it back; delete only to the Recycle Bin after his OK. Never system folders, app data or hidden files; never overwrites.
- 13 Dec: #84 Think and act like Vijay (PR #85, v0.6.25). 'Learn how I write' reads his sent mail and pasted messages into a style profile used for every draft, reply, follow-up and post; Settings › Like me holds who he is and what matters; each card says what he chose before (never answers for him); the morning briefing ends with what he'd start with.
- 13 Dec: #18 Website security auditor (PR #86, v0.6.26). 'Check the security of acme.in': one ordinary visit (certificate and expiry, http→https, security headers, visible versions, mixed content, unencrypted forms, SPF, DMARC); spoken grade and main fixes; a polite one-page report in Documents › Jarvis › audits with his name and company. Never logs in, guesses pages or scans.
- 13 Dec: #17 Screen operator (PR #83, v0.6.27). 'In Notepad, type the meeting points': reads the app window through Windows' accessibility interface (MSAA; a look at the screen when an app shows nothing), one step at a time, his OK before each click or keystroke (Settings › Privacy can let simple steps go; saving, sending, deleting and closing always ask). Never types passwords or drives Jarvis or Windows security prompts.
- 13 Dec: #19 Cyber security guard (PR #87, v0.6.28). 'Run a security check': this PC (virus protection, definitions, firewall, Windows updates, failed sign-ins), his listed domains (certificate and domain expiry, Hostinger renewals), his listed servers (risky doors open to the internet), his email addresses in known leaks (his own HIBP key). Once a day quietly, spoken only when urgent; fixes only after his OK. Settings › Cyber guard.
- 13 Dec: #20 Auto-discover home devices (PR #88, v0.6.29). 'What devices are on my Wi-Fi?': only his home network (devices announcing themselves, a tiny hello to each address, Windows' neighbour list with makers); Settings › Home devices lists each with brand, model and how to connect (Home Assistant Connect button, or the brand app login once). No passwords or port scans.
- 13 Dec: #22 Home security, #23 Home sensors, #24 Scenes (PR #89, v0.6.30), through his Home Assistant. 'Show the front door camera' / 'who is at the door?'; doorbell, a door or window opening at night, gas, smoke, CO, water leak and tank low said right away; 'good night', 'I'm home', 'leaving' run his HA scene or his steps in Settings › Scenes & alerts, locks still asking first.
- 13 Dec: fix (PR #90, v0.6.31): a dropped or slow mail connection no longer closes Jarvis (seen on the Windows test machine).
- 14 Dec: #25 Accountant's helper (PR #91, v0.6.32). 'Put this month's invoices in the sheet' reads bill, invoice, receipt and GST portal mails from every mailbox into Documents › Jarvis › accounts › GST 2026-12.csv (GSTIN, taxable value, CGST/SGST/IGST, total; dollar bills apart), PDFs saved beside it, only new bills added; 'how much GST did I pay last month?'; Settings › Bills & GST. Reads only.
- 14 Dec: #26 Sales lead finder (PR #92, v0.6.33). 'Find 10 leads for dentists in Hyderabad' asks Astra Intelligence through its leads link (Settings › Leads, key on the PC) or reads an exported file; new ones only (L1, L2 …); 'follow up with L2' puts it on the WhatsApp follow-ups (asks before sending); a WhatsApp or mail from a contacted lead marks it replied. Also: the brain waits out a short Groq per-minute limit once.
- 15 Dec: #27 Coder in your own projects (PR #93, v0.6.34). 'In the astraconnect project, add a dark mode switch': after his OK, Claude Code changes a separate copy on a new branch (Documents › Jarvis › code; his own folder untouched), his tests run, kept as W1; 'show me the changes' opens VS Code; 'open the pull request' pushes with his GitHub account and opens the PR (asks first); 'throw that change away' (asks first). Settings › Projects. Also: the live checks wait out Groq's per-minute limit once.
- 15 Dec: #28 Project manager (PR #94, v0.6.35). 'Add a task for Acme: send the quote by Friday' (T1, T2 …); 'what's due this week', 'anything late', 'T3 is done', 'move T3 to Monday'; late and due-today said once a day or in the briefing; 'weekly status' writes a page per week in Documents › Jarvis › status (per client: done, open, late, next week), by itself every Friday from 4 PM. Settings › Tasks.
- 16 Dec: #29 Customer support agent (PR #95, v0.6.36). Settings › Support holds his notes (prices, hours, services; or 'for clients: …'). A client question on WhatsApp or mail gets S1, S2 … with an answer drafted in his style from the notes, on a card; refunds, discounts, complaints, cancelling, payments, quotes, legal, urgent and anything not in the notes are handed to him; family, friends and codes left alone. 'Send S1' / 'send the answers' / Send ask first and reply the way it came.
- 16 Dec: #30 Copywriter (PR #96, v0.6.37). Posts, ad copy, brochures, website text, captions, taglines, marketing emails, reel scripts in his style, only from his facts (missing ones as [price]); saved as P1, P2 … in Documents › Jarvis › copy and on the clipboard; 'make P1 shorter', 'P1 in Telugu'; 'post P1 on Facebook' asks first. Settings › Copywriter. (Windows check needed one re-run: Groq's free per-minute limit in the live check.)
- 17 Dec: #31 Designer's helper (PR #97, v0.6.38). 'Make an Instagram post image for our Diwali offer', YouTube thumbnails, story/WhatsApp status, Facebook/LinkedIn/YouTube/X banners and covers, website banners, A4 posters at the exact sizes; drawn on the PC in his brand colours and logo (Settings › Designer), his own photo behind it with 'with D2'; words only from his facts; G1, G2 … in Documents › Jarvis › designs and on the clipboard; 'make G1 blue', 'G1 as a story'. Nothing is posted.
- 17 Dec: #32 Data analyst (PR #98, v0.6.39). 'Open my sales sheet' (Excel/CSV by name, D2, the GST sheet, a Google Sheet shared by link, or Settings › Data), then 'total sales by client', 'which month was best', 'how many are unpaid', 'give me an overview': Jarvis does the sums from every row (the brain only plans the question). 'Chart sales by month' saves C1 in Documents › Jarvis › charts and opens it. Reads only. Also: the Windows screen test now has 8 minutes (GitHub's machine is sometimes slow).
- 24 Dec: Voice test with Vijay (v0.6.63; includes #117 and #118). Hearing: he could start deaf (settings sent before the overlay listened), went deaf after 12 quiet seconds (a dropped recorder spoiled the next clip), and with music on; all fixed, plus he checks every 5 s that he is still listening and never stays stuck. Answers from the web and the weather are said; no more J1/J2; 'cancel that'; Save As checked on the disk; reminders survive a restart and are spoken; file names said in full; volume to a percentage; 'learn my face' / 'do you recognise me'; feelings and humour. On the free brains he often said "Reminder set" with no action behind it (12 of 47 requests): earlier turns now keep their actions, a promise without an action is asked for once more, and if none comes he says nothing happened.
- 24 Dec: Works on his own (v0.6.64). His order is enough, no "shall I?" (src/ordered.js; money, passwords, PC-changing commands and steps he didn't order still ask). "Wait" holds, "go on" continues (src/hold.js). He says how he'll do it, does it, ends with a summary. Long tasks: up to 60 steps, wait out brain limits, go on after a restart or update. Questions and results go to his phone (Telegram) when he's away; the PC stays awake meanwhile. ask_ai gives a part to Claude, ChatGPT (Codex) or Gemini; code_new starts a project and changes build on each other. A mood that lasts and has reasons (src/mood.js).
- 24 Dec: He remembers everything (v0.6.64). Every conversation is kept on the PC, encrypted, never trimmed (src/life.js), and comes back by subject or day by itself; a diary line per day; facts no longer drop off after 60; "forget what I said about …" wipes it. For his grandchildren (src/legacy.js): "ask me about my life", stories in his own words and voice as a page in Documents › Jarvis › My life, and a copy of the whole memory locked with a family password that opens in any browser without Jarvis, with a second place (USB, cloud folder) and a way to bring it back on a new PC.
- 26 Dec: From his own log (v0.6.65). He answers from what is really saved about voice and face instead of denying it; "add my voice"; one sentence recorded twice runs once; Azure sign-in goes through the browser, is proved before "Done", and "Connected" means a working sign-in; "how many Azure credits are left?".
- 27 Dec: One brain (v0.6.68). The brain chosen in Settings does everything; nothing stands in. Hermes removed: messages are sent in the app itself, reminders repeat, recall does the memory. Talk about Jarvis, or to another assistant, is no longer an order.
- 28 Dec: Quicker ear (v0.6.70): waits 1.2 s after he stops instead of 1.8, 1.0 s when he cuts in; his face listens and thinks at once. A voice with a key (Sarvam, ElevenLabs, OpenAI) speaks only when he picked it.
- 27 Dec: Backup brains (v0.6.69): the brain he picks goes first; Claude, ChatGPT, Groq and OpenRouter step in when it fails (src/backup.js) and he is told once. ChatGPT stays awake (src/codexlive.js). Free natural voice on the PC (src/localvoice.js), others take over. All model versions, picked by voice. Orders for later are really done ("send Shiva … tomorrow at 9"). Messages: important first, marketing left out.
- 27 Dec: Stays in the talk (v0.6.69). Once called he keeps talking without his name until bye or 3 quiet minutes (1 while Claude is on the line). His name alone is answered "Yes, sir?"; a weak match of his voice is enough inside a talk, though risky steps then still ask. "T O M" and "TOM" both found in WhatsApp.
