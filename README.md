# Jarvis for Windows

No dashboard. A small 3D face sits on your screen, above every window, in a round badge. It turns its head and eyes to follow your cursor, blinks, moves its mouth when Jarvis speaks, and changes expression with what it's doing. You talk, it talks back, looks when you ask, and does the work in your real apps. Cards float up only when there is something to show or something that needs your OK, then fade away.

It runs as a normal Windows app: Start menu, desktop icon, tray icon, starts with Windows, no black cmd window. It updates itself from GitHub.

## Install

1. Open **github.com/VijayAstranovain/jarvis › Releases** and download **Jarvis-Setup-x.y.z.exe**.
2. Run it. Jarvis installs, starts, and adds itself to the Start menu and Windows startup.
   Windows SmartScreen may warn "unrecognised app" because the installer isn't code-signed yet. Click **More info › Run anyway**.
3. The first time, Jarvis asks to **connect its brain**. Click **Connect now**: a window installs Claude Code and you sign in with your Claude account. Type `/exit` when it's done.
4. Allow the microphone (and the camera, if Windows asks) when prompted.

Quit or restart it from the tray icon (bottom right, near the clock).

## The face

- **Drag it anywhere.** It stays where you leave it, even after a restart. Cards and the panel open beside it.
- **Click it** to open or close the panel: Talk, Type, Notes, Look, Sleep.
- **Nothing else on screen.** By default you see only the face. No transcript, no chat history, no step lists: he just does it and tells you what was done. A card appears only when he needs your OK, for reminders and messages, and when the microphone has a problem. To see the conversation, turn on Settings › Voice › *Show conversation* (what you said, his replies and his steps then appear beside the face and in the panel). On a call, where he can't speak, his replies show as cards anyway.
- **It falls asleep** after 45 seconds of nothing: eyes closed, dimmed, smaller, out of your way. Say "Jarvis", clap, press Ctrl+Space or hover it to wake it. You can also say *"Jarvis, go to sleep"*.
- Its moods, shown by the face and the ring colour: **blue** ready, **red-orange** listening (eyes open, brows up), **purple** thinking (looks up and away), **amber** working, talking mouth when speaking, a smile when a job is done, a worried look when it needs your OK, a **green ring** when looking through the camera, and a **red ring** while taking meeting notes.
- The face is a real-time 3D head (the "Face Cap" model by Bannaflak, from the three.js examples) in a clay finish, drawn by your graphics card. If a PC can't do 3D, Jarvis falls back to a simple drawn face.

## Watch for me: he looks at you

With **Watch for me** on (tray menu, or `"presence": true`), Jarvis uses your webcam to:

- **look at you**: his head and eyes follow your face as you move around (your mouse still takes over whenever you use it)
- **wake up when you sit down**, and greet you if you've been away more than 10 minutes (`"greetOnReturn"`). He stays quiet on calls.
- **doze off when you leave**: about a minute after your face is gone

Everything happens on this PC. Video is never sent anywhere or saved. A **green dot** on his badge means the camera is on. It uses the face detector built into Windows; on a PC without one he follows movement instead, and waits longer before deciding you've left. Turn it off from the tray, or with `"camera": false` to disable the camera completely.

## Security testing, only where you're allowed

