# Doorstep — master prompt

**Read this first. It is written for an AI taking over this repository with no memory of how it got here.**

It tells you what the product is, what is already built and proven, what is *not* proven however much it looks
finished, which decisions are locked, how the current human wants work done, and where the next real work is.

`docs/decisions.md` overrides this file. This file overrides everything else except `decisions.md`.
Where a claim here and a claim in `docs/research/` disagree, this file is right — the research folder
is history, kept on purpose.

---

## 1. The one sentence

**A browser extension and a local daemon let an AI chat use the computer it is running on.**

The model stays a chat model. It gets hands on the user's real machine by emitting a batch of operations in a
fenced text block; the daemon executes them; the results are typed back into the conversation as the next
message. The user watches a 260 px panel beside the chat.

Three constraints define the whole design:

| Constraint | Consequence |
|---|---|
| Arena offers no way to add a custom connector (verified, 17 curated services, no "add your own") | The extension **is** the integration. No tunnel, no public URL, no open port, no inbound connection, ever. |
| The chat model can be persuaded but not trusted | Enforcement lives in the daemon, not in the prompt. The prompt is a convenience layer. |
| The model cannot be given tools natively | Everything travels as **text in the conversation**. The extension is a DOM robot: it reads the transcript and types into the composer. |

---

## 2. What the user actually asked for

Worth stating, because a lot of the repo's shape follows from it:

- **"The loop is supposed to simulate how an agent works multistep, so no human input is required (just like
  Claude Code — you give it a task, it does it for you)."** The chain must run unattended. A design that needs a
  click per turn is wrong. Approval clicks are the fallback for `exec` / `delete`, not the normal path.
- **"It's important for the extension to work outside of the browser's window focus."** Not a nice-to-have. Chrome
  throttles background-tab timers; until v0.9.0 the adapter was a bare `setInterval` and the chain would have
  stalled the instant the user switched windows — while looking perfectly healthy whenever watched.
- **Read the whole PC freely. Change only inside the granted folder, or with a click. Undo always exists.**
- The panel layout was called **"perfect"** and is locked. Don't redesign it unasked.

---

## 3. How this human judges work — read carefully

This is the part most likely to sink a new contributor, because the failure mode is not technical.

**Do not call a step done until the transcript proves it.** The v0.8.2 "SENT" claim was rejected:
*"Nope it isnt. You see, I'VE sent the prompt, not the extension - it just pasted it in."*

**Do not over-correct either.** The next version swung to "pasting is broken" and was rejected for it:
*"It pasted into the box successfully, but it just didnt send it."* Separate what works from what doesn't, in
the same breath, every time.

**Report the state of things, including the unflattering parts.** The human reads screenshots and console output
and will notice. A green test suite is not evidence (see §9). Saying "verified" about something you inferred is
the one thing that reliably damages trust here.

**Commit messages and docs are written in the same voice as this file.** Plain, concrete, unhurried, no
marketing, no emoji, no bullet-point fog. Explain *why*, and name the failure that motivated the change. Where a
document says something was tried and failed, keep that — it stops the next person repeating it.

**Don't invent requirements.** This human gives corrections in short, exact sentences ("it reappears on every
f5", "it just didnt send it"). Take them literally and check what actually happened before changing things.

---

## 4. The three pieces

### 4.1 The chat page (arena.ai) — untouched, unmodifiable

We never integrate with it. Everything happens *around* it, which is why this survives their redesigns better
than a native integration would — and also why it is a DOM robot that breaks when the DOM changes.

### 4.2 The extension (built — this is most of the repo)

Manifest V3, content script only, `https://arena.ai/*`. Version **0.9.0**. Two jobs, split by trust:

