# Decisions log

Plain English, one entry per question actually settled. **This file overrides everything else in the repo.**
If a document or a conversation contradicts an entry here, the entry is right.

Format: what we decided, then *why* — one line. Numbers are stable; don't renumber when adding.

---

### 1. The agent runs in the chat; the work happens on your PC
A small program (the **daemon**) sits on your PC and does the actual file work. The chat model decides what to do.

### 2. Connection is a browser extension. Nothing else.
The extension lives on the Arena page, the daemon lives on your PC, and they talk locally. **No tunnel, no public
URL, no open port, no inbound connection of any kind.**
*Why:* verified by screenshot — Arena's connector menu offers 17 curated services and no way to add your own
server (see `research/04-connector-menu-finding.md`). The tunnel/MCP design is dead; the extension design never
needed one.

### 3. The agent's cloud workspace is a cache, not a workspace
Nothing important lives there. Your disk is the workspace. Files the agent produces must be **brought back** to
your PC explicitly.
*Why:* the sandbox is small and temporary; treating it as the project would mean syncing everything forever.

### 4. One window: your files left, chat middle, Arena's panel right
Your sidebar replaces the hamburger. Arena's own panels stay where they are, untouched.

### 5. The left panel occupies the empty strip left by Arena's collapsed sidebar
The chat column does not expand when the sidebar closes, so the space already exists.

### 6. The panel yields to Arena's sidebar
If Arena's sidebar opens, Doorstep hides completely — no shrinking, no pushing, no fighting. It returns when the
sidebar closes.
*Why:* Arena always wins the argument, which means nothing for us to maintain when they redesign.
**Caveat:** hiding the panel must never hide status — see #10.

### 7. Two permission dials, not one
- **Looking:** the whole PC, read-only, no prompts.
- **Changing:** moving, deleting, writing, running — only inside the granted folder (`@site`), unless the user
  clicks to allow a specific action elsewhere.

### 8. It runs as you, never elevated
No Windows service, no admin rights, no system-level installation.
*Why:* Windows already keeps a normal user out of other accounts and system files — that's the boundary we want,
for free.

### 9. Running things needs a click
Before a command executes, the user sees the exact text and presses **Run**. Inside the granted folder, ordinary
file edits may proceed without a click.
*Why:* showing the actual command is cheap, understandable, and catches the dangerous cases.

### 10. Status is always visible, even when the panel is hidden
One small pill: `⟳ working` (green) / `⚠ 1 approval` (amber) / `● @site` (grey). Clicking it opens the panel over
the top.
*Why:* a hidden panel plus a pending approval looks identical to a hang. That is the single worst failure mode.

### 11. The log stays vague
No file-explorer tree of the whole PC. Wandering is reported as one line — *"looked in Downloads, Pictures this
turn"*. The panel stays focused on the granted folder.
*Why:* calm interface, and a full-drive tree is frightening to look at daily.

### 12. No privacy warnings, no scare screens
Reading is the owner's call. The surviving guards are the ones that prevent **damage** — approvals before changes,
and undo. Not surveillance of what the agent reads.

### 13. Undo always exists
A copy is saved before changes, so "put it back" is one button.

### 14. The instructions to the agent are load-bearing
Without a native connector, the agent must learn the tools from a text preamble it is given at the start of a
session. That text is part of the product, versioned in `prompts/agent-preamble.md`.
*Why:* there is no system-prompt control, so this is the only lever — and it is also the weakest link.

### 15. Assume the agent may ignore the instructions
The design must work when the model forgets, drifts, or prefers its own tools. Two rules:
- **Make the wrong path useless** — it cannot reach your disk except through the daemon.
- **Make the wrong path visible** — every turn ends with a short receipt of what actually happened.
*Why:* instructions persuade; the environment enforces.

### 16. Read-only first
The first milestone does not write, does not run, and does not delete. One folder. If that is useful — and it
is — everything else is added on top of something already working.

---

## Superseded (kept so they don't come back)

| Idea | Status | Why it died |
|---|---|---|
| Custom MCP connector / tunnel URL | **dead** | no such option in Arena's connector menu |
| GitHub or a web page as a message mailbox | **dead** | slow, turn-coupled, and only needed without an extension |
| "The agent's cloud copy is the workspace" | **dead** | the work happens on the PC; the sandbox is a cache |
| Granting one folder and seeing nothing else | **dead** | the agent needs to *find* things across the PC |
| Blocking sensitive paths by default | **dead** | owner's call; asking first was more friction than value |
| Real docking that shifts Arena's layout | **shelved** | the yield-to-sidebar rule makes it unnecessary |

---

## 17. We close Arena's feedback card, and never answer it

**Decision.** The card that asks "was this task done well?" after every reply is dismissed automatically — its ✕ /
Esc, nothing else. It is never answered: `Да`, `Нет` and `Продолжить работу` are never clicked by the extension.

**Why dismiss it at all.** It takes over the composer, which blocks typing, which blocks everything. Closing it
answers nothing — ✕ and Esc mean "not now", exactly what the user would do. The user asked for this three times,
and refusing was over-cautious: it protected a vote nobody was casting.

**Why never answer it.** Clicking `Да` would cast the user's opinion for them and feed Arena's evaluation with data
they did not give. That is a different act from dismissal, and it is the line that stays.

**Finding it.** The page publishes `data-perf-target="review"` on the card, so that is what we look for. Two earlier
attempts failed: `[role="dialog"]` (it has no role), and the innermost ancestor holding the vote buttons (that is
the `divide-y` list — the ✕ is in the header above it).

