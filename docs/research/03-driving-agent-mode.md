# 04 — Driving Agent Mode with a text protocol (and why "batched" is the version that works)

Answering the pushback: *"the agent can type a function call as text just as well as any other model — what's the
issue?"*

Honest answer: **nothing is broken about the idea, and the smartness helps.** Three specific things make it worse
than Direct *as a call-per-turn protocol*, and one of them is fixable in a way that makes Agent Mode the **best**
driver of all. Details below, because the fix changes the shape of the product.

---

## 1. Where Direct and Agent Mode actually differ

In Direct, the conversation contains exactly one set of instructions — yours. There is no competing tool set, one
assistant bubble per turn, and every reply is a potential command. Cheap and unambiguous.

In Agent Mode the model arrives with **a real toolkit** (`bash` in a cloud sandbox, file writes, web fetch, image
gen, connectors, process sessions) and **Arena's system prompt telling it to use them**. Your injected protocol is a
fourth voice competing with three of the platform's own. That produces four failure modes, in descending order of
how much they hurt:

**(a) It will do the work in its own sandbox and call it done.** This is the big one. Ask it to "add lazy loading
to the gallery" and the agent has a `write_file` tool. It will write the file, in the cloud, report success
truthfully — and your actual `~/code/site` is untouched. In Direct the model *cannot* write anywhere, so it has to
ask you. The richer the agent's real tools, the more likely it prefers them over your pretend ones. **Your premise
("the agent is smarter") is exactly why it will pick its own tools over hand-written JSON.**

**(b) You cannot inject mid-turn.** Direct: one reply, you execute, you send the result, the model continues — the
loop is yours. Agent Mode: the orchestrator runs its *own* multi-step loop (plan, tool calls, narration) before it
returns control. Anything it needs from your disk must wait for the turn to end, be injected as a user message, and
then a *new* turn begins. Cost per round-trip: one full turn, not one cheap message.

**(c) There is no single reply to parse.** A turn contains a plan, narration, possibly `ask_user` clarifying
questions, possibly a `present_file`, sometimes "keep working" continuations — and markdown formatted for a human.
Deciding "this text is the instruction, the turn is over" is far more fragile than in Direct, where the reply is one
bubble you can watch settle.

**(d) The protocol preamble is a user message, not a system prompt**, so it competes for attention, needs
re-stating when the context compresses, and can't be made authoritative. (Same problem Direct has — this one is a
tie, worth saying plainly rather than pretending Agent Mode is uniquely worse.)

So: text-protocol-in-Agent-Mode is **not impossible**, and for read/analysis tasks it's fine. It's the *per-call*
granularity that kills it: ~20 tool calls = 20 turns = 20 injected messages, with the agent re-planning each time.

---

## 2. The fix that makes Agent Mode the preferred driver: batch per turn

Since a turn is expensive, stop treating a turn as one tool call. Treat it as **one batch**.

```
agent turn 1 → plan + up to N commands in one fenced block
                    {"doorstep": [ {"op":"search","handle":"@site","q":"gallery"},
                                    {"op":"read","handle":"@site","path":"src/gallery.tsx","lines":[1,80]},
                                    {"op":"propose_patch", ...} ]}
daemon      → executes in order, returns a compact transcript:
                    [ {ok:true, result:…}, {ok:true, result:…}, {ok:false, error:"LOCKED_BY_EDITOR"} ]
agent turn 2 → next batch, informed by real results
```

A 40-step task becomes 4 turns instead of 40. This is the difference between "cute experiment" and "usable". It also
matches how a smart model actually wants to work — plan a batch, look at results, adjust — rather than ping-ponging
one call at a time.

Design rules for the batch protocol:

- **Exactly one batch block per turn**, at the end of the message, in a fenced block with a fixed tag. Parse the
  last valid block only; ignore anything in prose or in an earlier message.
- **Idempotency keys.** Each op carries an id; the daemon returns results keyed by id and refuses replays, because
  models re-emit the same batch after a hiccup.
- **Partial failure is normal.** Never abort the batch on op 3 failing; report per-op status and let the agent
  decide. Aborting loses the agent's plan; per-op errors let it adapt.
- **Cap the batch** (say 25 ops) and cap bytes returned per turn. A batch that returns 400 KB of file content
  wastes the very efficiency you're buying.
- **Feedback on malformed batches** should be one short line naming the offending op, not a lecture. Cheap repair.
- **Repeat the preamble** when context is compressed. ZeroScript re-states its rules via a "Reminder" chip for
  exactly this reason — models forget they have hands in long sessions.