| File | Global | Responsibility |
|---|---|---|
| `extension/src/shadow.js` | `DoorstepShadow` | Host element under `<body>`, **closed** shadow root, re-attach if React deletes it |
| `extension/src/panel.js` | `DoorstepPanel` | Markup + CSS for the panel. Pure rendering, no policy |
| `extension/src/measure.js` | `DoorstepMeasure`, `DoorstepTheme` | Page geometry heuristics: where the sidebar is, the composer, the last reply, the review card; palette sampling |
| `extension/src/chat.js` | `DoorstepChat` | The adapter: read a reply, type, send, verify, detect completion, chain |
| `extension/src/snapshot.js` | `DoorstepSnapshot` | "Copy page snapshot" — dumps the page's real anatomy as text |
| `extension/src/main.js` | `__doorstep` | Boot, layout, mode state, panel wiring, debug overlay |

**The extension has no policy.** If it is fully compromised it can lie about what the model said, and nothing
more. It cannot grant permissions, decide scope, run anything, or read the disk. Keep it that way.

Load order matters (declared in `manifest.json`): `shadow → measure → panel → chat → snapshot → main`.

### 4.3 The daemon (NOT BUILT — the next real work)

Runs as the user, starts at login, tray icon, native messaging host. This is where all authority lives.

| Module | Responsibility |
|---|---|
| `policy` | grants, handles, zone checks, the approval queue |
| `fs` | canonicalisation, symlink/junction resolution, atomic writes, checkpoints |
| `proto` | parse the model's batch block, validate strictly, produce transcripts |
| `exec` | run an approved command, capture output, enforce a timeout |
| `bridge` | native messaging stdin/stdout, envelope framing |
| `ui` | tray, toasts, approval dialog, undo |

**Status: nothing here exists.** Do not describe it as working. `extension/README.md` and the root README both say
so; keep them saying so.

### Trust boundaries

```
UNTRUSTED ─────────────────────────────────────► TRUSTED
 page DOM      extension     model's text       daemon       disk
    │             │               │               │            │
    │  we read it │               │  we parse it  │  we decide │
    └────────────►└───────────────┴──────────────►│            │
                                                  └───────────►│
```

1. **Page → extension**: closed shadow root; the adapter reads only the last message element.
2. **Extension → daemon**: native messaging already proves the caller is the registered extension ID; `argv[1]`
   carries the origin as a second check.
3. **Model text → action**: strict parse, then policy, then (if needed) a human click, then execution.

**The daemon never trusts a request because of where it came from.** Re-check every path and command every time.
The permission model lives in exactly one place, and it is not the browser.

---

## 5. The two protocols (never conflate them)

### 5.1 Model protocol — plain text, inside the conversation

The model emits **at most one batch per turn**, as the last thing in its message, fenced and tagged `doorstep`:

````
```doorstep
[{"id":"c1","op":"search","handle":"@site","q":"gallery","glob":"*.tsx"},
 {"id":"c2","op":"read","handle":"@site","path":"src/gallery.tsx","lines":[1,80]}]
```
````

Answers come back in the same order, fenced `doorstep-result`, compact JSON.

Rules that matter: 1–25 items; `id` unique within a batch and **never reused across turns** (the daemon remembers
recent ids and rejects replays — models re-emit after a hiccup); unknown `op` fails that item only; **never abort
a batch on one failure**.

Operations: `list`, `search`, `read`, `read_outside`, `list_outside`, `propose_edit`, `apply`, `move`, `delete`,
`exec`, `request_access`, `undo`, `receipt`. Full signatures in `docs/spec/02-protocol.md` and
`prompts/agent-preamble.md`.

Error codes are a small fixed set, each with an action the model can take:
`NOT_FOUND`, `OUT_OF_SCOPE`, `LOCKED`, `DENIED`, `TOO_LARGE`, `BAD_REQUEST`, `DISCONNECTED`.
`DISCONNECTED` matters more than it looks — without it the model retries forever and the chat appears frozen.

### 5.2 Wire protocol — JSON over native messaging

