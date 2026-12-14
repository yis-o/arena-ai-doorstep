# 07 — The background-tab check

Run at 0.9.1. This is the one claim in the project that no amount of code reading
can settle: **does a reply that lands while the window is elsewhere still move the
chain forward?**

Everything below exists because a run you *watch* proves the opposite of what it
looks like. With the panel in front of you the timer is unthrottled and every
poll fires on time; the bug this is testing for is invisible by construction.

---

## Before you start

1. Reload the extension in `chrome://extensions` (it should read **0.9.1**).
2. Reload the arena.ai tab, so the new code is the code running.
3. Open the panel (`Alt+Shift+D`) and scroll to the **CHAT ADAPTER** block.
   You should see four new rows: `tab`, `hidden events`, `observer`, `loop`.

If `observer` says **off**, stop — nothing else in this test means anything.

---

## The test

Use a task long enough that the answer cannot arrive before you switch away. The
loop probe is deliberately trivial ("reply with exactly: FOLLOW-UP OK"), which
makes it a *bad* subject here: it finishes in under a second and might land while
the tab still has focus.

**1. Send the task yourself, in the composer:**

```
Count slowly from 1 to 40, one number per line, then write the word FINISHED on its own line.
```

**2. Immediately press `Loop: 3`** in the panel. It arms a chain: after each reply
finishes arriving, the adapter sends `Doorstep loop test. Reply with exactly: FOLLOW-UP OK`
and counts a round only when a new user turn carrying that text appears.

**3. Switch to another window or another tab right away** — before the reply
finishes. Use something you'd genuinely be doing: a different tab in the same
window is fine and is the realistic case, but a **different window** (or another
app in front) is the harsher one. The window must lose focus, not just the tab.

**4. Stay away for at least 40 seconds.** Long enough for the first reply to land,
settle, be reported, and for the first follow-up to be sent and answered.

**5. Come back and press `Copy trace`** in the panel, then paste it here.

---

## What counts as a pass

Not "it looked right when I came back". The trace has to show **work that
happened while the page was hidden**:

| In the trace | Means |
|---|---|
| `hiddenEvents` greater than 0 | something ran while the tab was hidden — the actual claim |
| `events` containing `report` with `"vis": "hidden"` | the reply was noticed while you were away, not when you returned |
| `events` containing `send` with `"vis": "hidden"` **and** `"confirmed": "user turn"` | the chain continued **from the background**. This is the one that matters |
| `follow.sent` = 3, `follow.loop` = false | three rounds completed unattended |

The distinction that decides it: if every event says `"vis": "visible"`, then the
adapter only did its work at the moment you came back — which is 0.9.0's fix
working as a *catch-up*, not as a background chain. Useful, but not the claim.

## What counts as a fail

- `observer: off` — the observer never mounted; the test could not run.
- No `report` event at all after 40 s away — the reply was missed entirely.
- `report` present but every `vis` is `visible` — it waited for you.
- A `send` that never reached `confirmed: "user turn"` — the send path broke in the
  background, which would be a *second*, separate defect.

---

## If it fails, this is what to grab

Both of these, in this order:

1. **`Copy trace`** — the events with their visibility.
2. **`Copy page snapshot`** — not for the DOM, but because it captures the page as
   the adapter sees it at that moment.

Then paste a plain description of what you saw happen in the chat: how many
FOLLOW-UP OK replies appeared, whether the numbers 1–40 finished first, and
whether anything was typed into the composer and left there.

Do not reload the page before copying the trace — the events are in memory and a
reload loses them.

---

## Why this test is worth the trouble

The chain is supposed to run without a person present. That is the product. If it
only works while being watched, it is a demo — and it is a demo that fails in the
one situation it was bought for: you gave it a task and went to do something else.

0.9.0 replaced the polling loop with a `MutationObserver` because that is the part
that survives throttling. 0.9.1 added the trace because a fix nobody can check is
a fix that gets taken on faith, and this project has been burned by exactly that
twice.

---

# Run 1 — 2026-12-14 06:16–06:19, on 0.9.1

**Result: inconclusive for the question asked, and it found a serious defect on
the way.**

## What the trace proves

```
06:18:24  visibility hidden
06:18:41  report   12 chars                    HIDDEN   <- a reply noticed while away
06:18:59  visibility visible                            <- the user came back
06:19:01  send     COMPOSER_CLEARED_UNPROVEN   visible
06:19:01  follow-up "retrying" (tries 1)       visible
06:19:01  visibility hidden
06:19:06  candidate turn#01a27334             HIDDEN
06:19:07  report   12 chars "FOLLOW-UP OK"    HIDDEN   <- a reply arrived while away
06:19:38  visibility visible                            <- nothing happens
06:19:45  trace shows sent: 0, reason: CANCELLED
```

**Detection in a background tab works.** Two replies were noticed, read and
reported while `visibilityState` was `hidden`, 16 and 6 seconds after the tab lost
focus. That is the claim 0.9.0 was built for, and it holds.

**The chain still did not run, for a different reason.** No send ever happened
while hidden, so this run says nothing about whether a *send* works in a
background tab. The one send attempt happened at 06:18:59, one second after the
tab became visible again.

