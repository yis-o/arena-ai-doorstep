# doorstep

**A bridge where local agent tools meet cloud intent — for Arena.ai Agent Mode.**

Doorstep lets you use an AI agent that lives in the cloud (Arena.ai's agent, running in
a sandbox that can only reach GitHub) as if it were running on *your* machine — the same
way Claude Code works locally. The agent writes signed *intents* to a branch in your
repo; a tiny daemon on your machine executes them against your real files and shell and
commits the *results* back.

```
┌──────────────┐   intents    ┌─────────────────┐   jobs    ┌───────────────┐
│  Arena.ai    │ ───────────► │  GitHub repo     │ ───────►  │  doorstepd    │
│  agent       │              │  branch          │           │  (your machine)│
│  (sandbox)   │ ◄─────────── │  doorstep/main   │ ◄───────  │  shell, files, │
└──────────────┘   results    └─────────────────┘  results  │  snapshots     │
                                                            └───────────────┘
```

The repo is the doorstep: the agent knocks, your daemon decides whether to let it in.

## What this gives the agent

| Capability | How |
|---|---|
| Run your real test suite / build tools | `shell` jobs (`npm test`, `cargo build`, …) |
| Read files never pushed to GitHub | `read` jobs |
| Edit files on your machine | `write` jobs |
| See your **uncommitted** changes | `snapshot` jobs (working tree pushed to a snapshot ref, never touching your branch) |
| Persistent memory across sessions | the `vault/` directory on the channel — plain files, survives forever |
| Distribution without code knowledge | one-line installer, one wizard, one paste |

## 60-second setup (no code knowledge needed)

Prerequisites: **git** and **python 3.9+** on your machine. That's all.

**1. Install** (macOS, Linux, WSL, Git Bash on Windows):

```sh
curl -fsSL https://raw.githubusercontent.com/yis-o/arena-ai-doorstep/main/install.sh | sh
```

**2. In the project you want the agent to reach:**

```sh
cd /path/to/your/project
doorstep init      # asks 3 questions, generates a secret, writes .doorstep/
doorstep run       # keeps watch — leave this terminal open
```

**3. Paste the line `init` prints** (it looks like
`doorstep: repo=you/your-repo branch=doorstep/main secret=…`) **to your Arena.ai agent
in chat.** Then just talk to the agent: *"run my tests"*, *"fix the bug in parser.py"*,
*"commit my working tree state"* — it will knock, your daemon will open the door.

Done. Uninstall = delete `~/.local/bin/doorstep` and your project's `.doorstep/` folder.

## Approval modes

You choose how much the agent can do without asking you, per project:

| Mode | Behavior |
|---|---|
| `ask` | every job pops a y/n prompt in the `doorstep run` terminal |
| `allowlist` *(default)* | reads, status and snapshots run silently; shell commands and file writes ask you first (prefix-match `allow_shell` rules are honored silently) |
| `auto` | everything runs silently — trusted mode |

At any prompt you can answer `a` (always allow this job type this session) or `q` (shut down).

## Security model

- Every job is **HMAC-signed** with a secret only you and your agent session share —
  anything forged (even by someone with write access to the repo) is rejected and logged.
- Replayed/stale jobs are rejected; processed jobs are never executed twice.
- File jobs are jailed to the project directory; `.git/` and the secret itself are
  untouchable. Shell commands cannot be auto-approved unless you allowlist them.
- Nothing touches your branch, your index, or your HEAD. Snapshots go to
  `refs/doorstep/snapshots/*` — delete them anytime with `git push origin --delete <ref>`.
- Revoke the agent instantly: change the secret (`rm .doorstep/secret && doorstep init`).

Details: [docs/SECURITY.md](docs/SECURITY.md) · Wire format: [docs/PROTOCOL.md](docs/PROTOCOL.md)

## For the agent (Arena sessions)

Agent-side tooling lives in [`agent/doorstep.py`](agent/doorstep.py): `knock`, `wait`,
`check`, `vault`, `snap` — see the module docstring. With the secret in
`DOORSTEP_SECRET` and the repo in `DOORSTEP_REPO`, a session can run your tests with
one command:

```sh
python3 agent/doorstep.py wait shell --cmd "npm test" --timeout 600
```

## Development

```sh
python3 -m py_compile doorstepd.py agent/doorstep.py
bash tests/test_roundtrip.sh   # full local round-trip, no network needed
```

## Roadmap

- [x] GitHub polling transport (v1)
- [ ] Live HTTP channel via the Arena preview proxy (~sub-second round trips)
- [ ] Windows-native shell support beyond Git Bash/WSL
- [ ] `install.ps1`, npm wrapper for Node users
- [ ] Snapshot GC command, per-job timeouts in config, diff-only snapshots
