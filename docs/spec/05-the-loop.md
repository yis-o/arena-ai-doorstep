# 05 — The loop, by example

**Status: sketch.** This is the clearest statement of what the product *is*, written
down so it can be argued with rather than re-derived. Nothing here is locked; the
protocol in `02-protocol.md` and the decisions in `../decisions.md` still win where
they disagree.

---

## The one-sentence version

You give a task once. The agent works it out step by step, asking your machine for
what it needs, and each answer comes back as the next thing it reads.

---

## The loop must not need you

**Correction, from the user:** the loop "is supposed to simulate how an agent
works multistep, so no human input is required (just like Claude Code — you give
it a task, it does it for you)."

The walkthrough below pauses for a click at turn 5. That pause is an **approval
of a write**, not a step in the loop. Nothing else may stop the chain:

| Needs you | Does not need you |
|---|---|
| approving a write or a command (`move`, `delete`, `exec`, `apply` outside `@site`) | every read, search, list, propose |
| deciding to stop | the next turn in the chain |
| being at the keyboard | the chain continuing while you are in another window |

So the default experience is: **type the task, walk away, come back to a
finished job and a receipt.** A chain that needs a click every turn is a chain
that has been designed wrong.

**This has a hard technical requirement.** Browsers throttle timers in
background tabs, and the adapter is a polling loop — so before 0.9.0 the chain
would have stalled the moment you switched windows, and looked perfectly healthy
whenever you looked back. Detection now runs on a `MutationObserver` (not
throttled) with polling as a slow safety net.

**The open question that follows from this:** should approvals block the chain, or
queue? Blocking is honest — the job is genuinely waiting on you. Queueing means
the job keeps running read-only work while the write waits, which is faster but
much harder to reason about. Not decided.

## Why it is not "the agent writes prompts to itself"

That framing suggests the loop is **agent → agent**, and invites the failure mode
where an agent decides its own work succeeded. Here every cycle is
**agent → your machine → agent**. The middle step is real data the agent did not
write.

Two consequences worth keeping in mind:

- **It cannot fake progress.** `apply` returns a result. If it failed, the agent
  receives `{"ok":false}` and has to say so.
- **It can be interrupted safely**, because pauses happen between turns, at points
  where the state is consistent.

---

## A session, turn by turn

**You**, once: *"Why does the gallery on my site look broken?"*

The agent does not know your files exist yet.

**Turn 1 — find it**

> I'll start by finding the gallery code.
> ```doorstep
> [{"id":"t1","op":"search","handle":"@site","q":"gallery","glob":"*.tsx"}]
> ```

**Turn 2 — the machine answers**

> ```doorstep-result
> [{"id":"t1","ok":true,"items":["src/gallery.tsx:12","src/gallery.tsx:88"]}]
> ```

This is the "prompt to itself" — except it is a result, in the same order as the
request, with a fixed set of error codes.

**Turn 3 — now it can batch, because it knows the names**

> Two hits. Reading both.
> ```doorstep
> [{"id":"t2","op":"read","handle":"@site","path":"src/gallery.tsx","lines":[1,80]},
>  {"id":"t3","op":"read","handle":"@site","path":"src/gallery.tsx","lines":[85,120]}]
> ```

**Turn 4 — it proposes, nothing is written**

`propose_edit` returns a preview and a `proposal_id`. The file on disk is untouched.

**Turn 5 — a write needs a click, so the chain pauses**

```
┌──────────────────────────────────┐
│  RUN THIS?                       │
│  gallery.tsx                     │
│  - width: 100%;                  │
│  + width: max-content;           │
│  [ Run ]   [ Skip ]              │
└──────────────────────────────────┘
```

You press **Run**. The daemon checkpoints the file, applies the patch, and injects
`{"id":"t5","ok":true}`. The chain resumes.

**Turn 6 — the chain ends by itself**

> That should fix it. The grid was collapsing because the container had
> `width:100%` inside a flex row.

No `doorstep` block. **No block means the agent has nothing further to ask for.**

---

## Batching versus chaining

Both are allowed; they answer different questions.

| | Use when | Example |
|---|---|---|
| **Batch** (many ops, one turn) | you already know what you need | read pages 1–80 and 85–120 together |
| **Chain** (one op, wait, then next) | you are still finding out | you cannot read a file until search names it |

> Batching is for known work. Chaining is for discovery.

The protocol caps a batch at 25 operations. It does not cap the chain — see
"Open questions".

---

## Where each part lives

```
extension   reads the finished turn → turn_finished (raw text) ──→ daemon
daemon      parses the batch, executes, builds the result
            ←── inject (result block)
extension   types it, presses send, verifies a user turn appeared
```

The extension never parses an operation. It moves text. **The loop, the policy, and
the "does this need a click" decision are all daemon-side.** That is why the panel's
`Loop: 3` is a probe and not this feature: it sends text the extension wrote, to
text the extension can predict.

---

## Termination

Silence is ambiguous — "finished" and "stuck" look the same from outside. So the
chain ends, but the panel says which:

| Turn outcome | Reading | What happens |
|---|---|---|
| `doorstep` block present | wants work | execute, continue |
| no block, nothing failed | finished | chain ends, panel: *"no further work requested"* |
| no block, after a failed batch | probably stuck | chain ends **loudly**, last error surfaced |
| an `id` seen before | re-emitted after a hiccup | rejected as a replay, not executed twice |

The replay case is the dangerous one: a duplicated batch in a chain means a
duplicated `apply`.

---

## Open questions

1. **Long sends.** Everything so far has been tested with ~57 characters. A
   25-operation result block is 2–10 KB into an editor with
   `max-h-[40vh] overflow-y-auto`. **Test this before building any of the above** —
   if it fails, results must be chunked or written to a file, and the protocol
   changes shape.
2. **The transcript lies about who spoke.** Every injected message renders as your
   turn, because from Arena's point of view you typed it. Options: a visible marker
   (`⤶ …`), rely on the panel's own record, or keep chains short.
3. **Chain cap.** No limit is specified. Something like 8–12 turns with a visible
   counter seems right, but it should be a consequence of a real task, not a guess.
4. **Idle timeout on an approval.** How long the chain waits for a click before
   injecting `DENIED` and ending. Five minutes is a placeholder.
