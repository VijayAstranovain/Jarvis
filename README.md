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
- **Click it** to open or close the panel: Talk, Type, Notes, Look, Sleep, plus your recent conversation.
- **It falls asleep** after 45 seconds of nothing: eyes closed, dimmed, smaller, out of your way. Say "Jarvis", clap, press Ctrl+Space or hover it to wake it. You can also say *"Jarvis, go to sleep"*.
- Its moods, shown by the face and the ring colour: **blue** ready, **red-orange** listening (eyes open, brows up), **purple** thinking (looks up and away), **amber** working, talking mouth when speaking, a smile when a job is done, a worried look when it needs your OK, a **green ring** when looking through the camera, and a **red ring** while taking meeting notes.
- The face is a real-time 3D head (the "Face Cap" model by Bannaflak, from the three.js examples) in a clay finish, drawn by your graphics card. If a PC can't do 3D, Jarvis falls back to a simple drawn face.

## Watch for me: he looks at you

With **Watch for me** on (tray menu, or `"presence": true`), Jarvis uses your webcam to:

- **look at you**: his head and eyes follow your face as you move around (your mouse still takes over whenever you use it)
- **wake up when you sit down**, and greet you if you've been away more than 10 minutes (`"greetOnReturn"`). He stays quiet on calls.
- **doze off when you leave**: about a minute after your face is gone

Everything happens on this PC. Video is never sent anywhere or saved. A **green dot** on his badge means the camera is on. It uses the face detector built into Windows; on a PC without one he follows movement instead, and waits longer before deciding you've left. Turn it off from the tray, or with `"camera": false` to disable the camera completely.

## Wake it

| How | What happens |
| --- | --- |
| Say **"Jarvis"** (or "Hey Jarvis") | Offline wake word, built into Windows |
| **Clap twice** | Double clap within about half a second |
| **Ctrl + Space** | Works from any app |
| Click the face › Talk | Or Type, if you'd rather not speak |

Say **"stop"** to cut it off mid-sentence.

## Fast brain

Jarvis keeps one Claude Code session running in the background (on your own Claude sign-in), so there's no start-up wait for each command. It starts **speaking as soon as its answer is written**, while it finishes planning the actions. In tests, short commands start speaking in about 1 to 3 seconds.

- `"fastBrain": true` (default) and `"liveModel": "haiku"`, the quickest. Use `"sonnet"` for smarter but slower replies.
- If the fast session ever fails, Jarvis quietly falls back to the standard brain.

## A natural voice (English, Telugu, Hindi)

Out of the box Jarvis uses the Windows voice. Add one key to config.json for a natural one. **His mouth then moves to the real voice.**

| `"voiceProvider"` | Sounds like | Key |
| --- | --- | --- |
| `"sarvam"` | Indian voices: English, **Telugu, Hindi** and mixed. Picks the language from what he says | `"sarvamApiKey"` from dashboard.sarvam.ai. Voice: `"sarvamSpeaker"` (default `shubh`) |
| `"elevenlabs"` | Very natural English. Default voice "George", a calm British butler | `"elevenlabsApiKey"`; pick another with `"elevenlabsVoiceId"` |
| `"openai"` | Natural English (`"openaiVoice"`, default `onyx`) | `"openaiApiKey"`, the same key used for hearing |
| `"auto"` (default) | Uses the first of Sarvam or ElevenLabs you've added a key for, otherwise Windows | |

These voice services charge per use. If a voice call fails, Jarvis falls back to the Windows voice for that sentence.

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

## Automatic updates (private repo)

Because the repo is private, Jarvis needs a read-only key to see new versions:

1. github.com › Settings › Developer settings › **Fine-grained tokens** › Generate new token.
2. Repository access: **Only select repositories › jarvis**. Permissions: **Contents: Read-only**. Nothing else.
3. Paste it into config.json as `"updateToken"`, then tray › Reload settings.

Jarvis checks every few hours, downloads updates in the background, and asks before restarting. The key stays on your PC only.

**Shipping a new version:** change `"version"` in package.json and push a tag like `v0.2.1`. GitHub builds the installer on its own Windows machine (Actions › *Release Windows app*) and publishes it to Releases.

## Safety

- Jarvis never sends, posts, pays or deletes on its own. Emails and WhatsApp messages open as **drafts**.
- Running commands, big multi-step jobs and shutdown always show a **Needs your OK** card. No answer in 2 minutes means skip.
- People on a call can never give Jarvis commands.

## Everything it can do today

Open any app or site · Google and YouTube search · type and press keys in any window · media and volume · email and WhatsApp drafts · notes · spoken reminders · screenshots · look through the camera or at the screen · silent meeting notes · lock or sleep · PowerShell (asks first) · hand big jobs like research, writing and coding to Claude Code in `Documents\Jarvis\work` (asks first) · remembers facts about you · optional Radar for news and stocks (`"radar": {"enabled": true}`).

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