`{"v":1,"type":"…","id":"…","payload":{}}`, 4-byte length prefix (the browser does the framing; don't invent
your own). Types: `hello`, `turn_started`, `turn_finished`, `inject`, `ui_state`, `ui_event`, `bye`.

- `turn_finished` carries **raw text**. The daemon parses. The extension never inspects the batch.
- `inject` must be idempotent (per-turn counter) — a daemon reconnect must know whether an injection already
  happened.
- Limits: host→browser 1 MB (chunk large reads), browser→host 64 MiB.

### 5.3 Completion detection (the fiddliest thing in the product)

1. A stop button becoming a send button is the strongest signal.
2. Fallback: message text stable for N ms — **but only if we watched it grow** (see §7).
3. Hard timeout (~90 s, `HARD_MS`) ends the turn as **unknown**, not finished. Never parse a message you are not
   sure is complete.
4. Unrecognised page structure **fails loudly** with a visible banner. A broken adapter must look broken, never
   idle.

Never infer completion from the presence of a `doorstep` block — it can appear mid-stream.

---

## 6. The panel (locked — do not redesign unasked)

260 px, in the strip left empty by Arena's collapsed sidebar, resizable 200–420. **Hides completely** when Arena's
sidebar opens (Arena always wins); the status pill carries the state instead. Closed shadow root under `<body>`.
Palette sampled from the page, so it matches whatever theme the user has.

- `Alt+Shift+D` toggle · `Alt+Shift+X` debug overlay · `Alt+Shift+←/→` nudge (persisted, `dz.nudge`) · `Esc` closes.
- Status pill: `⟳ working` (green) / `⚠ 1 approval` (amber) / `● @site` (grey). Clicking it opens the panel.
- **A hidden panel plus a pending approval is indistinguishable from a hang.** That is the single worst failure
  mode in the product; the pill exists for it.

**Decision #23 — a panel may not display state it does not have.** The approval card is hidden until something is
genuinely waiting; the leftover demo card is labelled `EXAMPLE` with disabled buttons; the pill says `watching`,
not `1 approval`. This was a real bug, not a hypothetical: the human saw the demo card return on every reload and
reasonably concluded the extension resets its state. Nothing was resetting — the card had never reflected state at
all, which is exactly why it was consistent.

---

## 7. The chat adapter — how it actually works

`extension/src/chat.js`, ~1000 lines, and every hard-won detail in it came from a live failure. Read the comments;
they name the report that produced each one.

### 7.1 Finding things (`measure.js`)

All heuristics, all overridable, all visible in the debug overlay. The page publishes `data-perf-target` on
`transcript`, `composer` and `review`; prefer those attributes, fall back to structure.

- **Composer**: biggest visible editable low on the page — `textarea, [contenteditable="true"], [role="textbox"]`,
  scored by `width + top`. On the live page: `div.tiptap.ProseMirror`, `role="textbox"`,
  `aria-label="What would you like to do?"`.
- **Last reply**: scored candidates, then containers dropped (a node holding ≥2 candidates is a wrapper, not a
  message), then faded text treated as reasoning.
