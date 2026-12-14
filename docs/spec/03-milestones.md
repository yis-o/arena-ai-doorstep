# 03 — Milestones

Each one is usable on its own. Don't start the next until the previous is boring.

**Progress:** M0 done. The chat adapter ("step 3a" in the README), which M1
assumed, is also done — reading a reply and sending one are both verified, and a
3-round chain runs unassisted. M1's remaining half is the daemon.

---

## M0 — The panel exists ✅

**Goal:** prove we can own real estate on the page and survive it re-rendering.

**Build:** extension that mounts a closed-shadow-root panel under `document.body`, showing a hard-coded tree.
Panel hides when Arena's sidebar opens; status pill stays. Nothing else.

**Done when:**
- the panel appears on arena.ai and looks like the mockup
- switching Arena's sidebar open/closed hides and restores it cleanly, 20 times in a row
- a page reload restores it

**What could go wrong:** Arena re-renders and removes our node. Mounting under `body` + a `MutationObserver`
re-attach is the fix; if that fails repeatedly, this milestone is where we find out, cheaply.

---

## M1 — It can see your folder

**Goal:** read-only, one folder, end to end. **This is the real prototype.**
*Adapter half done; daemon half is next.*

**Build:**
- daemon: config with one grant (`@site` → a real path), `list` / `search` / `read`, native messaging host
- extension: DOM adapter (read last message, type + submit, detect completion) — Agent Mode, which is the only mode
- the preamble, injected as the first message of a session
- the panel shows the real tree

**Done when:**
- you ask "how is the gallery built?" in a normal chat and the answer contains details that could only come from
  your file
- the panel shows what was read, and the receipt line is accurate
- nothing anywhere is written to

**Explicitly not in M1:** writes, `exec`, approvals, undo, whole-PC reads.

---

## M2 — It can propose changes

**Goal:** the first time it changes something, you approve it first.

**Build:**
- `propose_edit` + `apply` with checkpoints
- the approval card, the amber pill, the queue
- `undo`
- the receipt at end of turn

**Done when:**
- a change lands on disk only after a click
- `Undo` restores the file byte-for-byte
- killing the daemon mid-turn leaves no half-written file

---

## M3 — It can run commands

**Goal:** the useful, slightly scary one.

**Build:**
- `exec` behind an always-required approval, with the exact command shown in monospace
- output capture, timeout, cancellation
- process cleanup so nothing outlives the session

**Done when:**
- `npm test` runs and the model sees real output
- a command that would delete outside `@site` is visibly labelled as such before you approve it
- cancelling leaves no orphan processes

**Not in M3:** unattended execution. Ever, for now.

---

## After M3, in rough order

| | |
|---|---|
| Whole-PC reads (`read_outside`, `list_outside`) with the vague visit log | decision #7, #11 |
| Second provider adapter (the first one taught us what varies) | |
| Packaging: signed installer, per-user, no admin | |
| The divergence mark (`≠`) between your disk and Arena's copy | |
| Any native integration, if Arena ever ships one | |

---

## The order that matters

**M1 before everything.** If M1 is not genuinely useful, the rest is decoration. Build it, use it on your own
folder for a week, and let that decide whether M2 is worth it.
