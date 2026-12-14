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
