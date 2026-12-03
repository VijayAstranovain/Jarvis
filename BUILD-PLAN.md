# Jarvis build plan

The queue that scheduled build runs work through, top to bottom. Each run picks up the first unchecked item.
Source of the skills list: the "Jarvis Skills Plan" doc (https://claude.ai/artifact/7GsTd9py8iTuVD1o7cdkWF).

Rules for every item:
- Build it, add unit tests (`npm test`) and, for anything on screen, a check in `test/smoke.js`.
- Push to `main`; the "Test on Windows" GitHub Action must pass (setup.bat, start.bat, the real app, live Groq/OpenRouter checks). Fix until green.
- Anything that sends, posts, pays, deletes, restarts or changes an account is a risky action: it always asks first (tap or spoken yes).
- Secrets only in the user's local settings, never in the repo. Never scan or test systems the user doesn't own or have permission for.
- Bump the version (patch) for each finished item so the installed app updates itself.
- Tick the item here with the date and a one-line note, and update the skill's Status in the doc if the docs connector is available.

## Foundation (Sun 6 Dec)
- [ ] F1. Self-update end to end: after "Test on Windows" passes on main, build and publish the Windows installer automatically (release workflow triggered by the test workflow, version from package.json, skip if that version is already released). Installed app checks every 2 h, downloads quietly, installs only when idle and not on a call.
- [ ] F2. "Hey Jarvis" heard by Groq Whisper (unfinished work on branch `wip/smart-wake`): "Hey Jarvis, are you online?" works in one go; Settings switch; offline Windows fallback uses en-IN.
- [ ] F3. Interrupt him while he speaks: mic stays open during speech; when the user starts talking he stops and listens (echo-cancelled, ignore his own voice).

## Skills, in order
- [ ] 14. Browser operator: works inside websites in its own Chrome/Edge window (Playwright via CDP), shows each step, stops for OK before submit, pay or post.
- [ ] 15. Calendar keeper: Google Calendar read and book (OAuth in Accounts), warns before meetings, spoken morning briefing.
- [ ] 16. Social media manager: YouTube and Facebook stats, comments to answer, scheduled posts, a content calendar.
- [ ] 17. WhatsApp follow-ups: drafts and sends follow-ups to leads and clients after OK.
- [ ] 18. File clerk: finds, renames and sorts files and downloads (moves, never deletes without OK).
- [ ] 19. Screen operator: clicks and types in any desktop app by looking at the screen, step by step with OK.
- [ ] 41. Website security auditor: checks only what any visitor can see (SSL and expiry, security headers, visible CMS/plugin versions, SPF/DMARC, mixed content), writes a polite report to send as an offer.
- [ ] 40. Cyber security guard: the user's own PCs, accounts, servers, domains (logins, leaked passwords via haveibeenpwned range API, updates, open ports on own servers, SSL/domain expiry).
- [ ] 20. Accountant's helper: invoices and GST mails into a monthly sheet.
- [ ] 21. Sales lead finder: connects to Astra Intelligence for leads and tracks replies.
- [ ] 27. Coder in your own projects: opens repos, makes changes with Claude Code, runs them, opens a pull request.
- [ ] 28. Project manager: tasks across clients, deadlines, weekly status.
- [ ] 29. Customer support agent: answers client email and WhatsApp from notes, hands hard ones over.
- [ ] 30. Copywriter: posts, ad copy, brochures, website text in the user's style.
- [ ] 31. Designer's helper: social images, thumbnails, banners.
- [ ] 32. Data analyst: reads sheets and reports, answers questions, makes charts.
- [ ] 33. HR and recruiter: screens CVs, schedules interviews, drafts offer letters.
- [ ] 34. Document and contract reader: flags risky clauses (not legal advice).
- [ ] 35. Shipping clerk: tracks parcels and courier bookings.
- [ ] 36. Tutor: explains anything on screen step by step.
- [ ] 37. Home controller: smart plugs (lights, fan, AC, TV).
- [ ] 38. Bookkeeper: bills, renewals, subscriptions; reminders before due dates.
- [ ] 39. Phone messenger: talk to Jarvis from the phone over Telegram or WhatsApp.
- [ ] 12. Market analyst polish: radar with real sources, holdings, quiet unless big.
- [ ] 13. Personal memory polish.
- [ ] 22. Meeting stand-in: joins a call, announces itself as the assistant, simple points only, hands back for money, promises, decisions.
- [ ] 23. Phone caller on a real number (Twilio), announces itself as an assistant.
- [ ] 24. Video editor: cuts, captions, exports shorts.
- [ ] 25. Travel and shopping: searches and books, always stops before paying.
- [ ] 26. Phone companion app.

## Done
(nothing yet)
