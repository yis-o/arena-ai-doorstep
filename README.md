# Doorstep

**A browser extension and a small program that let an AI chat use your actual computer.**

AI agents are smart, but they live in a browser tab. They can't see your files, move your folders, or run your
scripts. Doorstep puts a panel inside the chat window — your folders on the left, the conversation in the middle —
and gives the agent hands on the machine you're actually sitting at.

> **Status: the panel and the chat adapter are built and working. The daemon is next.**

| | |
|---|---|
| **What it is** | Extension (in the chat page) + local daemon (on your PC), talking privately over native messaging |
| **Connection** | None. No tunnel, no public URL, no open port |
| **Read access** | The whole PC, read-only — so it can find things |
| **Write access** | Only inside the folder you granted, or with a click |
| **Safety** | Approvals before anything changes; undo always available |
| **First milestone** | Read-only: one folder, no writes, no commands |

---

## Where to start reading

| If you want… | Read |
|---|---|
| **To take over the code — human or AI** | [`MASTER-PROMPT.md`](MASTER-PROMPT.md) — everything in one file |
| The 60-second version | [`docs/pitch.md`](docs/pitch.md) |
| **What's decided and why** | [`docs/decisions.md`](docs/decisions.md) — the single source of truth |
| **What to build, in what order** | [`docs/spec/README.md`](docs/spec/README.md) |
| The instruction the agent is given | [`prompts/agent-preamble.md`](prompts/agent-preamble.md) |
| How it should look | [`DESIGN.md`](DESIGN.md) |
| How the adapter got built | [`docs/research/06-step-3a-log.md`](docs/research/06-step-3a-log.md) |
| How a session actually goes | [`docs/spec/05-the-loop.md`](docs/spec/05-the-loop.md) — sketch, by example |
| The research trail | [`docs/research/`](docs/research/) — how we got here, including dead ends |

---

## Screenshots

| File | What it shows |
|---|---|
| `assets/extension-running-1.png` | The panel on the live page, early build |
| `assets/extension-running-2.png` | Same, with the adapter's report |

The design mockups and Arena reference shots were removed once the running
extension replaced them as the record of what this looks like. The decisions they
supported are written down in [`docs/decisions.md`](docs/decisions.md).

---

## Repository layout

```
README.md              this file — the front door
DESIGN.md              visual and interaction rules, short
docs/
  decisions.md         the decisions log (read this first)
  pitch.md             one page, plain English, for a human
  spec/                what to build: spec, protocol, milestones, open questions
  research/            the working notes and evidence behind the decisions
extension/             the MV3 extension (panel + chat adapter), see extension/README.md
tests/                 plain-node tests, no browser, no dependencies: `npm test`
package.json           the one test script; nothing is installed
prompts/
  agent-preamble.md    the text that teaches the chat model to use Doorstep
assets/                screenshots of the running extension
```

**A note on `docs/research/`:** those files are the thinking, not the plan. They contain superseded ideas
(mailboxes, tunnels, MCP connectors) kept deliberately so nobody re-proposes them. If anything there contradicts
`docs/decisions.md`, **decisions win**.

---

## Status

| | |
|---|---|
| Architecture | ✅ settled |
| Key unknown (does Arena accept custom tools?) | ✅ answered — no, extension it is |
| Specification | ✅ architecture, protocol, milestones |
| Step 1 — panel demo | ✅ |
| **Step 2 — extension on the real page** | ✅ **confirmed: stable and comfortable by daily use** |
| **Step 3a — chat adapter** | ✅ **reads every reply once, sends verified messages** |
| **Chain-prompting** | ✅ **verified 3 of 3 rounds, unassisted** |
| Step 3b — the local daemon | ⬜ next |
| Naming | 🟡 "Doorstep" is a working name |

### The adapter works

```
22:49:45  send  confirmed: user turn   → round 2 of 3
22:49:50  send  confirmed: user turn   → round 3 of 3
22:49:56  send  confirmed: user turn   → loop done, sent 3
```

It reads each reply once, closes Arena's review panel on the way past, and sends
the next prompt itself. Rounds are only counted when a **new user turn carrying
our text** appears in the transcript — an empty composer proves nothing, because
it empties both when a message is submitted and when the editor discards text it
never accepted.

The full account — including the wrong answers that came first, and why each one looked right at the time — is in
[`docs/research/06-step-3a-log.md`](docs/research/06-step-3a-log.md).

### Why step 2 took the time it did

Step 2 was never about plumbing. It was about whether the thing **feels** like a tool you would leave open all
day, which cannot be answered from a spec — only from using it. Eight defects came out of that, four of them
misreadings of the request rather than the page fighting back.
