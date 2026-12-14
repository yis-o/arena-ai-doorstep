# 06 — Step 3a: the chat adapter, release by release

Kept because the *order* of these findings is the useful part. Each entry is what
the live page actually did, not what the docs predicted. Anything that was tried
and abandoned is here so it does not get tried again.

The short version: reading a reply took six releases because Arena renders the
answer, the model's reasoning, and the user's own prompt with the same markup.
Sending a reply took nine because I kept trusting signals that looked like
success.

---

## Reading

### 0.6.x — scoring, and why it was the wrong layer

Scored candidate nodes by size, markdown, position, and a few other signals. It
mostly worked and failed in ways that were hard to explain: an older reply with
better markdown would beat the newest one; the user's own prompt would be read
as an answer.

The fix was not a better score. The page had been publishing
`data-agent-transcript-message` on every turn the whole time. Six releases were
spent on heuristics for information that was in an attribute.

**Lesson: look for the page's own vocabulary before inventing one.**

### 0.7.0 — structured turns

`findLastReply()` now takes the last `[data-agent-transcript-message]` that does
*not* contain `[data-user-message-layout]`. Scoring remains only as a fallback
for the case where no structured turns exist at all, and the two paths are kept
separate — mixing them meant the same node could be read one way on one poll and
the other way on the next.

### 0.7.1 — steps are not answers

Agent Mode emits a transcript turn for reasoning and tool use, not just for
replies. A turn whose remaining text is empty after stripping is a step, so it
reports nothing.