**Finding the close control, not the answers.** By label first, matched as a substring so `Close review panel`
counts; otherwise the small icon button nearest the card's top-right. Any button whose label is a vote (`Да`, `Нет`, `yes`, `no`, 👍) or a continue action
(`Продолжить`, `continue`) is skipped explicitly, so a mis-identified card cannot produce a vote.

**Cost accepted.** If Arena redesigns the card, the extension may stop finding the close control. It then falls
back to dispatching Escape, and reports `closed: false` rather than pretending.

---

## 18. A send is proven by a new user turn, and by nothing else

**Decision.** A message counts as sent only when a **new user turn containing our text** appears in the transcript.
Everything else — an empty composer, a boolean from `dispatchEvent`, a 50 ms poll that saw no error — is reported as
a failure and retried.

**Why.** The composer empties for two opposite reasons: the message was submitted, or ProseMirror discarded text it
never accepted. Reading an empty box cannot tell them apart. Twice the extension announced a successful send (v0.7.5
and v0.8.2) and was wrong both times; once the user had sent the message himself, with extra words typed around the
pasted text.

**Also settled here.** `new KeyboardEvent('keydown', {keyCode: 13})` produces `keyCode: 0` — the constructor ignores
`keyCode` and `which`, and ProseMirror keys off `keyCode`. And text inserted with `execCommand` is *rendered* by the
editor, which is why the paste always looked like it worked; only the send was ever broken.

---

## 19. Chain-prompting waits for a verified send before counting a round

**Decision.** The loop sends one message per *new reply*, and increments its round counter only after a send is
confirmed by #18.

**Why.** A loop built on an unverified send counts its own retries as rounds and fires prompts at a composer that
may never submit. The order matters: the round trip had to be proven before a chain of them was safe to build.

**Scope.** `Loop: N` sends the *same* prompt each round — a fixed probe, so consecutive rounds can be compared. The
product loop is a different thing: the daemon answers each turn's request and injects the result, so the chain is
*agent → machine → agent*, not *agent → agent*. Written up as a sketch in `spec/05-the-loop.md`, deliberately left
open until a real task and real feedback exist to judge it against.

---

## 20. The extension closes what blocks it and never speaks for the user

**Decision.** The extension may dismiss UI that is in its way (the review card, #17). It never clicks anything that
expresses a preference, submits an evaluation, or speaks in the user's voice.

**Why.** The distinction is expressing vs. clearing. Closing a card says nothing; clicking `Да` says the task went
well. The user asked for the first three times and would never have asked for the second.

---

## 21. Tests that pass against an invented DOM prove nothing about the page

**Decision.** Every failure in step 3a that took more than one attempt was found by a real report from the live page.
Tests are kept, but they are treated as regression protection and as documentation of a decision — never as evidence
that the page behaves the way the fixture does.

**Why.** For six releases the fixtures all passed while the live page failed. The remedy that finally worked was
`Copy page snapshot`: make the page describe itself, in text, so the structure does not have to be inferred from a
symptom or a pasted fragment.

---

## 22. The chain runs without a human, and the browser must not stop it

**Decision.** The loop does not require input per step. You give a task once; the
chain continues on its own until it is finished or blocked on an approval. Reads,
searches, listings and proposals never wait for a person.

**Why.** The point is to simulate multi-step agent work, in the way Claude Code
works: you hand over a task, it carries it out. A chain that needs a click every
turn is a chat with extra steps.

**The technical consequence.** Browsers throttle `setInterval` in background tabs
— down to ~1 s, and effectively to nothing in a heavily throttled tab. Until
v0.9.0 the adapter was pure polling, so a chain would have stalled the instant the
window lost focus, and looked completely healthy whenever it was being watched.
Detection now runs on a `MutationObserver` with polling as a slow safety net, and
returning to the tab forces an immediate tick.

**Approvals still block.** A write still waits for a click; that is the chain
waiting on a person, not a step needing one. Whether it should block or queue is
an open question (`spec/05-the-loop.md`).

---

## 23. A panel may not display state it does not have

**Decision.** The approval card starts hidden. The status pill says `watching`, not
`1 approval`. Nothing on the panel claims a pending request unless one exists.

**Why.** Both were hard-coded demo markup left in after the layout was finished,
and both were taken as real: the user reported that the Run/Skip card "reappears
on every F5" and inferred the extension resets its state on reload. Nothing was
resetting; the card had never reflected state at all.

A reload cannot restore a request that never existed — which is the tell. The card
is now shown only when something is genuinely waiting, and the placeholder is
labelled `EXAMPLE` with its buttons disabled.

---

## 24. A counter is not a transcript

**Decision.** Any number the extension reports about its own work — rounds sent,
messages delivered, files touched — must be checkable against the page. Where it
can be, the trace states both: our count, and what the transcript actually holds.
A disagreement is reported, never smoothed over.

**Why.** v0.9.2 finished a three-round loop reporting `sent: 3`. It had sent once.
The transcript held one message. The other two rounds came from a duplicate guard
added the same morning: it marked where the transcript started when the queue was
armed and never moved that mark, so round two found round one's message, called it
"already delivered", and incremented the counter without sending anything. A guard
against double-sending had become a guard against sending.

**The pattern, named.** The extension has now been wrong about its own success in
v0.7.5, v0.8.2, and v0.9.2 — three different mechanisms, one shape: our bookkeeping
said the work happened, and the page said otherwise. Both times before, the report
was written by reading the page. This time it would not have been visible from the
panel, because the panel was showing the count.

**The rule that follows.** Report what happened, and where possible report the
evidence alongside it, so the evidence can contradict the claim. `turnsInTranscript`
exists for exactly that, and a trace where it sits below `follow.sent` is a
contradiction, not a rounding error.
