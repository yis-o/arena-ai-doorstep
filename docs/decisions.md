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

**Finding the close control, not the answers.** By label first (`Esc`, `✕`, `close`, `закрыть`); otherwise the last
small icon button in the card. Any button whose label is a vote (`Да`, `Нет`, `yes`, `no`, 👍) or a continue action
(`Продолжить`, `continue`) is skipped explicitly, so a mis-identified card cannot produce a vote.

**Cost accepted.** If Arena redesigns the card, the extension may stop finding the close control. It then falls
back to dispatching Escape, and reports `closed: false` rather than pretending.