First attempt was a whitelist of status phrases ("Searched the web", "Thought for
N seconds"). It failed because Arena renames and translates those rows — the
tester's UI is in Russian. **A word list is the wrong layer for a structural
problem.**

### 0.7.2 — structural exclusion

Instead of matching words, skip by shape: `button`, `[data-state]`
(Reasoning is a Radix accordion), `[data-user-message-action]`, `[data-slot]`,
`role="status"`, `aria-hidden`. `answerText()` reads the outermost prose and
`[data-code-block]` elements of a turn and refuses prose that lives inside a
button or an accordion.

### 0.7.3 — arming must not report history

The adapter was armed mid-session and immediately handed over a 1175-character
message that had been on screen for minutes. `baseline()` marks every assistant
turn currently visible as already reported; arming and enabling auto both call
it.

### 0.7.4 — always on

Arm and Auto were buttons the user had to find. With them, an adapter that was
switched off looked identical to one that was broken, and that hid real bugs.
Both are gone; the panel boots armed and watching.

---

## Sending

This is where most of the time went, and all of it was one mistake repeated in
different clothes: **accepting a signal that looks like success without
establishing that it is.**

### 0.7.5 — dispatch Enter

`pressEnter()` returned `true` when `dispatchEvent` did not throw. The log said
`SENT via execCommand` while the text sat in the composer. Reported by the user,
not by the code.

### 0.7.6 — verify by reading the composer

Send, then check the composer is empty; treat a disabled button as a refusal;
requeue rather than drop a failed follow-up.

Still wrong, because of the next two entries.

### 0.7.7–0.7.9 — the feedback card

Arena asks "was this task done successfully?" after every reply, and it takes
over the composer. Closing it (✕ / Esc) answers nothing — it is "not later", not
a vote — so the extension closes it automatically and never touches `Да`, `Нет`
or `Продолжить работу`.

Three tries were needed to find it:

1. `[role="dialog"]` — it has no role. Found nothing; the counter stayed at 0.
2. Found by its vote buttons, taking the *innermost* common ancestor. That is the
   `divide-y` list the votes live in, and the ✕ is in the header above it.
3. Correct: `[data-perf-target="review"]`, published all along. Otherwise:
   outermost ancestor that still holds the votes, and match the close control by
   substring so `Close review panel` matches.

**Lesson: when the page publishes an attribute, use the attribute.**

### 0.8.0 — page snapshot

Every one of the above was found by guessing at markup. `Copy page snapshot`
dumps the live anatomy as text: the composer's ancestor chain, the buttons near
it with their boxes and computed styles, the review panel, the last five
transcript turns, every `data-*` attribute on the page, and every visible button
with its label.

This is the single most useful thing built in the whole step, because it turns
"I think the page looks like this" into something checkable.

### 0.8.1 — two bugs found by measuring

- `new KeyboardEvent('keydown', { keyCode: 13 })` produces `keyCode: 0`. The
  constructor ignores `keyCode` and `which`; ProseMirror keys off `keyCode`. Every
  "Enter" dispatched for six releases was a keypress of code 0.
- The send check ran on the same tick as the send. Sending is a React round trip,
  so the composer was always still dirty.

### 0.8.2 — a false positive, and an apology

The log said `SENT · emptied: true · ms: 50`. It was wrong. The user had sent
that message himself, with extra words typed around the pasted text.

An empty composer is not proof of anything: it empties for two opposite reasons —
the message was submitted, or ProseMirror discarded text it never knew about.
Reading an empty box cannot distinguish them.

This is the entry to reread before trusting any new check.

### 0.8.3 — chain-prompting

The loop. Only safe to build after 0.8.2, because a loop that cannot tell a sent
message from a typed one counts its own retries as rounds.

One round = one new reply, then one verified send. The round counter advances only
after a send is confirmed.

### 0.8.4 — the only honest proof

Success is a **new user turn whose text is ours**. Anything else is reported as
`COMPOSER_CLEARED_UNPROVEN`, `STILL_IN_COMPOSER`, or `TEXT_REJECTED`, and retried.
Insertion is re-checked after ~1.2 s: if the editor has dropped the text, that is
`TEXT_REJECTED`, not a send.

### 0.8.5 — the paste was never the problem

Correcting 0.8.4's over-correction: the paste works. The text is visibly in the
editor and reaches the model once a human presses send. Only the press was
broken. The two halves were being conflated in both directions.

Also removed two genuinely dangerous lines: `document.execCommand('selectAll')`
selects the *page*, not the editor, and the `insertText`/`delete` that followed
would have replaced the document.

### 0.8.6 — the loop worked once because a one-shot replaced it

`Loop: 3` armed, then `Follow-up: one` was pressed seconds later and overwrote
the loop's state with a single-shot. One send, then silence — logged as a normal
`follow-up queued`, so nothing looked wrong.

Every follow state is now built by one constructor so every field always exists,
and neither control can silently replace the other.

### 0.8.7 — 3 of 3

```
22:49:45  send  confirmed: user turn  → round 2 of 3
22:49:50  send  confirmed: user turn  → round 3 of 3
22:49:56  send  confirmed: user turn  → done, sent 3
```

Three sends, each proven by a new user turn, each answer read back.

One correction to my own reporting: the press record read `buttons: []` on every
*successful* send, because it used a different lookup than the click did. The
report described something other than the code's behaviour — the same error as
0.8.2, in miniature.

---

## What the code does now

```
autoTick (every 150 ms)
  ├─ close Arena's review panel if present
  ├─ find last assistant turn  ([data-agent-transcript-message], no user layout)
  ├─ answerText() → structural skips → one report per turn, once
  └─ if a follow-up or loop round is queued → sendNow()

sendNow()
  ├─ insert: execCommand, verified by reading the editor back
  ├─ settle 1.2 s: does the editor still hold it?  no → TEXT_REJECTED
  ├─ press: send button if found, else Enter with keyCode forced to 13
  └─ verify 1.2 s: a NEW user turn containing our text?
        yes → SENT · no → COMPOSER_CLEARED_UNPROVEN, retried
```

## Carried forward

- Do not infer a mechanism from a symptom. Ask for a report first.
- Do not accept "the box is empty" as "it sent".
- Two code paths that measure the same thing differently will disagree, and the
  report will be the one that is wrong.
- If the page publishes an attribute, use it instead of a class name.
- A test written against an invented DOM proves the invented DOM is consistent
  with itself; it does not prove the page works.