The scans run inside a **Kali Linux container** (full headless tool set) on your own server, reached only over your private Tailscale network. Jarvis never runs tools on your PC: it asks the scanner, which re-checks the authorization gate itself before running anything, runs the tool as a background job with strict CPU and memory limits, and returns parsed findings. Connect it in Settings › Security (the scanner's address and key).

Jarvis can run real security scans (nmap, Nuclei, OWASP ZAP — all free and open-source), but every scan goes through one gate first: **is this target authorized?** Nothing runs unless the answer is yes. A target becomes authorized in exactly three ways:

- **Your own assets** — every target must be one of the domains and servers you list in Settings › Cyber guard. If it isn't yours, Jarvis won't treat it as yours.
- **A client job** — needs a written-authorization record (who authorized it, contact, the signed document, the date) before any scan, and exploit-level steps only if the authorization grants them.
- **A practice lab** — only private machines on your own network (10.x, 192.168.x, `*.lab`…). No public address is ever a lab target, so this mode can never reach the open internet.

Every decision — allowed or refused — is written to an audit log. Out-of-scope targets are refused with a plain reason. The scans themselves run on an authorized scanner (your cloud brain or a Kali container), never from this PC. This is the honest version of a security agent: strong, auditable, and scoped to what you're permitted to test.

## Video chat: he sees you like a colleague

Say **"Jarvis, video chat"**. The camera turns on in a small tile and stays on while you talk (it ends when you say *"end the video chat"*).

- **He keeps looking, on this PC.** About once a second a free vision model (YOLOX-S from OpenCV Zoo, Apache-2.0, a 36 MB download the first time) sees who and what is in view: people, a cup, your phone, a book … 80 everyday things. With faces added, he knows it's you or Janu.
- **He speaks up only for what matters:** when someone else comes into view, or when you hold something up to the camera (*"That's a phone."*). Never while you or he are talking, on a call or taking notes. Turn it off in Settings › Privacy & calls › *Speak up in a video chat*.
- **His answers know what's in view**, so he talks like someone sitting beside you. For details (reading a page, colours, how you look) he takes one photo and looks properly, as before.
- Video never leaves the PC and is never saved. Only a photo you ask him to look at goes to his brain.

## Wake it

| How | What happens |
| --- | --- |
| Say **"Hey Jarvis"** (or just "Jarvis") | With a free Groq key, his name is heard in any accent, and **"Hey Jarvis, open camera, let's have a video call"** works in one go. Without a key, Windows' offline listener hears the name and he then listens for your request |
| **Clap twice** | Double clap within about half a second |
| **Ctrl + Space** | Works from any app |
| **Double-click the face** | He listens straight away. A single click opens the panel (Talk, Type, …) |

**How "Hey Jarvis" works with a Groq key** (Settings › General › *Accurate name detection*, on by default): short bits of speech near the PC are sent to Groq's Whisper to check for his name. Silence is never sent and nothing is kept. Say just "Hey Jarvis" and pause, and the next thing you say is the request, from its first word. Only approved voices (Settings › Who can talk) can call him. It stays inside Groq's free limits (about 12 checks a minute, 1,500 a day); if Groq stops answering or the day's limit is reached, Windows' offline listener takes over for ten minutes and then the accurate one is tried again. If you also gave him another name (Settings › General › His name), that name works the same way.

**Interrupt him by talking.** While Jarvis speaks, just start talking: he stops at once and listens, and your first words are kept. His own voice is filtered out (echo cancelling), and a clip that is only his own words is ignored. Coughs and claps don't count. It works best with a natural voice or headphones; with the Windows voice you need to speak a little louder than him. Turn it off in Settings › Voice › *Interrupt him by talking*. Saying **"stop"** still just stops him.

## Fast brain

Jarvis keeps one Claude Code session running in the background (on your own Claude sign-in), so there's no start-up wait for each command. It starts **speaking as soon as its answer is written**, while it finishes planning the actions. In tests, short commands start speaking in about 1 to 3 seconds.

- `"fastBrain": true` (default) and `"liveModel": "haiku"`, the quickest. Use `"sonnet"` for smarter but slower replies.
- If the fast session ever fails, Jarvis quietly falls back to the standard brain.
- **He speaks sentence by sentence.** The first sentence plays as soon as the brain has written it, and with a natural voice the next sentence's audio is made while the first one plays. After a cancelled or very long conversation a fresh fast session is started straight away, so it's warm before you speak.
- **Lag is measured.** Every reply writes a line to `jarvis.log` like `lag: hearing 600 ms, thinking to first word 900 ms, you stopped to first word 1500 ms`. Anything over 1.5 s is marked `(slow)`.

## Introduce people: "Jarvis, my wife Janu is here"

- Say **"Jarvis, my wife Janu is here"**, *"this is my friend Ravi"* or *"meet my colleague Suresh"*. He remembers the person (Settings › Memory › *People he knows*).
- **He learns her voice right then**: he asks her three short questions (*"tell me how your day is going"*…) and learns her voice from the answers. Then: *"Got it, Janu. I'll know your voice from now on."* From then on she can talk to him and he calls her by name. If you answer for her, he asks her to answer; say "stop" to cancel.
- Next time just say **"Jarvis, Janu is here"** (or *"my wife is here"*): *"Hello Janu, good to see you."*
- Only your own voice can introduce someone. People you introduce can ask everyday things, but anything risky still waits for your own yes.
- Learning a voice needs your own voice added first (Settings › Who can talk) and a Groq or OpenAI key for hearing. Without them he still remembers the person.
- **Forget** someone in Settings › Memory: the person, the line about them and their voice are removed. Voices stay on this PC, encrypted.

## Calendar: what's on, a warning before meetings, and a morning briefing

- **Connect it once:** Settings › Calendar. In Google Calendar open Settings › your calendar › Integrate calendar, copy the **Secret address in iCal format** and paste it there. It stays on this PC (never shown again) and is read every 10 minutes. Press **Test** to check it.
- *"What's on my calendar today?"*, *"any meetings tomorrow?"*, *"what's my schedule this week?"*: *"3 things today: Standup at 10 AM, Lunch with Ravi at 2 PM and Review at 4:30 PM."* Repeating, moved and skipped meetings are handled.
- **Before each meeting** (10 minutes by default, Settings › Calendar › Warn me before) a card pops up and he says *"In 10 minutes: Standup. Say join the call to join."* On a call he only shows the card.
- **Book:** *"Book a call with Ravi tomorrow at 3"* opens Google Calendar with the event filled in. You press **Save**, and Google asks you before sending any invite.
- **Morning briefing:** once a day after 8:30 (your choice) and before noon, the first time he sees you, he tells you your day, plus your reminders. Say *"brief me"* any time. Turn it off in Settings › Calendar.

## Follow-ups on WhatsApp: "Jarvis, follow up with Ravi on Friday about the quote"

- **Put someone on the list**: *"follow up with Ravi on Friday about the quote"*, *"remind me to follow up with Suresh tomorrow about the site visit"*, or add them (with their WhatsApp number) in Settings › **Follow-ups**. The list stays on this PC.
- **When it's due** he tells you once that day (a card and one line, or in your morning briefing): *"2 follow-ups due: Ravi about the quote and Suresh about the site visit."* Ask *"any follow-ups today?"* any time.
- *"Send the follow-ups"*: he writes a short, polite message for each (*"Hi Ravi, just following up on the quote…"*) and **shows and reads each one for your OK**. Or say exactly what to send: *"follow up with Ravi saying the revised quote is in your mail"*.
- He sends it in WhatsApp himself.
- No reply? He brings it up again after 3 days, at most 3 times (both in Settings › Follow-ups). A WhatsApp from them, or *"Ravi replied"* / tapping **Done**, takes them off the list.

## Home devices: "Jarvis, what devices are on my Wi-Fi?"

- He looks around your own home Wi-Fi only: devices that announce themselves (TVs, Chromecasts, printers), a tiny hello to each address so Windows learns who is there, and Windows' own list of neighbours. No passwords tried, no port scans, nothing changed.
- You hear what he found (*"a router, a TV, two smart plugs and four phones"*). Settings › **Home devices** lists each one with its address, brand and model, and how to connect it: through Home Assistant (a **Connect** button opens the right page), or the brand's own app login once (Smart Life, Mi Home, LG ThinQ, SmartThings).

## Cyber guard: "Jarvis, run a security check"

- He watches only your own things: this PC (virus protection, virus definitions, firewall, Windows updates, failed sign-ins), the domains you list (certificate and domain expiry, plus Hostinger renewals), the servers you list (risky doors like databases or Remote Desktop open to the whole internet), and your email addresses in known data leaks (with your own Have I Been Pwned key).
- Once a day, quietly; you hear about it only when something is urgent. *"Is my PC secure?"*, *"check my domains"*, *"have my passwords leaked?"* any time.
- He fixes only after your OK: update virus definitions, run a quick scan, or open Windows Update or the firewall settings for you. Settings › **Cyber guard** has Check now and a Fix button next to what he found.

## Home security, alerts and scenes (through Home Assistant)

- **Cameras:** *"show the front door camera"* opens a still from it on the PC; *"who is at the door?"* also says who he sees. Locks and alarms: *"lock the front door"* always asks first.
- **Alerts:** a door or window opening at night, gas, smoke, carbon monoxide or a water leak, the doorbell, and the water tank running low: a card and a spoken line right away (danger always out loud). Settings › **Scenes & alerts**.
- **Scenes:** *"good night"*, *"I'm home"*, *"I'm leaving"* run your Home Assistant scene of that name, or the steps you write in Settings › Scenes (*good night: living room lights off, bedroom fan on, lock front door*). Each step is an ordinary home action, so a lock in a scene still asks first.

## Website security check: "Jarvis, check the security of acme.in"

- He looks at the website only the way any visitor's browser does: its security certificate (and when it expires), whether http:// moves to https://, the security settings the site sends, software versions it shows (WordPress and plugins), unencrypted images and forms, and the domain's public email records (SPF, DMARC). He never logs in, guesses pages or passwords, or scans anything.
- You hear a grade and the main fixes. A polite one-page report, with a simple fix for each point, is saved in Documents › Jarvis › audits, ready to send to the owner as an offer. Put your name and company on it in Settings › General.
## Copywriter: "Jarvis, write an Instagram post about our Diwali offer: 20% off website design"

- **Posts** (Instagram, Facebook, LinkedIn, X), **ad copy** (headlines and descriptions that fit Google and Facebook), **brochure text**, **website text** (with SEO title and meta description), **captions**, **taglines**, **marketing emails** and **reel scripts**. By voice or in **Settings › Copywriter**.
- Written **the way you write** (Settings › Like me) and **only from your facts**: what you say, plus your Support notes (prices, services, hours). Anything missing comes back as *[price]* or *[phone]* for you to fill in; nothing is invented.
- Each piece gets a number (P1, P2 …), is saved in Documents › Jarvis › copy and put on your clipboard. *"Make P1 shorter"*, *"P1 in Telugu"*, *"more formal"* writes a new version.
- *"Post P1 on Facebook"* goes through your Facebook Page connection and asks first. Nothing is posted by itself.

## Hiring: "Jarvis, we're hiring an SEO executive: must know Ahrefs and Google Analytics, 2 years" … "screen the CVs"

- **Roles** by voice or in **Settings › Hiring**: must-have skills, nice-to-haves and years of experience.
- Put CVs (PDF, Word .docx or text) in **Documents › Jarvis › hiring › CVs**; CV and resume files in Downloads are read too. *"Screen the CVs"* reads each one on your PC, picks out name, email, phone and years, and scores it 0–100 from the role's skills (matched word for word, so the same CV always gets the same score). Each candidate gets a number (H1, H2 …), best first, with what they're missing and one line on their fit.
- **Fair by design:** only skills, experience and work history count. Age, gender, religion, caste, family, photo and address are never used or mentioned.
- *"Book an interview with H2 on Monday at 11"* fills in a Google Calendar event with them as guest; you press Save, and Google asks before inviting them.
- *"Offer letter for H2, 4.2 lakh a year, joining 5 January"* writes a Word letter in Documents › Jarvis › hiring › offers and opens it. Anything you didn't say is left as [notice period] to fill in. *"Shortlist H1"*, *"reject H3"*. **Nothing is sent to candidates.** Scanned-picture CVs can't be read; he says so.

## Data analyst: "Jarvis, open my sales sheet" … "which month was best?"

- Opens **your Excel (.xlsx) and CSV sheets**: by name (*"open my sales sheet"*, the newest one with that name in your folders), a file the file clerk found (*"analyse D2"*), *"look at the GST sheet"*, a **Google Sheet** shared with "anyone with the link", or **Settings › Data › Choose a file**. Title rows and Total rows are skipped; dates and ₹1,20,000-style amounts are understood.
- Ask in plain words: *"total sales by client"*, *"which month was best"*, *"how many orders are unpaid"*, *"average order value in November"*, *"give me an overview"*. The numbers are **worked out by Jarvis from every row** of the sheet; the brain only works out what you are asking. If the sheet can't answer it, he says so.
- *"Chart sales by month"*, *"a pie chart of sales by client"*: the chart opens and is saved as a picture in Documents › Jarvis › charts (C1, C2 …).
- **Reads only.** Your files are never changed.

## Designer: "Jarvis, make an Instagram post image for our Diwali offer: 20% off website design"

- **Social images** (Instagram square and portrait, stories and WhatsApp status, Facebook and LinkedIn posts), **YouTube thumbnails**, **banners and covers** (Facebook, LinkedIn, YouTube channel, X, website) and **A4 posters**, each at the exact size that place wants. By voice or in **Settings › Designer**.
- Drawn on this PC in **your brand colours** with **your logo** (Settings › Designer). Say *"with D2"* to put your own photo (one the file clerk found) behind the words.
- The words come **only from your facts**: what you say, plus your Support notes. Anything missing shows as *[price]* or *[phone]*: say what goes there and he redraws it.
- Each image gets a number (G1, G2 …), is saved in Documents › Jarvis › designs and put on your clipboard, ready to paste. *"Make G1 blue"*, *"bigger headline on G1"*, *"G1 as a story"* makes a new version. Nothing is posted by itself.

## Client questions: "Jarvis, answer my client messages"

- **Your notes** in **Settings › Support**: services, prices, hours, address, how to pay, delivery times. Or say *"for clients: we're closed on Sundays"*. Answers come only from these notes; nothing is made up.
- **As a WhatsApp or mail message comes in** (or when you say *"answer my client messages"*), each client question gets a number (S1, S2 …). If your notes cover it, an answer is drafted in your style and a card shows it. Family, friends and codes are left alone.
- **Hard ones come to you**: refunds, discounts, complaints, cancelling, payments, quotes, anything legal or urgent, and anything not in your notes. Add your own words under *Always hand these to me*.
- *"Send S1"*, *"send the answers"*, or tap **Send** on the page: it asks first, then goes back the way the message came (in WhatsApp or a ready draft, mail as a reply). *"I'll handle S2"* takes one off the list.

## No settings page: "Jarvis, connect my calendar"

- **He connects things himself.** He opens the exact page; you copy one thing there; he takes it the moment it is copied, checks it, wipes it from the clipboard and tells you it works. Calendar, mail, phone (Telegram), GitHub, Hostinger, Groq, OpenRouter. He looks at the clipboard only while he waits for that one thing.
- **YouTube needs no key any more:** *"my channel is FinHack"*. He reads its public list of newest videos and views.
- **If something isn't connected when you need it**, he starts connecting it there and then.
- **Every setting by voice:** *"call me boss"*, *"use a female voice"*, *"have my mail ready at six thirty"*, *"turn off the camera"*. The four that protect you ask for one yes before they are turned off.
- After an update he finds your websites from your hosting himself and watches the ones that are open. *"What do you still need?"* tells what is missing.
- Still on the page for now: Home Assistant, Facebook, the leads link and the security scanner.

## Your mail, ready at six: "Jarvis, what came in overnight?"

- Every morning at 06:00 (*"have my mail ready at six thirty"*) he reads what came into your connected mailboxes since the last time, decides what needs you, and writes the replies he can into that mailbox's own **Drafts** folder, so you see them on your phone too.
- When you sit down he gives a short report: how many came, who needs you, what he wrote, and what he has to ask you. If the PC was off or asleep at six, he does it as soon as it wakes, until noon.
- **Nothing is sent by itself.** *"Send the replies"*, *"send the reply to Ravi"*: he reads you each one first, then sends it. If you already sent or deleted the draft on your phone, he leaves it.
- Newsletters and no-reply senders never get an answer. A mail that looks like a trick is pointed out and left alone. He never invents a price or a date.

## He notices by himself: "Jarvis, what needs me?"

- Every few minutes he looks at who is still waiting for your answer on WhatsApp, follow-ups that are due, leads that answered you, your websites, and your new YouTube videos. He decides what matters, prepares it, and comes to you with it: *"Ravi has been waiting for the quote. I've written: … Shall I send it?"* Your yes sends exactly those words, once.
- He never sends, posts, pays or deletes anything here without your yes. A price or date he doesn't know, he asks you; he doesn't invent it.
- At most one small thing every half hour and eight a day; nothing at night. A website going down is told at once.
- A video counts as taking off when it has twice the views your older videos usually get (he needs five older ones to know your normal).
- *"Stop telling me about Ravi"*, *"stop bringing up follow-ups"*, *"keep an eye on example.com"*, *"stop bringing things up yourself"*.
- He sees only what comes in on this PC. If you answered from your phone, he can't know; say no and he drops it.

## Tasks across clients: "Jarvis, add a task for Acme: send the revised quote by Friday"

- **Add by voice** (*"add a task for Sri Homes to send the site visit report on 22 December"*, *"add a task to renew the domain by end of month"*) or in **Settings › Tasks**. Each gets a number (T1, T2 …). Deadlines can be a day, a date (20 December, 20/12) or *end of week / end of month*.
- *"What's due this week?"*, *"anything late?"*, *"what are my tasks for Acme?"*: short spoken answers, late ones first. *"T3 is done"*, *"move T3 to Monday"*.
- **Once a day** (or in your morning briefing) he tells you what is late and what is due today.
- **Weekly status**: *"weekly status"* (or the button in Settings › Tasks) writes a page in Documents › Jarvis › status with, for each client, what got done this week, what is open, what is late and what is due next week, and says it in two sentences. Every Friday afternoon it is written by itself. Nothing is sent to anyone; the list stays on your PC.

## Your own code: "Jarvis, in the astraconnect project, add a dark mode switch"

- **He knows your projects**: every folder with Git in it under your usual code places (source\repos, Projects, code, Documents\GitHub, Desktop) and any folder you add in **Settings › Projects**. *"What projects do I have?"*
- **Ask for a change** by voice or in Settings › Projects. After your OK, Claude Code makes it in **a separate copy on a new branch** (Documents › Jarvis › code), so your own folder, the branch you're on and anything you haven't saved are never touched. Then he runs the project's own tests and tells you: *"W1 is ready in astraconnect: changed 3 files, and its tests pass."*
- *"Show me the changes"* opens the copy in VS Code. *"Open the pull request"* sends it to GitHub with your own GitHub account (Settings › GitHub) and opens it in your browser; it always asks first and says whether the tests passed. *"Throw that change away"* removes the copy (also asks first).
- Claude Code may edit files and run the project's own tools (npm, Python …) in the copy, but never git, and never your secrets. Your GitHub key is only used for that one push and is never saved in the project.

## Sales leads: "Jarvis, find 10 leads for dentists in Hyderabad"

- **From Astra Intelligence.** He asks its Lead Finder through the leads link you add in **Settings › Leads** (with its key, kept on your PC) and puts only the new ones on your list as L1, L2 … No link yet? Export the leads from the Lead Finder into Downloads and say *"import the leads I downloaded"* (CSV or JSON).
- **Never twice**: the same phone, email, website or name in the same city is one lead.
- **"Follow up with L2"** puts the lead on your WhatsApp follow-ups; *"send the follow-ups"* shows each message for your OK, as always.
- **Replies are tracked**: a WhatsApp or mail notification from a lead you contacted marks it *replied* and a card tells you. *"How are my leads?"* says how many are new, contacted and replied, and who is waiting for you. *"Acme signed"* or *"L4 is not interested"* marks it won or lost.

## Bills and GST: "Jarvis, put this month's invoices in the sheet"

- **One sheet per month.** He reads your bill, invoice, receipt and GST portal mails from every connected mailbox and writes them into *Documents › Jarvis › accounts › GST 2026-12.csv* (opens in Excel): date, who it's from, invoice number, GSTIN, taxable value, CGST, SGST, IGST, GST total and total, with a rupee total at the bottom. Dollar bills (Stripe, Google, Anthropic…) are marked USD and kept apart.
- **PDFs saved beside it**, in a folder for the month, named by date and company. When the amount is only inside the PDF, he says so.
- **Run it again any time**: only new bills are added; the same invoice reaching two mailboxes is counted once. Close the sheet in Excel first.
- **"How much GST did I pay last month?"** answers from the sheet. *"Open the GST sheet"* opens it.
- **Settings › Bills & GST** has This month / Last month buttons and every month's totals.
- He only reads (nothing is marked read, paid or filed). The sheets stay on your PC; you send them to your accountant.

## Like me: Jarvis thinks, writes and decides the way you do

- **Writes like you:** say *"Jarvis, learn how I write"*. He reads your own sent mail (from the mailboxes in Accounts) and anything you paste in Settings › **Like me**, and writes a short style profile. Every draft, email, reply, follow-up and post is then written the way you write. You can read and change the profile there.
- **Knows you:** write who you are and what matters in Settings › Like me (your work, your products, the people who matter, your hours), or just tell him (*"remember I never take calls before 10"*).
- **Decides like you:** each time you tap Allow or Skip he remembers it. Next time something similar comes up, the card says *"You said yes the last 3 times"*, so most decisions take one tap. He still waits for your answer. **Forget my choices** clears them.
- **Thinks ahead:** the morning briefing ends with what you would most likely start with.
- Everything stays on this PC. With other people (calls, meetings) he always says he is your assistant.

## Files: "Jarvis, find my GST invoice from last week"

- **Find**: *"find my GST invoice from last week"*, *"where's the PDF I downloaded yesterday?"*, *"what did I download today?"*. He looks in your Downloads, Desktop, Documents, Pictures, Videos, Music and OneDrive (add more in Settings › **Files**), newest first, and calls them D1, D2 …
- **Open**: *"open the first one"*, *"show D2 in the folder"*. Installers are only shown, never run.
- **Rename and move**: *"rename it to March GST invoice"* (it stays a PDF), *"move it to Invoices"*. Nothing is ever overwritten: a clash becomes *"… (2)"*.
- **Sort**: *"sort my downloads"* (or *"tidy up the desktop by month"*). The card shows what will move (*"Sort 14 files in Downloads: 6 to PDFs, 5 to Images …"*) and waits for your OK. Half-finished downloads, shortcuts and anything from the last two minutes stay put.
- **Undo**: *"undo that"*, or **Undo** next to each change in Settings › Files.
- **Delete** only when you say so, only to the Recycle Bin, and only after your OK. He never touches system folders, app data or hidden files.

## Working in any app: "Jarvis, in Notepad, type the meeting points"

- Say what to get done and in which app: *"in Excel, add a total row"*, *"open Windows Settings and turn on night light"*, *"in Tally, set the GST rate to 18"*. With no app named he works in the window in front.
- He reads the window the way Windows describes it to screen readers (its buttons, boxes and menus), and looks at the screen when an app shows nothing. One step at a time; each step is shown and **waits for your OK** (tap or say yes). Say no and he stops right there.
- In Settings › Privacy you can let simple steps go ahead; anything that saves, sends, deletes, pays or closes always asks.
- He never types passwords (you type them yourself, then tap Done), and never touches his own windows or Windows security prompts.

## Social media: "Jarvis, how is my YouTube doing?"

- **Connect once** in Settings › **Social**: your YouTube channel (its @handle) with a free YouTube key, and your Facebook Page ID with a Page token. Both stay on this PC, never shown again. Press **Test**.
- *"How is my YouTube doing?"*, *"Facebook page stats"*, *"how are my socials?"*: *"YouTube: 1,240 subscribers, and 3 comments waiting for an answer. Your latest video, Plots in Shadnagar, has 820 views."*
- *"Any comments to answer?"*: who said what, briefly. Then *"reply to Kiran saying yes, it's DTCP approved"*. On Facebook the reply is posted as your Page; on YouTube the comment opens with your reply copied, and you press Reply.
- *"Schedule a Facebook post for Sunday 6 PM: site visit this weekend, everyone welcome"*: posted or scheduled on your Page (Facebook allows 10 minutes to 30 days ahead).
- **Every reply and post waits for your OK**: a card with the exact words, read out; say yes or tap Allow.
- **Content calendar** (kept on this PC): *"plan a YouTube short for Monday about plot sizes"*, *"what's on my content calendar this week?"* Posts he schedules are added to it, and today's plan is in your morning briefing.

## Work inside websites: "Jarvis, on irctc.co.in check my booking"

- Ask for something that happens **inside** a website: *"go to amazon.in and find the cheapest 1 kg Tata tea"*, *"fill the contact form on astranova.in with my details"*, *"check my order status on Flipkart"*.
- Jarvis opens his own **Jarvis browser** window and works in it step by step: reads the page, types, picks options, clicks through. A strip at the bottom of the page shows what he's doing right now.
- **He never types passwords or codes.** When a site needs you to sign in he asks you to do it yourself and tap Done. The window remembers your sign-ins (kept on this PC only), so it's once per site.
- **Anything that sends, pays, posts, books or deletes waits for your OK**: a card with what he's about to press and what he has done so far. Say yes or tap Allow; say no and he stops with the page left open for you.
- At most 15 steps per request; then he stops and leaves the page open. Websites get no camera, microphone, location or notifications from this window.

## Short answers, and he always tells you what happened

- **Answers come first, in plain words**: the fact, the number, the name. One or two sentences. No "Certainly, sir!", no "Let me know if you need anything else", no lists or symbols read out.
- **After every task he says what was done**: *"Chrome is open."*, *"I'll remind you in 10 minutes."*, *"The WhatsApp message is ready; press send."* Several at once: *"Both done."*
- **When something fails he says so, and why, in plain words**: *"I couldn't open Photoshop: it isn't installed or I couldn't find it."*, *"I couldn't check your mail: the sign-in was refused; check it in Settings."* If you said no to an OK card: *"Okay, I left that."*
- Volume, sleep and lock say nothing: you can see or hear that they worked.

## A natural voice (English, Telugu, Hindi)

Out of the box Jarvis uses the Windows voice. Add one key to config.json for a natural one. **His mouth then moves to the real voice.**

| `"voiceProvider"` | Sounds like | Key |
| --- | --- | --- |
| `"sarvam"` | Indian voices: English, **Telugu, Hindi** and mixed. Picks the language from what he says | `"sarvamApiKey"` from dashboard.sarvam.ai. Voice: `"sarvamSpeaker"` (default `shubh`) |
| `"elevenlabs"` | Very natural English. Default voice "George", a calm British butler | `"elevenlabsApiKey"`; pick another with `"elevenlabsVoiceId"` |
| `"openai"` | Natural English (`"openaiVoice"`, default `onyx`) | `"openaiApiKey"`, the same key used for hearing |
| `"auto"` (default) | Uses the first of Sarvam or ElevenLabs you've added a key for, otherwise Windows | |

**Male or female:** Settings › Voice › *Male or female voice* works for every voice, including the free Windows one (George or David for male; Hazel, Heera or Zira for female). The speaker lists only show voices of that gender. **Preview** says one line and tells you which voice actually played (or why the natural voice failed).

These voice services charge per use. If a voice call fails, Jarvis falls back to the Windows voice for that sentence.

## Microphone

Settings › Hearing › **Listen with** lists every microphone on the PC (the laptop's built-in one is marked *built-in*). Pick one and press **Test**: the bar moves while you talk. If the chosen microphone can't be opened, Jarvis tries Windows default and then the others. When he can't hear at all he says why (Windows privacy switch off, no microphone, or busy in another app), with a link to the right Windows setting.

The free Windows recognizer (used without a Groq or OpenAI key, and for the "Jarvis" wake word) always listens with Windows' default microphone: set that under **Sound settings**.

## Hearing: English stays English

With a Groq or OpenAI key, Jarvis hears you with Whisper. On **Auto** (Settings › Hearing › Language you speak) each sentence's language is detected and checked: if English comes back in Hindi or Urdu script, as some other language, or in mixed scripts, Jarvis hears that clip again in the language you used last. Telugu and Hindi stay in their own script. Nothing is ever translated. Pick a fixed language there to skip the check.

## Messages: he tells you what came in, and replies for you

When a WhatsApp, Teams, Outlook, Mail, Gmail or Telegram notification pops up on the PC, Jarvis shows it as a card and says it briefly (*"WhatsApp from Janu: are you coming home?"*), then listens a few seconds in case you want to answer.

- *"Reply saying I'm on my way"*, *"reply to Ravi: call me at five"*, *"what came in?"*
- **Nothing is sent without your OK.** The reply is shown on a *Needs your OK* card and read out; say yes or tap Allow.
- WhatsApp replies are sent in WhatsApp itself. Mail replies go from your mailbox in Accounts. Other apps: Jarvis opens the app with the reply on the clipboard.
- Settings › **Notifications**: turn it off, keep it to cards only, or choose the apps (type "all" for every app). He stays quiet on calls and in meetings.
- Windows may ask once to let Jarvis read notifications (Settings › Privacy & security › Notifications). If it's blocked, Jarvis says so.

## Meeting mode: silent notes on any call

Say **"Jarvis, take notes"**. When Jarvis notices a WhatsApp, Teams, Zoom, Meet or Phone Link call, it also offers to start notes itself.

- **Jarvis goes silent.** It listens to everyone and shows a small *Taking notes* pill with a live line and a timer. No voice replies; answers appear as cards.
- **It knows who's who.** Your microphone is "You". The other people, heard through your speakers, are "Call".
- **Only you can command it, and only when you start a sentence with "Jarvis"**, like *"…so we agree on Friday. Jarvis, highlight that."* Things said by people on the call are never treated as commands.
- **When it isn't sure, it asks quietly** with a *Were you talking to me?* card. That covers "Jarvis" said mid-sentence, a request that sounds meant for someone else, or call audio leaking into your mic.
- Mid-meeting you can ask *"Jarvis, what did they say about the price?"* and the answer comes as a card.
- Say **"Jarvis, stop notes"**, or click *Stop and write notes*. Notes with a summary, decisions, action items, open questions and the full transcript are saved to `Documents\Jarvis\meetings` and opened. If Jarvis started notes because of a call, it stops them when the call ends.

**For the full version, add a free Groq key** (`"groqApiKey"`, from console.groq.com). Without it, meeting notes are basic: your microphone only, English only, through Windows dictation. With it, Jarvis hears both sides and understands Telugu, Hindi and mixed speech.

Even when you're not taking notes, Jarvis stays quiet while you're on a call (`"quietOnCalls"`). It replies with cards, and claps are ignored.

## Vision: "Jarvis, look"

- *"Jarvis, what am I holding?"*, *"read this document"*, *"how do I look?"*: takes **one** webcam photo and answers.
- *"Jarvis, what's on my screen?"*, *"who's on this call?"*, *"summarise this page"*: reads your screen.
- **The camera is only on for that one photo.** A green ring and a *Camera on* card show while it's on, then a *What I saw* card shows the exact photo. Nothing is stored. Turn the camera off completely with `"camera": false`.

## The brain: use what you already pay for

Tray › **Settings (config.json)**, then tray › **Reload settings**.

| `"brain"` | Uses | Needs |
| --- | --- | --- |
| `"claude-code"` (default) | Your Claude Pro/Max plan | Tray › Connect brain |
| `"codex"` | Your ChatGPT plan | Codex CLI installed and signed in |
| `"api"` | Pay per use | `"anthropicApiKey"` filled in |

## Accounts: all your mail, GitHub, Azure and hosting in one place

Tray › **Settings…** has everything: hearing, voice, brain, privacy, radar, memory, and your accounts. Tray › **Accounts…** (or say "Jarvis, open accounts").

- **Mail.** Gmail, Google Workspace and Zoho Mail. Each mailbox needs an **app password** (Gmail: turn on 2-Step Verification, then myaccount.google.com/apppasswords. Zoho: turn on IMAP in Mail settings, then create an app password in Security). For many mailboxes use **Bulk import**: one line each, `email, app-password` (optional `, provider, name`). Every mailbox is tested and shows a green or amber light.
- **GitHub.** One token per account (the link in the window pre-ticks repo, notifications, read:org). Add as many accounts as you like.
- **Azure.** "Sign in to Azure" installs Microsoft's Azure CLI if needed and opens the sign-in; then "Choose subscriptions". No Azure password is stored by Jarvis.
- **Hosting.** A Hostinger API token from hPanel › Account › API.

Then just ask: *"Jarvis, anything important in my mail?"*, *"search mail for the GST invoice"*, *"reply to E2 saying I'll call tomorrow"*, *"send from sales to ravi@… "*, *"what's waiting for me on GitHub?"*, *"merge pull request 14 in astranova/site"*, *"is anything stopped on Azure?"*, *"restart the api web app"*, *"which domains expire soon?"*, *"restart my VPS"*.

Reading is instant. **Anything that changes something (send, reply, comment, merge, close, start, stop, restart) shows a Needs your OK card with the full text, and Jarvis asks out loud.** Tap Allow, or just say *yes / go ahead / haan / theek hai / avunu / sare*. *No / wait / nahi / vaddu* skips it.

Passwords and tokens are encrypted with Windows' own protection (tied to your Windows sign-in) in `%APPDATA%\Jarvis\accounts.json`. They're never shown again, never sent to the brain, and only go to the service they belong to.

## Automatic updates (private repo)

Add your GitHub account in **Accounts**: the first one you add also brings Jarvis's updates (the ↑ button moves that to another account). Or put a read-only fine-grained token (only the jarvis repo, Contents: Read-only) in config.json as `"updateToken"`.

Jarvis checks every two hours and downloads in the background. When an update is ready a card says so and it **installs by itself a minute later** (waiting if you're busy or on a call), then restarts. Tap **Later** to install when you next quit instead.

**Shipping a new version:** change `"version"` in package.json and push a tag like `v0.6.1`, or run Actions › *Release Windows app* › Run workflow. GitHub builds the installer on its own Windows machine and publishes it to Releases; every PC running Jarvis picks it up.

## One brain

Pick it in Settings › Brain. Everything Jarvis does uses that brain and no other; when it doesn't answer, he says so. Building software and long file jobs need Claude Code.

## Safety

- Jarvis never sends, posts, pays or deletes on its own. Emails and WhatsApp messages open as **drafts**.
- Running commands, big multi-step jobs, shutdown, and every change to your mail, GitHub, Azure or hosting always show a **Needs your OK** card. Approve by tap or by voice. No answer in 3 minutes means skip.
- People on a call can never give Jarvis commands.

## Everything it can do today

Open any app or site · Google and YouTube search · type and press keys in any window · media and volume · email and WhatsApp drafts · notes · spoken reminders · screenshots · look through the camera or at the screen · silent meeting notes · lock or sleep · PowerShell (asks first) · hand big jobs like research, writing and coding to Claude Code in `Documents\Jarvis\work` (asks first) · read, search, send and reply across all your mailboxes · GitHub, Azure and Hostinger overviews and actions (asks first) · remembers facts about you · optional Radar for news and stocks (`"radar": {"enabled": true}`).

## If something's off

Logs, settings and memory are in `%APPDATA%\Jarvis\`. Look in `jarvis.log` first.

- **Doesn't hear "Jarvis"**: check Windows Settings › Time & language › Speech, and the default microphone. Clap or Ctrl+Space still work.
- **"Brain isn't connected"**: tray › Connect brain.
- **Meeting notes only have "You"**: call audio capture failed on this PC. The pill says so. Headphones also stop echo.
- **Mic doesn't work during a call**: Sound settings › your mic › Properties › Advanced › untick "Allow applications to take exclusive control".
- **Claps trigger too often or not at all**: change `"clapSensitivity"` (0.3 to 0.8).

## For developers

`setup.bat` runs from source (needs Node.js) and adds shortcuts. `npm test` runs the checks. `npm run build` makes the installer locally.

- `main.js`: overlay, wake inputs, approvals, meeting mode, vision, call detection, updates
- `src/brain.js`: Claude Code, Codex or API, plus vision and meeting notes
- `src/meeting.js`: transcript and who-can-command rules
- `src/actions.js`: everything Jarvis can do on Windows
- `src/speech.js` and `scripts/*.ps1`: wake word, dictation, voice, which apps are on a call
- `renderer/`: the face, cards, clap detector, meeting recorders, camera
- `face3d/`: source of the 3D face; `npm run build:face` rebuilds `renderer/face3d.js` (three.js and the model bundled, so it works offline)
