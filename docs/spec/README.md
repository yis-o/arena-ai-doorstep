# Specification

What to build, for whoever builds it. Written to be followed, not admired.

**Starting from nowhere? Read [`../../MASTER-PROMPT.md`](../../MASTER-PROMPT.md) first** — it is these documents
plus the decisions, the traps and the adapter's hard-won details in one pass, written for an AI taking over.

| File | What's in it |
|---|---|
| [`01-architecture.md`](01-architecture.md) | The pieces, how they connect, what runs where |
| [`02-protocol.md`](02-protocol.md) | The text protocol the model uses, and the messages between the pieces |
| [`03-milestones.md`](03-milestones.md) | M0 → M3, what "done" means at each step |
| [`04-open-questions.md`](04-open-questions.md) | What is still genuinely undecided |
| [`05-the-loop.md`](05-the-loop.md) | The chain-prompting cycle, by example — **sketch, under discussion** |

## The shape, in six lines

```
  Arena page
  ┌─────────────────────────────────────────┐
  │  chat         [ Doorstep panel ]        │  ← extension: DOM adapter + panel
  └─────────────────────────────────────────┘
                     │ native messaging (browser-launched, origin-checked)
  ┌─────────────────────────────────────────┐
  │  daemon: policy · handles · checkpoints  │  ← the arbiter
  └─────────────────────────────────────────┘
                     │
              your disk (read: anywhere · write: @site)
```

## The rules a builder must not break

1. **No socket.** The browser launches the daemon via native messaging. Do not add a localhost WebSocket.
2. **The extension is dumb.** It reads one message, types one message, and reports completion. It holds no policy,
   no loop, and no tool schemas.
3. **The daemon trusts nothing it receives.** Everything arriving from the page is untrusted text.
4. **The page never learns a real path.** Handles only.
5. **Nothing is written without a checkpoint first.**
6. **Status is visible when the panel is hidden.** See `../decisions.md` #10.