## The defect that stopped it

The send at 06:19:00 emptied the composer, but no new user turn carrying our text
was seen within 1200 ms, so it was reported `COMPOSER_CLEARED_UNPROVEN` and
queued for retry. Then:

- `attemptFollowUp()` was only called at the **end** of `autoTick`, after a new
  reply had been reported;
- the reply to that message arrived at 06:19:06 and was read — but a report never
  fires twice for the same message;
- so the retry waited for a second reply that could only arrive if the retry had
  sent something.

The queue stalled on its own failure. The code comment said "the next tick
retries"; the next tick reached that line only when a report happened, which is
the one thing that could not happen again.

**It also appears the message went out anyway.** The reply at 06:19:06 answers
*"Doorstep loop test. Reply with exactly: FOLLOW-UP OK"* — the text of the send
reported as unproven. So `COMPOSER_CLEARED_UNPROVEN` was wrong: the send worked,
and the transcript rendered slower than the 1200 ms window.

That makes the retry dangerous as well as useless. Retrying a message that already
went out produces a duplicate turn. This session's transcript already contains
repeated identical prompts and follow-up-looking replies from before v0.8.6:
duplicate sends are not hypothetical here.

## Fixed in 0.9.2

1. **The queue is pumped from the top of every tick**, before any early return —
   no reply node, no composer, unknown page. Driven by `RETRY_GAP_MS` (3 s), not
   by an unrelated event.
2. **`SEND_VERIFY_MS` 1200 → 2200**, and a last look for the matching turn before
   declaring a send unproven.
3. **Before any retry, check whether a previous attempt already landed**
   (`matchNewUserTurn(follow.mark, text)`). The queue remembers where the
   transcript started, so history cannot be mistaken for our delivery.
4. **Round bookkeeping lives in one function** (`confirmedSent`), reached by every
   path that concludes "our text is in the transcript" — watched live, or found
   afterwards. Two copies of that logic is how `sent` and `step` drift apart.

## What run 2 needs to answer

The same procedure, but the question is now narrower and the answer has to be a
`send` event with `"vis": "hidden"` **and** `"confirmed": "user turn"`. Run 1
proved reading works in the background; it did not prove sending does.

One practical note from run 1: the tab came back to visible at 06:18:59, which is
why the only send attempt was not a background one. Staying away through the first
send is worth doing deliberately — the send happens about 20 seconds after the
reply, not immediately.


---

# Run 2 — 2026-12-14 06:25–06:27, on 0.9.2

**Result: the loop reported three sends. It made one.**

```
06:26:27  loop armed (3 rounds)              visible
06:26:28  send confirmed "user turn" (60 ms) visible   <- the one real send
06:26:28  loop "waiting", step 2, sent 1
06:26:29  visibility hidden
06:26:30  follow-up "already delivered"      HIDDEN    <- no new turn exists
06:26:30  loop "waiting", step 3, sent 2
06:26:33  follow-up "already delivered"      HIDDEN    <- no new turn exists
06:26:33  loop "done", sent 3
06:26:34  report "FOLLOW-UP OK"              HIDDEN
```

The transcript from the same moment holds **one** `Doorstep loop test. Reply with
exactly: FOLLOW-UP OK` user turn. `sent: 3` is false.

## Two things this run did establish

**0.9.2's fix works.** The first send was confirmed in 60 ms, not left waiting —
the 2200 ms window and the pump change are sound, and the loop advanced
immediately instead of stalling as it did in run 1.

**The background-tab question is still unanswered for sending.** The only real
send happened at 06:26:28, one second *before* the tab was hidden. Nothing was
typed or clicked while hidden. So runs 1 and 2 both fail to test the thing they
were built for — once because the send was too late, once because it was too early.

## The defect

`follow.mark` records where the transcript started when a queue is armed, so that
history cannot be read as our own delivery. It was never moved after a send. On
round two the duplicate guard therefore found **round one's message**, concluded
"already delivered", and incremented the round counter without touching the
composer. Round three did the same. Six seconds, two phantom rounds.

This is the guard I added at 06:19 to stop duplicate sends. It stopped all sending.

## Fixed in 0.9.3

- `follow.mark` moves forward on every delivery, so the guard only ever looks at
  turns that appeared *after* the last thing we sent.
- The trace carries `turnsInTranscript`: matching user turns counted from the page.
  A trace where it sits below `follow.sent` is a contradiction the reader can see
  without trusting us. `decisions.md` #24.

## What run 3 has to do differently

Runs 1 and 2 each failed the timing in opposite directions, so the procedure needs
to make the window explicit rather than leave it to chance:

1. Arm the loop while the tab is **visible**, and let the first send happen there.
   Watch it reach `send confirmed "user turn"` in the trace.
2. **Wait for `loop "waiting", step 2`** — that is the loop now waiting on a reply.
3. Only then switch away, and stay away for **60 seconds**.
4. Come back and read `turnsInTranscript` **before** `follow.sent`. If the loop
   really ran in the background, both are 3 and the sends are marked `"vis": "hidden"`.

The pass condition is now two independent numbers agreeing: three sends in our
bookkeeping, three matching turns in the page.
