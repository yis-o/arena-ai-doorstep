# Doorstep

**A browser extension and a small program that let an AI chat use your actual computer.**

AI agents are smart, but they live in a browser tab. They can't see your files, move your folders, or run your
scripts. Doorstep puts a panel inside the chat window — your folders on the left, the conversation in the middle —
and gives the agent hands on the machine you're actually sitting at.

> **Design status: settled, not built.** The architecture is decided and documented. No code exists yet.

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
| The 60-second version | [`docs/pitch.md`](docs/pitch.md) |
| **What's decided and why** | [`docs/decisions.md`](docs/decisions.md) — the single source of truth |
| **What to build, in what order** | [`docs/spec/README.md`](docs/spec/README.md) |
| The instruction the agent is given | [`prompts/agent-preamble.md`](prompts/agent-preamble.md) |
| How it should look | [`DESIGN.md`](DESIGN.md), mockups in `assets/` |
| The research trail | [`docs/research/`](docs/research/) — how we got here, including dead ends |

---

## Mockups

Reference screenshots of Arena's real UI, and what Doorstep looks like dropped into them:

| File | What it shows |
|---|---|
| `assets/arena-reference.png` | Arena Agent Mode, sidebar open |
| `assets/arena-reference-collapsed.png` | Arena Agent Mode, sidebar collapsed — the empty strip we occupy |
| `assets/arena-connectors-1/2.png` | The connector menu — evidence for decision #2 |
| `assets/doorstep-ui-collapsed.png` | **The intended product**, collapsed state |
| `assets/doorstep-ui-mockup.png` | Wider view with the workspace panel |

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
prompts/
  agent-preamble.md    the text that teaches the chat model to use Doorstep
assets/                mockups and reference screenshots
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
| **Step 3a — chat adapter** | ✅ **confirmed: 1 report per reply, unclicked** |
| Step 3b — the local daemon | ⬜ next |
| Naming | 🟡 "Doorstep" is a working name |

### Step 3a complete — verified send (v0.8.5)

```
22:47:07  insert  via execCommand  chars 57  result: held
22:47:07  press   via button        heldBefore: true
22:47:07  send    confirmed: user turn  ms: 60
22:47:11  report  12 chars          "FOLLOW-UP OK"
```

The extension pressed that send. Proof: a new 57-character user turn appeared in
the transcript carrying our text — `confirmed: user turn`.

What it took: the send button only exists once the **editor** holds text, so
`pmView`/`execCommand` insertion had to work first; and the only trustworthy
confirmation is a new user turn, not an empty composer.

## Step 3a is not complete

v0.8.2 reported `SENT · emptied: true · ms: 50`. It was wrong. The user sent that
message himself, with extra words typed around the pasted text, and the transcript
contains no 57-character turn — only his 129-character one.

The fault: an empty composer was treated as proof of a send. It is not, because
the composer empties for two opposite reasons — the message was submitted, or
ProseMirror discarded text that was written behind its back. Reading an empty box
cannot tell you which.

v0.8.4 requires a NEW user turn matching our text. Anything less is reported as
`COMPOSER_CLEARED_UNPROVEN` and retried.

## (v0.8.2, retracted)

```
22:37:55  insert      via execCommand  chars 57
22:37:55  send        via enter        emptied: true   ms: 50
22:37:55  follow-up   SENT             chars 57
22:38:20  report      12 chars         "FOLLOW-UP OK"
```

Typed, sent, answered, read back. The two bugs that held it up:

1. **`KeyboardEvent` ignores `keyCode`/`which`.** Both come out 0; ProseMirror
   decides on `keyCode`. Every "Enter" dispatched before v0.8.1 was a keypress
   of code 0.
2. **Inserting into the DOM is not typing.** ProseMirror keeps its own document
   state; text written behind its back is discarded, so the editor stayed empty
   and Send stayed disabled. Insertion now asks the editor first and verifies by
   reading it back.

## Why step 3a took the time it did

The adapter's job sounds trivial: find the assistant's last message. It is not, because **the page renders the
answer, the model's private reasoning, and the user's own prompt with the same markup** — often literally the same
class strings. Six releases were spent separating them, and every signal that worked came from a failure the tester
reported:

| Signal | The failure that found it |
|---|---|
| recency, not score | an older reply with better markdown beat the newest one |
| `not-prose` | the user's own prompts were being read as answers |
| a filled, narrow bubble | the prompt and the reply had identical classes; only the box differed |
| reasoning vs answer by **colour** | both were `prose+prose-pre:bg-transparent`, character for character |
| settle time ≥ 2 s | a prompt that was already finished looked like a completed answer |

Two of those were only findable with a real report from a real session. The lesson, kept: **invented fixtures all
passed while the live page kept failing.**

### Why step 2 took the time it did

Step 2 was never about plumbing. It was about whether the thing **feels** like a tool you would leave open
all day — which cannot be answered from a spec, only from using it. Eight defects were fixed on the way, and
four of them were the author misreading the request rather than the page fighting back. The defect history is
kept in the PR description rather than tidied away.