---

## 3. The strongest version: let the agent use its sandbox, apply locally

Recast failure mode (a). The agent having a real sandbox is usually **better** at this job than your PC is:

- It can run `npm install`, `npm test`, a dev server, a browser preview — no Windows confinement problem, no
  AppContainer work, no Job Objects, no "your antivirus is scanning every write."
- Iteration is free and disposable. Blow the sandbox away, start over.
- Nothing half-finished ever touches your disk.

So use it deliberately:

```
daemon  → gives the agent the project (MCP: workspace.tree / workspace.read / workspace.search)
agent   → edits and TESTS in its cloud sandbox until the change works
agent   → emits one unified diff per batch (propose_patch)
daemon  → validates the diff against the real files (hashes, context match),
          applies atomically, checkpoints first, returns a receipt
```

Now the two weaknesses cancel out:

| Problem | Why it stops mattering |
|---|---|
| Agent prefers its own tools | Good — its sandbox is the *right* place to iterate |
| Can't inject mid-turn | It doesn't need to; it has its own copy while it works |
| Exec on Windows is the hardest part | Deferred indefinitely — execution is in the cloud sandbox |
| Local exec is still wanted | L2 rung later, as a separate feature, not a prerequisite |

Real limits, stated honestly: the project has to *get into* the sandbox (fine for text-sized repos, awkward for a
5 GB one — see §4), tests that need your hardware, GPU, licensed tools, or local services won't run there, and a
cloud sandbox can't see `~/code/shared` unless the daemon grants that handle too. For a big monorepo you'd want the
daemon to serve *slices* on demand rather than mirror the whole tree — which is exactly what `workspace.search` +
`read` are for.

This is the version I'd actually build if the goal is "Agent Mode, working, this month."

---

## 4. Getting the workspace in, without GitHub

Options, cheapest first:

1. **Lazy read through the connector** (preferred): daemon exposes `tree` / `search` / `read(range)`. The agent
   pulls what it needs into its sandbox. No bulk transfer, no tunnel bandwidth, no upload step, and the deny-list
   applies per read. Works for any size repo, at the cost of a round-trip per file it decides to open — acceptable
   because batching amortises it (§2).
2. **Upload a zip per session**: user drops a zip into the chat (Arena accepts file uploads), or the daemon serves
   a tarball over the tunnel in one request. Simple, but stale the moment the agent starts; you re-sync by diffing.
3. **Local git + diff transfer**: daemon is a bare repo; agent clones from it through the tunnel, works, and you
   pull the branch. Elegant (uses git's own integrity, no custom sync) and adds a dependency on exposing git over
   the tunnel — fine over HTTPS with a token, not something to do casually.
4. **GitHub as a *mirror***: exactly what you said — project files only. Optional accelerator for people who
   already have repos there; never the foundation.

Option 1 + 3 is the sweet spot: lazy access for exploration, git for bring-down/changes.

---

## 5. So what do you actually run?

| Task type | Best driver | Why |
|---|---|---|
| Explore / explain / review a local project | **Agent Mode, batched reads** | smart model, read-only, no exec needed |
| Refactor with tests | **Agent Mode, sandbox + local apply** | its sandbox is the best place to run tests |
| Something needing *your* machine (real device, GPU, licensed app, local service) | **Direct + extension**, or Agent Mode with `exec` at L3 | the sandbox can't reach your hardware |
| Anything while you're away from the chat | neither — turns are human-started | see doc 02 §1 |
| Publish for strangers | **Direct + extension** | no tunnel, no platform support needed |

Note the pattern: **Agent Mode wins whenever the work is thinking and the sandbox is good enough. Direct wins when
the work needs your physical machine.** That's a cleaner split than "one is better," and it means the answer to
"which mode?" lives in the daemon's routing, not in the user's head.

---

## 6. Concrete experiment, ~1 hour

1. Daemon serves two MCP tools: `workspace.tree` and `workspace.read`. No writes, no exec.
2. Agent Mode, one sentence: *"Use the doorstep connector to explore ~/code/site and tell me how the gallery is
   built."*
3. Watch: does it use the connector, or does it try `bash` in its own sandbox first? **That single observation tells
   you whether the hybrid is viable** — and it's a much better test than arguing about smartness.

If it reaches for its sandbox first, that's not a defeat: it's the signal to build §3 (sandbox + apply) rather than
§2-as-the-whole-product.
