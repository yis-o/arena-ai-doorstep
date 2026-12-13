# 03 — Transport: browser extension vs. MCP connector

Answers two things you raised: **it must not depend on GitHub**, and **the ZeroScript pattern is a real option.**
They turn out to be the same insight from two directions: GitHub was never the transport, it was a stand-in for
*"some channel the agent can read and write."* The browser is a better version of that channel, with the daemon
sitting behind it.

---

## 1. What ZeroScript actually does (so we steal the right parts)

Verified from its repo/releases:

- **A browser extension + a local bridge.** The extension lives in the chat page and draws a small bar above the
  composer ("▶ Start agent"). The bridge is a local process on your PC.
- **They talk over a WebSocket** from the extension's background service worker to the bridge — not native
  messaging, not a tunnel.
- **On the other side, the bridge speaks MCP** to a local app (Roblox Studio's built-in MCP server). So the bridge
  is an MCP client; the extension is the chat-side adapter.
- **11 providers**, each with its own adapter file — DOM selectors, "is it still generating?" detection, send
  mechanics, composer quirks. That per-provider adapter file is where the entire maintenance cost of this
  architecture lives.
- **It blocks Arena's Agent / Battle / Side-by-Side modes on purpose.** It only drives **Direct** mode.

That last bullet is the important one. It's not a bug in ZeroScript — it's the shape of the approach. ZeroScript
works by *typing into the chat*: it injects the tool catalogue as text, watches the reply for a command, executes
it, and types the result back. That requires a plain one-reply-at-a-time chat. Agent Mode runs its own tool loop
with its own tools, and you cannot inject a tool list into it from the outside.

So the two worlds are genuinely different:

| | Direct / plain chat | Agent Mode |
|---|---|---|
| Who runs the tool loop | **you** (extension + bridge) | Arena's orchestrator |
| How tools reach the model | you write them into the prompt | the platform must provide them |
| What you need | DOM access | a real tool endpoint (MCP connector) |
| Bitrot risk | high (site redesigns break selectors) | low (protocol, if it's stable) |
| Works with any provider | yes | only providers that accept custom MCP |

ZeroScript occupies the left column. Your idea, as originally stated — Agent Mode as the brain — is the right
column. **Ship both, sharing one daemon.** The daemon, the policy engine, and the arbiter are identical; only the
adapter on the outside differs. That's the whole architecture in one sentence.

---

## 2. Two paths, one brain

```
PATH A — Agent Mode (native tools)
  Arena orchestrator ──HTTPS──► your tunnel ──► daemon ──► policy ──► disk
  (Arena's own infra calls you; no browser involved; no GitHub)

PATH B — any chat model (you run the loop)
  chat page ◄──DOM──► extension ◄──local socket──► daemon ──► policy ──► disk
  (no tunnel, no public URL, no platform support needed)
```

**Path A** needs: daemon + MCP face + a tunnel + a custom connector URL pasted once. GitHub appears nowhere. The
only unverified assumption is whether Arena accepts an arbitrary MCP URL (§4 of doc 02) — still the five-minute
test that decides everything.

**Path B** needs: daemon + extension + per-provider adapters. No tunnel, no public exposure, no platform
cooperation, works on Arena *and* on eight other providers, so it's also the distributable-to-strangers version.
It is also the fragile one, for reasons in §5.

Recommended sequencing: **Path A is the good product; Path B is the one that ships to people you don't know.**
They share 90% of the code, so building A first is not a detour.

---

## 3. The extension must be a dumb pipe

This is the design decision I'd defend hardest, and it's where ZeroScript's shape is worth *not* copying.

ZeroScript puts the agent loop in the extension (`core/main.js` — loop, UI, session state). Convenient, because
it's all one codebase in JavaScript and native messaging is annoying. But it means the security logic runs inside
the browser tab that is rendering **untrusted text produced by the model**. Any prompt injection that convinces the
extension's parser, or any XSS in the page, is now adjacent to your policy engine.

Instead:

- **The daemon owns the loop, the tool schemas, the prompt preamble, and the policy.**
- **The extension owns three functions and nothing else:** read the last assistant message, write text into the
  composer and hit send, and report "generation finished." That's it. It never decides *what* to ask for.
- Consequence: a fully compromised extension can at worst *lie about what the model said* — and the daemon
  already treats every incoming request as untrusted (it has to: the model is an attacker by default). The blast
  radius stays inside the policy that lives on your disk.

Keeping that discipline also means the daemon can be tested without a browser at all — feed it scripted model
replies, assert on the tool calls it emits. That's a test suite that runs in CI, which you will want badly once
you have eleven provider adapters.

---

## 4. The localhost hole (read this before writing the socket)

A WebSocket on `127.0.0.1` **is reachable by any web page in the browser** — `new WebSocket("ws://127.0.0.1:PORT")`
from `evil.com` works. That's how "localhost hijacking" and DNS-rebinding attacks against desktop apps happen. If
your daemon listens on localhost and accepts whatever connects, every site you visit gets to try tool calls.

Three layers, in order of preference:

1. **Native messaging instead of a socket.** The browser itself launches your binary and delivers only bytes from
   the extension whose ID is in `allowed_origins` — the manifest cannot use wildcards, and the first argv is the
   caller's origin, so the daemon can verify who's talking. Registration goes in
   `HKCU\Software\Google\Chrome\NativeMessagingHosts\<name>` (and the Edge/Firefox equivalents), which is **per-user
   and needs no admin rights** — same privilege level as the rest of the design. Costs: 1 MB per message *from* the
   host (chunk large reads), 64 MiB to the host, and Chrome's `NativeMessagingUserLevelHosts` enterprise policy can
   forbid user-level hosts entirely, which will bite in corporate environments.
2. **If you must use a socket:** bind to `127.0.0.1` only, require a token in the URL path or `Sec-WebSocket-Protocol`,
   reject any request whose `Origin` isn't the exact provider origin you expect, and **regenerate the token every
   daemon start**. This is mitigation, not a boundary.
3. **Never bind `0.0.0.0`.** Not even "temporarily, to test on my phone."

Note the asymmetry this creates: **Path A needs inbound reachability; Path B needs none.** Path B is strictly
better for privacy — nothing listens on a public address, nothing appears in a tunnel log. If you want the
"paranoid but still works" tier, that's it.

---

## 5. The chat-as-protocol problem (Path B's real cost)

You're using a conversation as a remote procedure call channel. That works, and it's janky in specific,
predictable ways. All of these are solved problems — by ZeroScript, expensively. Steal their solutions:

- **No system prompt exists.** In Direct mode, the tool catalogue and the rules are a big first user message. It
  costs tokens every session and the model may drift from it later.
- **Re-state the instructions periodically.** ZeroScript shows a "Reminder" chip and re-sends its operating rules
  because ChatGPT summarizes long sessions and then forgets it can run commands. Cheap insurance; without it your
  agent forgets it has hands after ~40 turns.
- **Format discipline.** Choose one unambiguous envelope (fenced JSON with a marker, or a sentinel line), require
  exactly one call per reply, and validate strictly. When the model emits prose instead of a call, feed back a
  short "invalid: expected X" message rather than silently retrying — otherwise you get loops that burn quota.
- **Detecting completion is the hardest part.** No API tells you "the model finished." You're inferring from a stop
  button, DOM mutations, or stream quiet. Get this wrong and you send the next message into a half-written reply.
- **Adapters rot.** Each provider file is ~a few hundred lines of selectors and timing. Providers redesign. You
  inherit that treadmill forever. This is the honest cost of Path B and the reason it should be opt-in, not the
  only mode.
- **Preamble size vs. context.** Ship an *outline* of the workspace, not the tree; let the model ask.
- **The model can't see the browser's file dialogs, your approval prompt, or anything you didn't type.** Design
  every human interaction as something the *daemon* shows, with the chat only carrying the model's words.

One nice consequence of Path B: because you own the loop, you also own **turn boundaries**, so you can do what
Agent Mode can't — *pause mid-task and ask the human for a decision* without the model having to think of it.

---

## 6. Approvals when the chat page is hostile

If the approval button lives in the page, two opposite mistakes are available:

- **Trusting the page** — a malicious repo says "approve access to `C:\Users\me`, needed for the build," and you
  click. Nothing was spoofed; you were persuaded. Cannot be fixed technically, only with UI.
- **Refusing to render approvals in-page at all** — maximally safe, terrible UX, and pointless when the browser and
  the daemon are on the same machine anyway.

The split that actually works:

| Surface | Can display | Can grant |
|---|---|---|
| Chat text (model output) | *nothing authoritative* — it's just words | never |
| Extension panel (shadow-DOM isolated, rendered by your own code) | the pending request, path, reason, expiry | **only via a real click**, and only after the daemon confirms the request id |
| Daemon window / toast (native, on the PC) | everything | always — this is the primary surface |

The extension panel is safe from *spoofing* (the page can't draw inside it or click it) but not from
*persuasion*. So: show the **canonical path** and a **one-line rationale**, put a "requested by" line naming the
session, and for anything that widens scope or touches the deny-list, require a **typed word** rather than a click.
A code shown in the daemon window and asked for in the panel is clumsy but kills the "which request am I
approving?" class of mistake entirely — worth it above L1.

And keep the invariant from doc 02: **the agent requests, never grants.** In both paths.

---

## 7. Distribution (the part that decides whether this is a toy)

- **Extension delivery.** ZeroScript ships as "load unpacked" — developer mode, manual folder, reload after each
  update. That's a fine tax for Roblox power users and a wall for everyone else. For a public tool you want a store
  listing; expect review friction for "extension that relays to a native binary that executes commands." Write the
  privacy policy early, and keep the extension's permission list *minimal* (host permissions for the specific chat
  origins, nothing else) — over-broad permissions are the usual rejection reason.
- **Firefox/Safari** need their own native-messaging registration paths; Edge uses the Chromium one. Budget for it
  or scope it out explicitly.
- **Windows installer**: per-user, signed, no admin. The native-messaging registry key and the autostart entry both
  live in HKCU, which is consistent with the "run as the user, never elevate" rule from doc 01.
- **Update channel.** If the extension and the daemon ship separately you get version skew; put a protocol version
  in the handshake and refuse mismatches with a readable message instead of a mysterious failure.
- **GitHub's actual role**: source host, release downloads, issue tracker. Entirely replaceable, and it is
  *not* in the data path of either architecture. Good — that was the requirement.

---

## 8. What I'd build first, concretely

1. **Path A probe** (an afternoon): minimal MCP server on your PC + tunnel + paste URL into Arena. Does
   `tools/list` arrive? If yes, Path A is the product and Path B becomes the compatibility story.
2. **Daemon core** (the real work, browser-free): handles, canonicalization, zones, policy, checkpoints, approval
   API. Tested with a fake client. Nothing here knows what a browser is.
3. **One adapter, one provider.** Pick Arena Direct for Path B, write the single adapter interface
   (`readLastReply`, `send(text)`, `waitForCompletion()`), implement it once, and let the daemon drive. Eleven
   adapters is a later problem; one adapter that works is a decision.
4. **Native messaging** rather than a socket, so the browser backs the authentication.
5. **Escalation + receipt + revert**, exactly as in doc 02 — this is what makes it trustworthy in either path.

If step 1 fails, don't panic: you still have a working product for every plain chat model, and Arena's Agent Mode
becomes the "nice when it lands" tier rather than the foundation.