- **Review card**: `[data-perf-target="review"]`. Close it, never answer it (see #17/#20).

### 7.2 Sending — the exact sequence (v0.8.5+, live-verified)

1. Focus, collapse the caret to the **end** of the editor's own content. Never `selectAll()` — on a
   contenteditable that selects the whole page and would wipe the transcript.
2. `document.execCommand('insertText', false, text)`. (`pmView()` returns nothing live; `execCommand` is what
   works. Inserted text *is* rendered by the editor — which is why a paste always looked successful while the send
   was broken.)
3. Hold-check the text is still there after `TYPE_SETTLE_MS` (1200 ms), or fail `TEXT_REJECTED`.
4. Click `sendButton()`. At rest there is **no** send control (buttons are `Add files and connections`,
   `Mode | Agent`, and a disabled `Model`), so the button appears only once text is present.
5. Poll every 60 ms up to 1200 ms for **a new user turn whose text is ours** (`USER_TURN = '[data-user-message-layout]'`,
   normalised substring match). Only that counts as `confirmed: "user turn"`.
6. Otherwise `COMPOSER_CLEARED_UNPROVEN` or `STILL_IN_COMPOSER`, and retry.

**An empty composer is not a send.** It empties for two opposite reasons: the message was submitted, or
ProseMirror discarded text it never accepted. Reading an empty box cannot tell them apart. The extension claimed a
successful send twice (v0.7.5, v0.8.2) on exactly that mistake — once while the human had sent the message himself,
with extra words typed around the paste. `KeyboardEvent` ignores `keyCode`/`which` in its constructor (they read 0),
and ProseMirror keys off `keyCode`, so "Enter sends" was never true either. The proven path is the button.

### 7.3 Reading a reply

A reply is handed on once, after it has settled: watched for `QUIET_MS` (700 ms) of no change, and only if we saw
it grow — text that was *already* finished when first seen is recorded and skipped (`was already finished when
seen`), because a prompt sitting there for a minute would otherwise pass any stability test. A 488-character answer
that streamed for 1.9 s missed an earlier 2 s floor by 59 ms, which is why the floor was replaced.

`arm()` takes a **baseline**: everything already on screen when the switch is flipped is pre-existing and ignored.
(Reported: a 1175-character reply from before arming was handed on the instant the switch was flipped.)

### 7.4 Background tabs (v0.9.0)

Detection runs on a `MutationObserver`
(root: `[role="log"]` → `[data-perf-target="transcript"]` → `body`, `{childList, subtree, characterData}`),
coalesced through `queueTick()` to at most one tick per ~60 ms. Polling remains as a slow net —
`hidden() ? 1500 : 150` — and `visibilitychange` forces an immediate tick on return.

**Why it matters:** a bare `setInterval` is throttled to ~1 s, or effectively stopped, in a background tab. The
chain would have halted the moment the window lost focus and looked healthy every time it was watched. Any new
timing-sensitive work must assume throttling.

### 7.5 Chaining

`followOnce(text)` queues exactly one follow-up after the next reply. `followLoop(text, n)` (1–20) does the same
`n` times. A round only counts after a **new reply arrives** and our send is **verified** — so the loop cannot spin
on the same message or outrun the model.

`followOnce` **refuses** to overwrite a running loop (`LOOP_RUNNING`), and vice versa (`ALREADY_RUNNING`).
Reported: "Follow-up: one" pressed seconds after "Loop: 3" silently replaced it, and the human saw one send and
blamed the loop. Two controls sharing one piece of state must announce which one won.

`Loop: N` sends the *same* prompt each round — a fixed probe, so rounds are comparable. That is **not** the product
loop. The product loop is agent → machine → agent, where the daemon answers each turn's batch and injects the
result.

---

## 8. Locked decisions (the short list)

Full text and reasoning: `docs/decisions.md`. Non-negotiables a new contributor can violate by accident:

- **#2** Extension only. No tunnel, no port, no inbound anything.
- **#3** The agent's cloud workspace is a cache, not a workspace. Files must be brought back explicitly.
- **#6** The panel yields — completely — to Arena's sidebar. Never fight the page for space.
- **#7** Two dials: looking is free PC-wide (read-only); changing is inside `@site` or by click.
- **#9** `exec` always needs a click. Always.
- **#10** Status is visible even when the panel is hidden.
- **#13** Undo always exists; a copy is taken before any change.
- **#15** Assume the model may ignore the preamble. Make the wrong path useless (it can only reach disk through
  the daemon) and visible (every turn ends with a receipt). *Instructions persuade; the environment enforces.*
- **#17/#20** Close Arena's review card; never answer it. Dismissing expresses nothing; clicking `Да` speaks in
  the user's voice. That line stays.
- **#18** A send is proven by a new user turn, and by nothing else.
- **#22** The chain runs unattended; the browser must not stop it. Approvals are the only thing allowed to block.
- **#23** The panel may not display state it does not have.

