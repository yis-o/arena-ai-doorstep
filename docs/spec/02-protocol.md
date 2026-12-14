# 02 — Protocol

Two protocols, easily confused. Keep them separate in the code.

> **See also `05-the-loop.md`** — how these two are used together, with a worked
> example. It is a sketch, not settled.

- **A. The model protocol** — how the chat model asks for work. Plain text, inside the conversation.
- **B. The wire protocol** — how extension and daemon exchange messages. JSON, never seen by the model.

---

## A. The model protocol

The model is told (via `prompts/agent-preamble.md`) to emit **at most one batch per turn**, as the last thing in its
message, in a fenced block tagged `doorstep`.

### A batch

````
```doorstep
[
  {"id":"c1","op":"search","handle":"@site","q":"gallery","glob":"*.tsx"},
  {"id":"c2","op":"read","handle":"@site","path":"src/gallery.tsx","lines":[1,80]},
  {"id":"c3","op":"list","handle":"@site","path":""}
]
```
````

Rules:
- JSON array, 1–25 items. More → rejected, with a message saying so.
- `id` is unique within the batch and **must not be reused across turns**; the daemon remembers recent ids and
  rejects replays (models re-emit batches after a hiccup).
- Unknown `op` → that item fails, the rest still run.
- **Never abort the batch on one failure.** Return per-item status and let the model adapt.

### Operations

| op | args | notes |
|---|---|---|
| `list` | `handle, path` | names only, one level, capped at 200 |
| `search` | `handle, q, glob?` | returns `file:line` matches, capped at 50 |
| `read` | `handle, path, lines?` | always a range. No whole-file dumps |
| `read_outside` | `path, lines?` | outside the grant; free, no approval (decision #7) |
| `list_outside` | `path` | one level, for finding things |
| `propose_edit` | `handle, path, old, new` | nothing written; returns a preview + `proposal_id` |
| `apply` | `proposal_id` | writes, after checkpoint |
| `move` / `delete` | `handle, from, to?` | approval required |
| `exec` | `cmd, cwd` | approval always required (decision #9) |
| `request_access` | `handle, path, mode, reason` | starts an approval; returns `pending`, never `granted` |
| `undo` | — | reverts the last checkpoint |
| `receipt` | — | what has been touched this session |

### The response the model receives

A compact JSON array in the same order as the request, wrapped in a fenced block tagged `doorstep-result`:

````
```doorstep-result
[
  {"id":"c1","ok":true,"items":["src/gallery.tsx:12","src/gallery.tsx:44"]},
  {"id":"c2","ok":true,"content":"…"},
  {"id":"c3","ok":false,"error":"NOT_FOUND"}
]
```
````

Error codes are a small fixed set, each with a plain-English sentence the model can act on:

| code | meaning | what the model should do |
|---|---|---|
| `NOT_FOUND` | no such path | list the parent |
| `OUT_OF_SCOPE` | outside `@site` | use `request_access`, or `read_outside` if reading |
| `LOCKED` | another app holds the file | wait, or ask the user |
| `DENIED` | the human said no | stop asking for this in this session |
| `TOO_LARGE` | over the byte cap | read a range |
| `BAD_REQUEST` | malformed item | fix the JSON |
| `DISCONNECTED` | daemon not running / laptop asleep | tell the user, stop retrying |

`DISCONNECTED` matters more than it looks: without it the model retries forever and the chat appears frozen.

---

## B. The wire protocol

Native messaging: 4-byte length prefix, then UTF-8 JSON. The browser handles framing; we handle the envelope.

```json
{ "v": 1, "type": "…", "id": "…", "payload": {} }
```

| type | direction | purpose |
|---|---|---|
| `hello` | ext → daemon | version, extension id; daemon replies with state |
| `turn_started` | ext → daemon | a new assistant message is being generated |
| `turn_finished` | ext → daemon | text of the assistant message, ready to parse |
| `inject` | daemon → ext | text to type into the composer + submit |
| `ui_state` | daemon → ext | what the panel should show (tree, cards, pill) |
| `ui_event` | ext → daemon | the human clicked Run / Skip / Undo |
| `bye` | both | clean shutdown |

Notes:
- `v` is checked; a mismatch fails with a readable message rather than mysterious behaviour.
- `turn_finished` carries **raw text**. The daemon parses. The extension never inspects the batch.
- `inject` is the only way the model hears anything, so it must be idempotent: if the daemon reconnects mid-way,
  it must know whether a given injection already happened. Use a per-turn counter.
- Large reads are chunked: `ui_state` never carries more than ~200 KB; the model's result block is capped at 32 KB
  per batch, with `TOO_LARGE` or truncation markers beyond that.

---

## C. Detecting "the model finished"

This is the fiddliest part of the product and deserves its own section, because getting it wrong corrupts sessions.

Rules of thumb, in order:
1. A stop button that becomes a send button is the strongest signal.
2. The message element's text length stable for N ms is the fallback.
3. A hard timeout (say 90 s of no change) ends the turn as **unknown**, not as finished — never parse a message we
   are not sure is complete.
4. If the page structure is unrecognised, **fail loudly** with a visible banner. A broken adapter must look broken,
   not look idle.

Never: infer completion from the presence of a batch block (it can appear mid-stream).
