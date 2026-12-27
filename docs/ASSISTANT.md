# Jarvis as one assistant (design)

Vijay's words (18 Dec): Jarvis should handle whatever happens in his day the way he would. That covers any work, message, mail, group chat, call or app, including things nobody has thought of yet. The examples he gives (GTM tags, WhatsApp to Raj, Instagram) are **test cases**, not features. Nothing new should need code per use case.

## The loop (what a person does)

1. **Notice.** Something happens: a message, mail, call, meeting, something he says, something on screen.
2. **Understand.** Use memory: people, clients, projects, the conversation so far, how he usually handles things.
3. **Decide.** Is it for him? Now, later or never? Can Jarvis handle it, or does it need Vijay?
4. **Act.** Use any tool: any app or website he is signed into (his own Chrome), GitHub and code (Claude Code), files, mail, WhatsApp and Telegram.
5. **Follow through.** Reply, report back, remember the outcome.

## Three pieces everything hangs off

| Piece | File | What it does |
| --- | --- | --- |
| **Event stream** | `src/events.js` | Everything that happens becomes one kind of event: a message, a mail, a call, a meeting, a request he spoke. Recent events are kept, so the brain sees the conversation, not one line. |
| **Agent loop** | `src/agent.js` | For a goal (his request, or "someone asked something in a chat"), the brain picks one tool at a time from **all** of Jarvis's actions, sees the result and picks the next, until it's done or needs him. It ends with a short summary: what was done, what was found, what waits for him. |
| **Trust policy** | `src/trust.js` | **Read or look** → he just does it. **Speaks for Vijay, spends money, or can't be undone** → asks first. Vijay widens this over time with his own rules (Settings › Privacy › "Jarvis may do these without asking"), one rule per line, such as `notify_reply: Marketing group`. Paying, deleting, unlocking and passwords never widen. |
| **His order** | `src/ordered.js` | What Vijay himself orders ("delete that file", "reply to Ravi") is done without a card, and that travels with the task it starts. Still checked: money, passwords, commands that change the PC, doors when his voice wasn't recognised, and any step he didn't order. |

Where the work runs:
- Long jobs run in the background (`src/background.js`). He hears the summary when he's at the PC (`src/attention.js`).
- One OK per task, not per click: inside a task the screen operator asks only before an irreversible step.

## Incoming conversations

Messages from the apps he watches (WhatsApp, Teams, mail …) are grouped per chat. When a chat has new messages, the agent reads the recent conversation and decides:
- **ignore** (chit-chat, nothing for him);
- **tell him** briefly;
- **investigate and draft a reply.** Someone asked something his side can answer: the agent checks the facts with read-only tools (GitHub, the website, mail), drafts the reply and puts it in front of him (card and voice). It is sent only after his OK, unless his trust rules allow that chat.

Limits: a few investigations per hour, never for his own outgoing messages, and nothing is sent at night unless it's urgent.

## Connectors and skills (the marketplace)

Vijay (18 Dec): "I also have a Netlify app, and others. There should be a marketplace, like Claude's: connectors, skills, character. I can install them, and when a skill is needed he can install it himself."

- **Connectors use MCP**, the open standard Claude's own connectors use, so any service with an MCP server works: Netlify, GitHub, Notion, Slack, Google Drive, n8n, Figma … A **Connectors page** in Settings lists them from the public MCP registry, plus any address he pastes. Installing one means: add it, sign in once, and its tools join the agent's tool list. Nothing is written per service.
- **Skills** are folders of instructions (`SKILL.md`, the same format Claude uses) for how to do a kind of job well. They're installed from a catalog or a GitHub link, and the agent reads one when a task matches it.
- **He installs what he needs.** When a task needs a service that isn't connected ("redeploy the site on Netlify"), Jarvis finds the connector in the registry and asks once: "Shall I add the Netlify connector? You'll sign in to Netlify." Installing always asks, because it is new software and new account access. It's never silent.
- **Character** (name, voice, face, how he talks) already lives in Settings. It gets a place on the same page.

## Stages

1. **Core:** events, agent loop, trust policy; the "do it" task (`agent_task`), any app or website including his own Chrome, one OK per task, background with summary.
2. **Conversations:** the incoming-message watcher on top of the core.
3. **Connectors and skills:** MCP connectors (registry and his own), skills, and installing what a task needs after one OK.
4. **Learning:** his trust rules grow from what he approves (suggested, never automatic); more sources (calls, meetings) feed the same stream.