Dead ideas, kept so they don't come back: custom MCP connector / tunnel; GitHub or a web page as a message
mailbox; the cloud copy as the workspace; grant one folder and see nothing else; block sensitive paths by
default; real docking that shifts Arena's layout.

---

## 9. Testing doctrine — this matters more than coverage

`npm test` runs each `tests/*.test.js` with plain node, no dependencies, no browser. 34 files.

**They are regression protection and documentation of decisions. They are not evidence that the page behaves the
way the fixture does.** For six releases every fixture passed while the live page failed. Tests written against an
invented DOM prove nothing (#21).

The remedy that actually works is `Copy page snapshot` (`extension/src/snapshot.js`): make the page describe itself
— attributes, boxes, what is under the pointer, which ancestor holds which control — so structure never has to be
inferred from a symptom. There is no headless browser here and no network to arena.ai; you cannot verify page
behaviour yourself. Say so when you can't, and ask for a snapshot.

Two failure patterns to avoid in tests: asserting an exact constant that will drift (a `-40` penalty became `-60`
and broke a test for four releases while the behaviour was fine), and slicing source text at a function that
appears *after* the code under test (slice on one defined before it).

---

## 10. Working agreement — how to ship a change here

1. **Read `docs/decisions.md` first**, then the file you are about to touch, in full. The comments carry the
   history.
2. **Bump `extension/manifest.json`** for any extension change. Patch for a fix, minor for behaviour.
3. **Commit message**: `Extension vX.Y.Z: <what changed, in plain words>`, then a body that explains the failure
   that motivated it and, where useful, what was tried first and why it was wrong. Docs-only commits use
   `Docs: …`.
4. **`npm test`** must pass. Only a run on the live page counts as verification; if you could not run it, say so
   explicitly rather than implying you did.
5. **Push to the current branch only.** `git push origin <current branch>`, then confirm
   `git rev-parse HEAD == git rev-parse origin/<current branch>` and report it.
6. **If a push is rejected as non-fast-forward**, the local history has diverged from the real branch in this
   sandbox. Fix with `git reset --soft origin/<branch>` and recommit. **Never force push.**
7. **PR #2** is the open one. `gh pr edit` is broken in this environment — update the body with
   `gh api -X PATCH repos/yis-o/arena-ai-doorstep/pulls/2`.
8. Keep artifacts and datasets out of git. Screenshots of the running extension live in `assets/`; design mockups
   were deliberately deleted once the working extension became the record.

---

## 11. What is proven, and what only looks it

| | Status |
|---|---|
| Panel on the live page, survives re-render, yields to the sidebar | ✅ confirmed by daily use |
| Adapter reads every reply once, skips history, closes the review card | ✅ live |
| Send verified by a new user turn | ✅ live, `confirmed: "user turn"` |
| Chain-prompting, 3 of 3 rounds, unassisted | ✅ live |
| Works with the browser window unfocused | 🟡 implemented (0.9.0), tested, made checkable (0.9.1) — **awaiting a live run, `docs/research/07-background-tab-check.md`** |
| Anything touching the disk | ❌ does not exist yet |
| The daemon, native messaging, approvals, undo, receipts | ❌ does not exist yet |

Three releases were spent looking finished while unable to see a reply in a background tab, which is why
`docs/spec/03-milestones.md` now gives the adapter an explicit **Done when**. Any milestone without one will drift
the same way. Write them.

---

## 12. What to build next: M1's daemon half

The adapter is done. The next milestone is read-only, one folder, end to end — *the real prototype*.

**Build:** daemon with one grant (`@site` → a real path), `list` / `search` / `read`, native messaging host
registration (`HKCU`, per-user, no admin), the preamble injected as the first message of a session, the panel
showing the real tree instead of the hard-coded one.

**Done when:** you ask "how is the gallery built?" in a normal chat and the answer contains details that could only
come from the user's file; the panel shows what was read; the receipt line is accurate; nothing anywhere is
written.

**Explicitly not in M1:** writes, `exec`, approvals, undo, whole-PC reads.

**Open questions that will meet you there** (`docs/spec/04-open-questions.md`): session pairing (does the daemon
trust any arena.ai chat, or pair per session?), what happens when the model ignores the preamble for two turns,
two chats on one PC (`BUSY`), and packaging (a zip with `start.bat` first, sign later).

**Windows specifics that will bite** (`docs/spec/01-architecture.md`): OneDrive placeholder hydration (a "harmless
read" can trigger a 2 GB download — detect reparse points); files locked by editors (retry, then say *"locked by
another app"* honestly); long paths and 8.3 names (canonicalise once at the edge); Defender scanning every write
(batch writes); Job Objects if you ever spawn processes.

---

## 13. Traps, in the order they are likely to catch you

1. **Believing a green suite.** It has been green while the product was broken, more than once.
2. **Trusting an empty composer.** It is not a send. Only a new user turn carrying our text is.
3. **`selectAll()` on a contenteditable selects the page.** Collapse the caret to the editor's end.
4. **`innerText` on a contenteditable is the DOM, not the editor's document.**
5. **`KeyboardEvent` ignores `keyCode`/`which`.** Read 0. ProseMirror reads `keyCode`. Force it if you need it.
6. **Background tabs throttle timers.** Never build detection on `setInterval` alone.
7. **Two controls on one piece of state clobber each other.** Refuse, and say which one won.
8. **A report can measure a different thing than the code does** — `buttons: []` was reported on successful sends.
9. **React deletes foreign nodes it did not create.** Host under `<body>`, re-attach on removal.
10. **Simulating state to make the UI look complete** produces exactly the bug in #23. If a control cannot do the
    thing, disable it and label it, or leave it out.
11. **Don't re-introduce the dead ideas.** `docs/research/` contains six files of them and the reasons they died.

---

## 14. Where things are

```
MASTER-PROMPT.md            this file — for an AI taking over
README.md                   front door, for a human
DESIGN.md                   visual and interaction rules, short
docs/decisions.md           the source of truth, numbers stable, never renumber
docs/pitch.md               one page, plain English
docs/spec/01-architecture.md  the three pieces, trust boundaries, transports, Windows
docs/spec/02-protocol.md    model protocol + wire protocol + completion detection
docs/spec/03-milestones.md  M0 ✅ · M1a adapter ✅ (with "Done when") · M1 daemon next · M2 · M3
docs/spec/04-open-questions.md  undecided, each with a recommended default
docs/spec/05-the-loop.md    how it all runs together — explicitly a SKETCH
docs/research/              the trail: brainstorm, options, tradeoffs, the adapter log
extension/                  the MV3 extension (see extension/README.md)
tests/                      34 plain-node files, `npm test`, no dependencies
prompts/agent-preamble.md   the text taught to the chat model — a product artefact, versioned
assets/                     screenshots of the running extension
```

**`docs/spec/05-the-loop.md` is a sketch, not settled.** It describes the product loop (agent → machine → agent),
batching versus chaining, termination (no `doorstep` block = done; a reused `id` = replay; a failed batch with no
follow-up = ended loudly), and four open questions — long sends, a transcript that claims the user's voice, chain
caps, approval idle timeout. Treat it as something to argue with. The human deferred the chain-prompting shape
explicitly: *"we'll figure this out more in later stages when i provide feedback."* Write sketches, not settled
spec.

---

## 15. If you only remember five things

1. The extension is a **DOM robot with no policy**; all authority belongs to a daemon that does not exist yet.
2. **A send is proven by a new user turn** — nothing else, ever.
3. **The chain must run with the window in the background and no human present.**
4. **Only a live page run counts as verification.** Say what you could not check.
5. **Never display state the product does not have.**
