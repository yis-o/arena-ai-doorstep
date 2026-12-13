#!/usr/bin/env python3
"""doorstepd — the local half of the Doorstep bridge.

Sits in your project directory, watches the Doorstep channel branch on GitHub
(`doorstep/main` by default) for signed job files written there by your Arena.ai
agent, executes them locally, and commits the results back to the channel.

Everything is stdlib-only. Python >= 3.9 and git must be on PATH.

Subcommands:
  doorstep init      interactive first-time setup (writes .doorstep/config.json)
  doorstep run       the poll loop (--once to process pending jobs and exit)
  doorstep status    show config / pending jobs / last processed
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

VERSION = "0.1.0"
PROTO = 1
CHANNEL_REF = "refs/doorstep/channel"          # local mirror of the channel branch
DEFAULT_BRANCH = "doorstep/main"
MAX_OUT = 64 * 1024            # stdout/stderr cap per job
MAX_FILE = 256 * 1024          # per-file cap for read jobs
TS_WINDOW = 48 * 3600          # signature freshness window
STATE_CAP = 2000


class QuitRun(Exception):
    """User pressed q at an approval prompt."""


def log(msg: str) -> None:
    print(f"[doorstepd {time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------- git helpers
def git(root: Path, *args: str, check: bool = True, timeout: int = 120,
        env: dict | None = None) -> subprocess.CompletedProcess:
    full_env = {**os.environ, **(env or {})}
    proc = subprocess.run(["git", "-C", str(root), *args], capture_output=True,
                          text=True, check=False, timeout=timeout, env=full_env)
    if check and proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr.strip()[:500]}")
    return proc


def slug_from_remote(url: str) -> str | None:
    m = re.search(r"github\.com[:/](.+?)(?:\.git)?/?$", url.strip())
    return m.group(1) if m else None


# ------------------------------------------------------------------ config
def ddir(root: Path) -> Path:
    return root / ".doorstep"


def load_config(root: Path) -> dict:
    p = ddir(root) / "config.json"
    if not p.exists():
        sys.exit("error: no .doorstep/config.json — run `doorstep init` first")
    cfg = json.loads(p.read_text())
    cfg.setdefault("repo", "")
    cfg.setdefault("remote", "origin")
    cfg.setdefault("branch", DEFAULT_BRANCH)
    cfg.setdefault("mode", "allowlist")
    cfg.setdefault("interval", 3.0)
    cfg.setdefault("timeout_sec", 120)
    cfg.setdefault("allow_shell", [])
    return cfg


def load_secret(root: Path) -> str:
    p = ddir(root) / "secret"
    if not p.exists():
        sys.exit("error: no .doorstep/secret — run `doorstep init` first")
    return p.read_text().strip()


# ------------------------------------------------------------- signing
def canonical(payload) -> str:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def sign(secret: str, jid: str, ts: int, jtype: str, payload) -> str:
    msg = f"{jid}\n{ts}\n{jtype}\n{canonical(payload)}"
    return hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()


def verify_job(job: dict, secret: str, expected_id: str) -> tuple[bool, str]:
    if not isinstance(job, dict):
        return False, "not an object"
    if job.get("v") != PROTO:
        return False, f"unsupported protocol version {job.get('v')!r}"
    jid, ts, jtype, payload, sig = (job.get("id"), job.get("ts"), job.get("type"),
                                    job.get("payload"), job.get("sig"))
    if not all(isinstance(x, str) for x in (jid, jtype, sig)) or not isinstance(ts, int):
        return False, "missing/malformed fields"
    if jid != expected_id:
        return False, "id does not match filename"
    if abs(time.time() - ts) > TS_WINDOW:
        return False, "stale timestamp (replay?)"
    want = sign(secret, jid, ts, jtype, payload if isinstance(payload, dict) else {})
    if not hmac.compare_digest(want, sig):
        return False, "bad signature"
    return True, "ok"


# ------------------------------------------------------------- path guards
def guard_path(root: Path, rel: str, for_write: bool,
               allow_root: bool = False) -> tuple[Path | None, str]:
    """Resolve rel under root; refuse .git, .doorstep writes, and the secret."""
    try:
        p = (root / rel).resolve()
        p.relative_to(root)
    except (ValueError, OSError):
        return None, f"path escapes project root: {rel!r}"
    if p == root:
        if allow_root:
            return p, "ok"
        return None, "empty path"
    parts = p.relative_to(root).parts
    if not parts:
        return None, "empty path"
    if ".git" in parts:
        return None, "access to .git is not allowed"
    if for_write and ".doorstep" in parts:
        return None, "writes into .doorstep are not allowed"
    if parts[0] == ".doorstep" and "secret" in parts:
        return None, "the doorstep secret is not readable"
    return p, "ok"


# ------------------------------------------------------------- job executors
def truncate(b: bytes, cap: int) -> tuple[bytes, bool]:
    return (b[:cap], len(b) > cap)


def run_shell(root: Path, cfg: dict, payload: dict) -> tuple[dict, str, str, dict | None]:
    cmd = payload.get("cmd")
    argv = payload.get("argv")
    if not cmd and argv:
        cmd = None
    cwd_rel = payload.get("cwd") or "."
    cwd, why = guard_path(root, cwd_rel, for_write=False, allow_root=True)
    if cwd is None:
        return {"status": "rejected", "error": why}, "", "", None
    timeout = min(int(payload.get("timeout", cfg["timeout_sec"])), 900)
    if payload.get("argv"):
        real_argv = [str(a) for a in payload["argv"]]
    else:
        real_argv = (["cmd.exe", "/c", cmd] if os.name == "nt" else ["/bin/sh", "-lc", cmd])
    t0 = time.time()
    try:
        proc = subprocess.run(real_argv, cwd=str(cwd), capture_output=True, timeout=timeout)
        out, err = proc.stdout or b"", proc.stderr or b""
        code = proc.returncode
        status, error = "ok", None
    except subprocess.TimeoutExpired as e:
        out, err = e.stdout or b"", e.stderr or b""
        code, status, error = None, "timeout", f"timed out after {timeout}s"
    dur = int((time.time() - t0) * 1000)
    out, t_out = truncate(out, MAX_OUT)
    err, t_err = truncate(err, MAX_OUT)
    meta = {"status": status, "exit_code": code, "duration_ms": dur,
            "truncated_out": t_out, "truncated_err": t_err}
    if error:
        meta["error"] = error
    return (meta, out.decode("utf-8", "replace"), err.decode("utf-8", "replace"),
            {"command": real_argv[2] if real_argv[0] == "/bin/sh" else real_argv})


def run_read(root: Path, cfg: dict, payload: dict) -> tuple[dict, str, str, dict | None]:
    files = []
    for rel in payload.get("paths", []):
        p, why = guard_path(root, rel, for_write=False)
        if p is None:
            files.append({"path": rel, "error": why})
            continue
        if p.is_dir():
            try:
                files.append({"path": rel, "is_dir": True,
                              "entries": sorted(c.name for c in p.iterdir())[:500]})
            except OSError as e:
                files.append({"path": rel, "error": str(e)})
            continue
        if not p.is_file():
            files.append({"path": rel, "error": "not a file"})
            continue
        try:
            data = p.read_bytes()
        except OSError as e:
            files.append({"path": rel, "error": str(e)})
            continue
        data, trunc = truncate(data, MAX_FILE)
        entry: dict = {"path": rel, "size": p.stat().st_size, "truncated": trunc}
        if b"\x00" in data:
            entry["encoding"] = "base64"
            entry["content"] = base64.b64encode(data).decode()
        else:
            entry["encoding"] = "utf8"
            entry["content"] = data.decode("utf-8", "replace")
        files.append(entry)
    return {"status": "ok"}, "", "", {"files": files}


def run_write(root: Path, cfg: dict, payload: dict) -> tuple[dict, str, str, dict | None]:
    written, errors = [], []
    for f in payload.get("files", []):
        rel = f.get("path", "")
        p, why = guard_path(root, rel, for_write=True)
        if p is None:
            errors.append({"path": rel, "error": why})
            continue
        content = f.get("content", "")
        try:
            data = (base64.b64decode(content)
                    if f.get("encoding") == "base64" else content.encode("utf-8"))
        except Exception as e:
            errors.append({"path": rel, "error": f"decode failed: {e}"})
            continue
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            written.append(rel)
        except OSError as e:
            errors.append({"path": rel, "error": str(e)})
    status = "ok" if written and not errors else ("error" if not written else "partial")
    meta = {"status": status}
    if errors:
        meta["error"] = "; ".join(e["error"] for e in errors)[:500]
    return meta, "", "", {"written": written, "errors": errors}


def run_snapshot(root: Path, cfg: dict, jid: str) -> tuple[dict, str, str, dict | None]:
    """Commit the working tree (incl. uncommitted changes) to a temp index and
    push it to refs/doorstep/snapshots/<id>. Never touches HEAD or the index."""
    idx_fd, idx_path = tempfile.mkstemp(prefix="doorstep-idx-")
    os.close(idx_fd)
    os.unlink(idx_path)  # git must create the index itself; a 0-byte file is invalid
    try:
        env = {"GIT_INDEX_FILE": idx_path}
        add = git(root, "add", "-A", "--", ".", check=False, env=env)
        if add.returncode != 0:
            return {"status": "error", "error": add.stderr.strip()[:300]}, "", "", None
        tree = git(root, "write-tree", env=env).stdout.strip()
        head = git(root, "rev-parse", "--verify", "HEAD", check=False)
        parents = ["-p", head.stdout.strip()] if head.returncode == 0 else []
        who = {"GIT_AUTHOR_NAME": "doorstepd", "GIT_AUTHOR_EMAIL": "doorstepd@local",
               "GIT_COMMITTER_NAME": "doorstepd", "GIT_COMMITTER_EMAIL": "doorstepd@local"}
        commit = git(root, "commit-tree", tree, *parents, "-m",
                     f"doorstep snapshot {jid}", env={**os.environ, **who}).stdout.strip()
        ref = f"refs/doorstep/snapshots/{jid}"
        push = git(root, "push", "--no-verify", cfg["remote"], f"{commit}:{ref}", check=False)
        result = {"commit": commit, "ref": ref, "pushed": push.returncode == 0}
        if push.returncode != 0:
            result["push_error"] = push.stderr.strip()[-400:]
        return {"status": "ok"}, "", "", result
    except Exception as e:
        return {"status": "error", "error": str(e)[:300]}, "", "", None
    finally:
        try:
            os.unlink(idx_path)
        except OSError:
            pass


def run_status(root: Path, cfg: dict) -> tuple[dict, str, str, dict | None]:
    state = load_state(root)
    return ({"status": "ok"}, "", "",
            {"version": VERSION, "protocol": PROTO, "root": str(root),
             "repo": cfg["repo"], "branch": cfg["branch"], "mode": cfg["mode"],
             "processed_count": len(state["processed"])})


EXECUTORS = {"shell": run_shell, "read": run_read, "write": run_write, "status": run_status}


def execute(root: Path, cfg: dict, job: dict) -> tuple[dict, str, str, dict | None]:
    jtype = job["type"]
    if jtype == "snapshot":
        return run_snapshot(root, cfg, job["id"])
    if jtype not in EXECUTORS:
        return ({"status": "rejected", "error": f"unknown job type {jtype!r}"},
                "", "", None)
    payload = job.get("payload") or {}
    if not isinstance(payload, dict):
        return {"status": "rejected", "error": "payload must be an object"}, "", "", None
    return EXECUTORS[jtype](root, cfg, payload)


# ------------------------------------------------------------- approval
def describe(job: dict) -> str:
    p = job.get("payload") or {}
    t = job["type"]
    if t == "shell":
        return "shell: " + (p.get("cmd") or " ".join(map(str, p.get("argv", []))))[:200]
    if t == "write":
        return "write: " + ", ".join(f.get("path", "?") for f in p.get("files", []))[:200]
    if t == "read":
        return "read: " + ", ".join(p.get("paths", []))[:200]
    if t == "snapshot":
        return "snapshot: push working tree to refs/doorstep/snapshots/"
    return f"{t}: {json.dumps(p)[:180]}"


def auto_ok(cfg: dict, job: dict) -> bool:
    if cfg["mode"] == "auto":
        return True
    if cfg["mode"] != "allowlist":
        return False
    t = job["type"]
    if t in ("read", "status", "snapshot"):
        return True
    if t == "shell":
        p = job.get("payload") or {}
        cmd = (p.get("cmd") or " ".join(map(str, p.get("argv", [])))).strip()
        return any(cmd.startswith(pre) for pre in cfg["allow_shell"])
    return False


def approved(root: Path, cfg: dict, job: dict, always: set) -> bool:
    if auto_ok(cfg, job) or job["type"] in always:
        return True
    if cfg["mode"] == "auto" or not sys.stdin.isatty():
        return False
    print(f"\n--- job {job['id']} ({job['type']}) ---\n{describe(job)}")
    while True:
        ans = input("approve? [y]es [n]o [a]lways this type [q]uit: ").strip().lower()
        if ans in ("y", "yes"):
            return True
        if ans in ("a", "always"):
            always.add(job["type"])
            return True
        if ans in ("n", "no", ""):
            return False
        if ans in ("q", "quit"):
            raise QuitRun()


# ------------------------------------------------------------- results
def stage_result(root: Path, jid: str, meta: dict, stdout: str, stderr: str,
                 result: dict | None) -> None:
    d = ddir(root) / "pending" / jid
    d.mkdir(parents=True, exist_ok=True)
    meta = {"id": jid, "job_ts": None, "ran_at": int(time.time()),
            "daemon_version": VERSION, **meta}
    (d / "meta.json").write_text(json.dumps(meta, indent=2))
    (d / "stdout.txt").write_text(stdout)
    (d / "stderr.txt").write_text(stderr)
    if result is not None:
        (d / "result.json").write_text(json.dumps(result, indent=2))


def commit_results(root: Path, cfg: dict, jids: list[str]) -> bool:
    if not jids:
        return True
    pend = ddir(root) / "pending"
    short = ",".join(jids[:8]) + (f" +{len(jids)-8} more" if len(jids) > 8 else "")
    who = {"GIT_AUTHOR_NAME": "doorstepd", "GIT_AUTHOR_EMAIL": "doorstepd@local",
           "GIT_COMMITTER_NAME": "doorstepd", "GIT_COMMITTER_EMAIL": "doorstepd@local"}
    for attempt in range(3):
        if not fetch_channel(root, cfg):
            log("channel fetch failed while pushing results")
            return False
        wt = Path(tempfile.mkdtemp(prefix="doorstep-wt-"))
        try:
            git(root, "worktree", "add", "--detach", str(wt), CHANNEL_REF)
            for jid in jids:
                src = pend / jid
                if src.exists():
                    shutil.copytree(src, wt / "runs" / jid, dirs_exist_ok=True)
            manifest = {"protocol": PROTO, "daemon_version": VERSION,
                        "updated_at": int(time.time()), "last_runs": jids[-50:]}
            (wt / "manifest.json").write_text(json.dumps(manifest, indent=2))
            git(wt, "add", "-A", "--", ".", env={**os.environ, **who})
            git(wt, "commit", "-m", f"runs: {short}", env={**os.environ, **who})
            push = git(wt, "push", "origin", f"HEAD:refs/heads/{cfg['branch']}", check=False)
            if push.returncode == 0:
                for jid in jids:
                    shutil.rmtree(pend / jid, ignore_errors=True)
                state = load_state(root)
                save_state(root, state)  # processed ids were appended by caller
                return True
            log(f"push rejected (attempt {attempt+1}/3): {push.stderr.strip()[-200:]}")
        except Exception as e:
            log(f"result push error (attempt {attempt+1}/3): {e}")
        finally:
            git(root, "worktree", "remove", "--force", str(wt), check=False)
            shutil.rmtree(wt, ignore_errors=True)
            git(root, "worktree", "prune", check=False)
        time.sleep(1)
    return False


# ------------------------------------------------------------- state
def load_state(root: Path) -> dict:
    p = ddir(root) / "state.json"
    if p.exists():
        try:
            return json.loads(p.read_text())
        except Exception:
            pass
    return {"processed": []}


def save_state(root: Path, state: dict) -> None:
    state["processed"] = state["processed"][-STATE_CAP:]
    ddir(root).mkdir(exist_ok=True)
    (ddir(root) / "state.json").write_text(json.dumps(state, indent=2))


# ------------------------------------------------------------- channel
def fetch_channel(root: Path, cfg: dict) -> bool:
    r = git(root, "fetch", "--no-tags", cfg["remote"],
            f"+refs/heads/{cfg['branch']}:{CHANNEL_REF}", check=False, timeout=90)
    return r.returncode == 0


def list_jobs(root: Path) -> list[str]:
    r = git(root, "ls-tree", "-r", "--name-only", CHANNEL_REF, "--", "jobs", check=False)
    return sorted(n for n in r.stdout.split() if n.endswith(".json"))


def read_blob(root: Path, path: str) -> str:
    return git(root, "show", f"{CHANNEL_REF}:{path}").stdout


def job_id_from_name(name: str) -> str:
    return name.removeprefix("jobs/").removesuffix(".json")


# ------------------------------------------------------------- main loop
def process_pending(root: Path, cfg: dict, secret: str, always: set) -> list[str]:
    if not fetch_channel(root, cfg):
        return []
    state = load_state(root)
    done = set(state["processed"])
    executed: list[str] = []
    for name in list_jobs(root):
        jid = job_id_from_name(name)
        if jid in done or jid in executed:
            continue
        job = None
        ok, reason = True, "ok"
        try:
            job = json.loads(read_blob(root, name))
        except Exception as e:
            ok, reason = False, f"malformed job: {e}"
        if ok:
            ok, reason = verify_job(job, secret, jid)
        if not ok:
            log(f"job {jid}: REJECTED ({reason})")
            stage_result(root, jid,
                         {"status": "rejected", "error": reason,
                          "type": (job or {}).get("type")}, "", "", None)
        else:
            try:
                if approved(root, cfg, job, always):
                    log(f"job {jid}: running {describe(job)}")
                    t0 = time.time()
                    meta, out, err, result = execute(root, cfg, job)
                    meta["job_ts"] = job.get("ts")
                    meta["type"] = job.get("type")
                    meta["duration_ms"] = meta.get("duration_ms",
                                                   int((time.time() - t0) * 1000))
                    stage_result(root, jid, meta, out, err, result)
                    log(f"job {jid}: {meta['status']}"
                        + (f" exit={meta.get('exit_code')}" if meta.get("exit_code") is not None else ""))
                else:
                    log(f"job {jid}: DENIED by approval mode")
                    stage_result(root, jid,
                                 {"status": "denied", "error": f"approval mode {cfg['mode']!r}",
                                  "type": job.get("type"), "job_ts": job.get("ts")}, "", "", None)
            except QuitRun:
                log("quit requested at approval prompt")
                raise
            except Exception as e:
                stage_result(root, jid, {"status": "error", "error": str(e)[:400],
                                         "type": job.get("type"),
                                         "job_ts": job.get("ts")}, "", "", None)
        executed.append(jid)
    if executed:
        state["processed"] += executed
        if not commit_results(root, cfg, executed):
            log("could not push results; they will be retried next cycle")
            state["processed"] = state["processed"][:-len(executed)]
        save_state(root, state)
    return executed


def cmd_run(root: Path, args) -> None:
    cfg = load_config(root)
    secret = load_secret(root)
    if args.mode:
        cfg["mode"] = args.mode
    always: set = set()
    interval = max(float(args.interval or cfg["interval"]), 1.0)
    log(f"watching {cfg['repo'] or '(origin)'} branch {cfg['branch']} — mode={cfg['mode']}")
    git(root, "worktree", "prune", check=False)
    try:
        while True:
            done = process_pending(root, cfg, secret, always)
            if args.once:
                break
            if not done:
                time.sleep(interval)
    except QuitRun:
        pass
    except KeyboardInterrupt:
        log("bye")


def cmd_init(root: Path, args) -> None:
    if not ddir(root).exists():
        ddir(root).mkdir()
    inside_git = git(root, "rev-parse", "--is-inside-work-tree", check=False).returncode == 0
    repo = args.repo
    if not repo:
        if inside_git:
            url = git(root, "remote", "get-url", "origin", check=False).stdout.strip()
            repo = slug_from_remote(url) or ""
            print(f"detected repo: {repo or '(unrecognized origin)'}")
        if not repo:
            repo = input("GitHub repo (owner/name): ").strip()
    branch = input(f"channel branch [{DEFAULT_BRANCH}]: ").strip() or DEFAULT_BRANCH
    mode = ""
    while mode not in ("ask", "allowlist", "auto"):
        mode = input("approval mode — ask / allowlist / auto [allowlist]: ").strip() or "allowlist"
    secret = secrets.token_hex(32)
    cfg = {"repo": repo, "remote": "origin", "branch": branch, "mode": mode,
           "interval": 3.0, "timeout_sec": 120, "allow_shell": []}
    (ddir(root) / "config.json").write_text(json.dumps(cfg, indent=2))
    sp = ddir(root) / "secret"
    sp.write_text(secret + "\n")
    os.chmod(sp, 0o600)
    if inside_git:
        g = root / ".gitignore"
        lines = g.read_text().splitlines() if g.exists() else []
        if ".doorstep/" not in lines:
            g.write_text(("\n".join(lines) + "\n.doorstep/\n").lstrip("\n"))
    print(f"\nconfig written to {ddir(root)}\n")
    print("┌──────────────────────────────────────────────────────────┐")
    print("│ Paste this single line to your Arena.ai agent in chat:   │")
    print("└──────────────────────────────────────────────────────────┘")
    print(f"  doorstep: repo={repo} branch={branch} secret={secret}\n")
    print("Then keep the daemon running in a terminal:\n  doorstep run\n")


def cmd_status(root: Path, args) -> None:
    cfg = load_config(root)
    state = load_state(root)
    print(f"repo:    {cfg['repo'] or '(origin)'}")
    print(f"branch:  {cfg['branch']}")
    print(f"mode:    {cfg['mode']}  interval: {cfg['interval']}s  timeout: {cfg['timeout_sec']}s")
    print(f"processed jobs so far: {len(state['processed'])}")
    if fetch_channel(root, cfg):
        done = set(state["processed"])
        pending = [job_id_from_name(n) for n in list_jobs(root)
                   if job_id_from_name(n) not in done]
        print(f"pending jobs: {len(pending)}" + (f" -> {pending[:5]}" if pending else ""))
    else:
        print("channel branch not found yet (your agent hasn't knocked)")


def main() -> None:
    ap = argparse.ArgumentParser(prog="doorstep", description="Doorstep local daemon")
    ap.add_argument("--root", default=".", help="project directory (default: cwd)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_init = sub.add_parser("init", help="first-time setup wizard")
    p_init.add_argument("--repo", help="GitHub repo as owner/name (skip prompt)")
    p_run = sub.add_parser("run", help="poll the channel and run jobs")
    p_run.add_argument("--once", action="store_true", help="process pending jobs and exit")
    p_run.add_argument("--interval", type=float, help="poll seconds (default from config)")
    p_run.add_argument("--mode", choices=["ask", "allowlist", "auto"])
    sub.add_parser("status", help="show config and pending jobs")
    args = ap.parse_args()
    root = Path(args.root).resolve()
    if args.cmd == "init":
        cmd_init(root, args)
    elif args.cmd == "run":
        cmd_run(root, args)
    elif args.cmd == "status":
        cmd_status(root, args)


if __name__ == "__main__":
    main()
