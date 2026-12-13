# 01 — Architecture

## The three pieces

### 1. The chat page (Arena)
Unmodified. It is a chat. It knows nothing about Doorstep. Everything we do happens *around* it — which is the
whole reason this design survives Arena redesigns better than a native integration would.

### 2. The extension
Two jobs, split by trust:

**a) DOM adapter** — the only part that touches the page:
- read the last assistant message (and detect that it has finished being written)
- write text into the composer and submit it
- report `generation_started` / `generation_finished`

**b) Panel** — the visible UI, mounted under `document.body` in a **closed shadow root**:
- file tree of the granted folder
- approval cards
- undo, receipts, status pill

The extension has **no policy**. If it is fully compromised, it can lie about what the model said — nothing more.
It cannot grant permissions, decide scope, or execute anything.

### 3. The daemon
Everything that matters. Runs as the user, starts at login, sits in the tray.

| Module | Responsibility |
|---|---|
| `policy` | grants, handles, zone checks, the approval queue |
| `fs` | canonicalisation, symlink/junction resolution, atomic writes, checkpoints |
| `proto` | parse the model's batch block, validate strictly, produce transcripts |
| `exec` | run an approved command, capture output, enforce a timeout |
| `bridge` | native messaging (stdin/stdout), message framing |
| `ui` | tray icon, toasts, approval dialog, undo |

## Trust boundaries

```
UNTRUSTED ──────────────────────────────────────► TRUSTED
  page DOM      extension        model's text       daemon        disk
     │             │                  │               │            │
     │  we read it │                  │  we parse it  │  we decide │
     └────────────►└──────────────────┴──────────────►│            │
                                                      └───────────►│
```

Three separate crossings, each with its own defence:

1. **Page → extension.** Closed shadow root for the panel; the adapter reads only the last message element.
2. **Extension → daemon.** Native messaging already guarantees the caller is the registered extension ID, and
   passes the origin as `argv[1]` for a second check.
3. **Model text → action.** Strict parsing, then policy, then (if needed) a human click, then execution.

**The daemon never trusts a request because of where it came from.** It re-checks every path and every command
every time — the permission model lives in one place, and that place is not the browser.

## Transport: native messaging, not a socket

- Registration: `HKCU\Software\Google\Chrome\NativeMessagingHosts\<name>` (+ Edge equivalent), per-user, no admin.
- The manifest lists `allowed_origins` with our extension ID. No wildcards, by design.
- Framing: 4-byte length prefix + UTF-8 JSON — provided by the browser, don't invent our own.
- Limits: 1 MB from host→browser (chunk large file reads), 64 MiB browser→host.
- Failure mode to handle: Chrome's `NativeMessagingUserLevelHosts` enterprise policy can forbid user-level hosts.
  Detect it and say so in plain words.

## Where state lives

| State | Where | Survives restart |
|---|---|---|
| Grants (`@site` → path) | daemon config, per-user | yes |
| Checkpoints | daemon's own store | yes |
| Session (granted folder, approvals) | daemon, keyed by page session | no — new chat, new session |
| UI state (panel width, collapsed) | extension storage | yes |
| The cursor of what's been applied | daemon | yes |

Anything that must survive a browser reload lives in the daemon. The extension is disposable.

## Windows specifics that will bite

- **OneDrive placeholders.** A "harmless read" can trigger a 2 GB download. Detect reparse points; ask before
  hydrating.
- **Locked files.** Editors hold handles. Retry with backoff, then report *"locked by another app"* honestly.
- **Long paths** and **8.3 short names** — canonicalise once, at the edge, and use the canonical form everywhere.
- **Defender** scans every write; batch writes rather than dribbling them.
- **Job Objects** if we ever spawn processes, so nothing outlives the session.
