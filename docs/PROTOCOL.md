# The Doorstep protocol (v1)

Two parties share one git remote:

- **agent** — runs in an Arena.ai sandbox; has GitHub credentials for the repo and the
  shared `secret`; *cannot* reach the user's machine.
- **daemon (doorstepd)** — runs on the user's machine inside the project directory;
  has git credentials and the same `secret`; *cannot* be reached from outside.

The **channel** is a git branch (default `doorstep/main`) used as an append-only log.
All writes to it are ordinary commits; both sides push with rebase-retry so concurrent
appends never conflict (they touch disjoint paths).

## Channel layout

```
jobs/<id>.json            written by the agent: one signed intent per file
runs/<id>/meta.json       written by the daemon: outcome summary
runs/<id>/stdout.txt      shell capture (may be absent)
runs/<id>/stderr.txt      shell capture
runs/<id>/result.json     structured result (read/write/summary payloads)
manifest.json             daemon bookkeeping: protocol version, last runs
vault/…                   persistent shared storage (git-backed memory)
```

Job `<id>` format: `<unix_ms>-<6 hex>` — sorts chronologically.

Out-of-band refs:
- `refs/doorstep/snapshots/<job-id>` — commit of the user's working tree (including
  uncommitted changes) created by `snapshot` jobs. Never merged anywhere.

## Job file

```json
{
  "v": 1,
  "id": "1797190460156-169e03",
  "ts": 1797190460,
  "type": "shell",
  "payload": { "cmd": "npm test", "cwd": ".", "timeout": 300 },
  "sig": "<hex>"
}
```

### Signature

```
canonical(payload) = json.dumps(payload, sort_keys=True, separators=(",", ":"))
message            = id + "\n" + ts + "\n" + type + "\n" + canonical(payload)
sig                = HMAC-SHA256(secret, message) as lowercase hex
```

The daemon verifies id↔filename match, `v == 1`, freshness (`|now − ts| ≤ 48h`), and
the signature (constant-time compare). Any failure → result `rejected`, nothing executes.

## Job types

| type | payload | result.json |
|---|---|---|
| `shell` | `{cmd?, argv?, cwd?, timeout?}` — runs via `/bin/sh -lc` (or `argv` directly) | `{command}`; stdout/stderr in side files, capped 64 KiB |
| `read` | `{paths: [...]}` — files or dirs, jailed to project root | `{files: [{path, size, encoding: utf8\|base64, content, truncated?}]}`, cap 256 KiB/file |
| `write` | `{files: [{path, content, encoding?}]}` — jailed; refuses `.git/`, `.doorstep/` | `{written: [...], errors: [...]}` |
| `snapshot` | `{}` — temp-index commit of working tree → `refs/doorstep/snapshots/<id>` | `{commit, ref, pushed}` |
| `status` | `{}` | daemon version, mode, root, processed count |

### meta.json

```json
{ "id": "…", "type": "shell", "status": "ok|error|timeout|rejected|denied",
  "exit_code": 0, "duration_ms": 812, "job_ts": 1797190460, "ran_at": 1797190461,
  "daemon_version": "0.1.0" }
```

## Semantics

- **At-least-once.** The daemon marks a job processed only after its result commit is
  successfully pushed (`.doorstep/state.json`). If the push fails, the job may run
  again next cycle — keep shell jobs idempotent when it matters.
- **Vault** is plain files under `vault/` on the channel; either party may commit to it.
- Path guards reject anything resolving outside the project root, into `.git/`, into
  `.doorstep/` (write) or `.doorstep/secret` (read).
