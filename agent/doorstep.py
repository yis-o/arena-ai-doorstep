#!/usr/bin/env python3
"""doorstep — agent-side client for the Doorstep bridge.

Used by the Arena.ai agent (inside its sandbox) to knock on a project's
doorstep channel: write signed jobs, read results, manage the vault, and
fetch working-tree snapshots.

Environment:
  DOORSTEP_REPO    GitHub repo (owner/name or URL)      [required]
  DOORSTEP_BRANCH  channel branch (default doorstep/main)
  DOORSTEP_SECRET  shared HMAC secret given by `doorstep init`  [required]

Subcommands:
  knock shell  --cmd 'npm test' [--cwd sub/dir] [--timeout 300]
  knock write  --src localfile --dest rel/path/in/project
  knock read   --paths a.txt,sub/b.txt
  knock snapshot
  knock status
  knock raw    --json '{"type":..., "payload":{...}}'
  wait shell --cmd '...'            knock, then poll until the result lands
  wait --job <id>                   poll an already-knocked job
  check [--tail N] [--job <id>]     inspect results
  vault list | vault put <src> [name] | vault get <name> [--out dest] | vault rm <name>
  snap list | snap fetch <id> | snap show <id> <path>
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
import subprocess
import sys
import time
from pathlib import Path

PROTO = 1
DEFAULT_BRANCH = "doorstep/main"
SLEEP = 3.0


def sh(*args: str, cwd: str | None = None, check: bool = True,
       timeout: int = 120) -> subprocess.CompletedProcess:
    proc = subprocess.run(args, cwd=cwd, capture_output=True, text=True,
                          check=False, timeout=timeout)
    if check and proc.returncode != 0:
        raise RuntimeError(f"$ {' '.join(args)}\n{proc.stderr.strip()[:800]}")
    return proc


def env_cfg() -> tuple[str, str, str]:
    repo = os.environ.get("DOORSTEP_REPO", "")
    branch = os.environ.get("DOORSTEP_BRANCH", DEFAULT_BRANCH)
    secret = os.environ.get("DOORSTEP_SECRET", "")
    if not repo or not secret:
        sys.exit("error: set DOORSTEP_REPO and DOORSTEP_SECRET (values from `doorstep init`)")
    return repo, branch, secret


def slug(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", s)


def cache_dir(repo: str) -> Path:
    return Path(os.environ.get("DOORSTEP_AGENT_CACHE",
                               Path.home() / ".cache" / "doorstep-agent")) / slug(repo)


# ------------------------------------------------------------- signing
def canonical(payload) -> str:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def sign(secret: str, jid: str, ts: int, jtype: str, payload) -> str:
    msg = f"{jid}\n{ts}\n{jtype}\n{canonical(payload)}"
    return hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()


# ------------------------------------------------------------- channel repo
def ensure_channel(repo: str, branch: str) -> Path:
    d = cache_dir(repo)
    ident = ["-c", "user.name=doorstep-agent", "-c", "user.email=agent@doorstep.local"]
    if (d / ".git").exists():
        sh("git", "fetch", "--no-tags", "origin",
           f"+refs/heads/{branch}:refs/remotes/origin/{branch}", cwd=str(d), timeout=90)
        sh("git", *ident, "rebase", f"refs/remotes/origin/{branch}", cwd=str(d), check=False)
        return d
    d.mkdir(parents=True, exist_ok=True)
    r = sh("git", "clone", "--no-tags", "--branch", branch, "--single-branch", repo, str(d),
           check=False, timeout=180)
    if r.returncode != 0:
        # channel branch doesn't exist yet — create it as an orphan branch
        sh("git", "init", str(d))
        sh("git", "-C", str(d), "remote", "add", "origin", repo)
        sh("git", "-C", str(d), "symbolic-ref", "HEAD", f"refs/heads/{branch}")
        sh("git", "-C", str(d), "-c", "user.name=doorstep-agent",
           "-c", "user.email=agent@doorstep.local",
           "commit", "--allow-empty", "-m", "doorstep channel init")
        p = sh("git", "-C", str(d), "push", "-u", "origin", branch, check=False, timeout=120)
        if p.returncode != 0:
            # someone else created it meanwhile — just use theirs
            sh("git", "-C", str(d), "fetch", "origin", branch, timeout=90)
            sh("git", "-C", str(d), "reset", "--hard", "FETCH_HEAD")
    return d


def push_channel(d: Path, branch: str, message: str) -> None:
    for attempt in range(3):
        p = sh("git", "-C", str(d), "push", "origin", branch, check=False, timeout=120)
        if p.returncode == 0:
            return
        sh("git", "-C", str(d), "fetch", "--no-tags", "origin",
           f"+refs/heads/{branch}:refs/remotes/origin/{branch}", timeout=90)
        sh("git", "-C", str(d), "rebase", f"refs/remotes/origin/{branch}", check=False)
        time.sleep(1)
    raise RuntimeError(f"could not push to channel after 3 attempts:\n{p.stderr.strip()[-400:]}")


def channel_show(d: Path, branch: str, path: str) -> str | None:
    r = sh("git", "-C", str(d), "show", f"refs/remotes/origin/{branch}:{path}",
           check=False, timeout=60)
    return r.stdout if r.returncode == 0 else None


def refresh(d: Path, branch: str) -> None:
    sh("git", "-C", str(d), "fetch", "--no-tags", "origin",
       f"+refs/heads/{branch}:refs/remotes/origin/{branch}", check=False, timeout=90)


# ------------------------------------------------------------- jobs
def build_job(secret: str, jtype: str, payload: dict) -> tuple[str, dict]:
    jid = f"{int(time.time() * 1000):013d}-{secrets.token_hex(3)}"
    ts = int(time.time())
    job = {"v": PROTO, "id": jid, "ts": ts, "type": jtype, "payload": payload,
           "sig": sign(secret, jid, ts, jtype, payload)}
    return jid, job


def knock(jtype: str, payload: dict) -> str:
    repo, branch, secret = env_cfg()
    d = ensure_channel(repo, branch)
    jid, job = build_job(secret, jtype, payload)
    jp = d / "jobs" / f"{jid}.json"
    jp.parent.mkdir(exist_ok=True)
    jp.write_text(json.dumps(job, indent=2))
    sh("git", "-C", str(d), "add", str(jp.relative_to(d)))
    sh("git", "-C", str(d), "-c", "user.name=doorstep-agent",
       "-c", "user.email=agent@doorstep.local", "commit", "-m", f"job: {jtype} {jid}")
    push_channel(d, branch, f"job {jid}")
    print(jid)
    return jid


def payload_shell(a) -> dict:
    p: dict = {"cmd": a.cmd}
    if a.cwd:
        p["cwd"] = a.cwd
    if a.timeout:
        p["timeout"] = a.timeout
    return p


def payload_write(a) -> dict:
    src = Path(a.src)
    data = src.read_bytes()
    try:
        content, enc = data.decode("utf-8"), None
        if "\x00" in content:
            raise ValueError
    except (UnicodeDecodeError, ValueError):
        content, enc = base64.b64encode(data).decode(), "base64"
    f: dict = {"path": a.dest, "content": content}
    if enc:
        f["encoding"] = enc
    return {"files": [f]}


def payload_read(a) -> dict:
    return {"paths": [p.strip() for p in a.paths.split(",") if p.strip()]}


# ------------------------------------------------------------- commands
def cmd_wait(a) -> int:
    repo, branch, secret = env_cfg()
    if a.job:
        jid = a.job
    else:
        if a.sub == "shell":
            payload = payload_shell(a)
        elif a.sub == "write":
            payload = payload_write(a)
        elif a.sub == "read":
            payload = payload_read(a)
        elif a.sub == "snapshot":
            payload = {}
        else:
            payload = {}
        jid = knock(a.sub, payload)
    d = ensure_channel(repo, branch)
    deadline = time.time() + a.timeout
    print(f"waiting for job {jid} (timeout {a.timeout}s)...")
    while time.time() < deadline:
        refresh(d, branch)
        meta_raw = channel_show(d, branch, f"runs/{jid}/meta.json")
        if meta_raw is not None:
            meta = json.loads(meta_raw)
            print(f"status: {meta.get('status')}  exit: {meta.get('exit_code')}"
                  f"  {meta.get('duration_ms', '?')}ms")
            for name in ("stdout.txt", "stderr.txt", "result.json"):
                body = channel_show(d, branch, f"runs/{jid}/{name}")
                if body:
                    print(f"───── {name} " + "─" * max(0, 50 - len(name)))
                    print(body[-8000:])
            ok = meta.get("status") == "ok" and meta.get("exit_code") in (0, None)
            return 0 if ok else 3
        time.sleep(SLEEP)
    print("timeout waiting for result")
    return 4


def cmd_check(a) -> int:
    repo, branch, _ = env_cfg()
    d = ensure_channel(repo, branch)
    refresh(d, branch)
    r = sh("git", "-C", str(d), "ls-tree", "-r", "--name-only",
           f"refs/remotes/origin/{branch}", "--", "runs")
    ids = sorted({line.split("/")[1] for line in r.stdout.split()
                  if line.startswith("runs/") and line.endswith("meta.json")})
    if a.job:
        jid = a.job
        if jid not in ids:
            print(f"no result for job {jid}")
            return 1
        for name in ("meta.json", "result.json", "stdout.txt", "stderr.txt"):
            body = channel_show(d, branch, f"runs/{jid}/{name}")
            if body:
                print(f"───── {name} " + "─" * max(0, 50 - len(name)))
                print(body[-8000:])
        return 0
    tail = ids[-a.tail:]
    if not tail:
        print("(no results yet)")
    for jid in tail:
        meta = json.loads(channel_show(d, branch, f"runs/{jid}/meta.json") or "{}")
        print(f"{jid}  {meta.get('type', '?'):9s} {meta.get('status', '?'):9s} "
              f"exit={meta.get('exit_code')}  {meta.get('duration_ms', '?')}ms")
    return 0


def cmd_vault(a) -> int:
    repo, branch, _ = env_cfg()
    d = ensure_channel(repo, branch)
    vroot = d / "vault"
    if a.vault_cmd == "list":
        refresh(d, branch)
        r = sh("git", "-C", str(d), "ls-tree", "-r", "--name-only",
               f"refs/remotes/origin/{branch}", "--", "vault")
        names = [n.removeprefix("vault/") for n in r.stdout.split() if n]
        print("\n".join(names) if names else "(vault is empty)")
        return 0
    if a.vault_cmd == "put":
        src = Path(a.src)
        name = a.name or src.name
        dest = vroot / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(src.read_bytes())
        sh("git", "-C", str(d), "add", f"vault/{name}")
        sh("git", "-C", str(d), "-c", "user.name=doorstep-agent",
           "-c", "user.email=agent@doorstep.local", "commit", "-m", f"vault: {name}")
        push_channel(d, branch, f"vault {name}")
        print(f"vaulted {name}")
        return 0
    if a.vault_cmd == "get":
        refresh(d, branch)
        body = channel_show(d, branch, f"vault/{a.name}")
        if body is None:
            print(f"vault/{a.name} not found")
            return 1
        if a.out:
            Path(a.out).write_text(body)
            print(f"wrote {a.out}")
        else:
            print(body)
        return 0
    if a.vault_cmd == "rm":
        sh("git", "-C", str(d), "rm", "-q", f"vault/{a.name}")
        sh("git", "-C", str(d), "-c", "user.name=doorstep-agent",
           "-c", "user.email=agent@doorstep.local", "commit", "-m", f"vault rm: {a.name}")
        push_channel(d, branch, f"vault rm {a.name}")
        print(f"removed vault/{a.name}")
        return 0
    return 2


def cmd_snap(a) -> int:
    repo, branch, _ = env_cfg()
    d = cache_dir(repo)
    if a.snap_cmd == "list":
        r = sh("git", "ls-remote", repo, "refs/doorstep/snapshots/*", timeout=60)
        for line in r.stdout.splitlines():
            sha, ref = line.split()
            print(ref.removeprefix("refs/doorstep/snapshots/"), sha[:12])
        return 0
    if a.snap_cmd == "fetch":
        local_ref = f"refs/doorstep-snap/{a.id}"
        sh("git", "-C", str(d), "fetch", "--no-tags", "origin",
           f"refs/doorstep/snapshots/{a.id}:{local_ref}", timeout=180)
        r = sh("git", "-C", str(d), "ls-tree", "-r", "--name-only", local_ref)
        print(r.stdout, end="")
        return 0
    if a.snap_cmd == "show":
        local_ref = f"refs/doorstep-snap/{a.id}"
        r = sh("git", "-C", str(d), "show", f"{local_ref}:{a.path}", check=False, timeout=60)
        if r.returncode != 0:
            print(r.stderr.strip()[:300])
            return 1
        print(r.stdout, end="")
        return 0
    return 2


def main() -> None:
    ap = argparse.ArgumentParser(prog="doorstep-agent",
                                 description="agent-side Doorstep client")
    sub = ap.add_subparsers(dest="action", required=True)

    kp = sub.add_parser("knock")
    ksub = kp.add_subparsers(dest="sub", required=True)
    for name in ("shell", "write", "read", "snapshot", "status", "raw"):
        sp = ksub.add_parser(name)
        if name == "shell":
            sp.add_argument("--cmd", required=True)
            sp.add_argument("--cwd")
            sp.add_argument("--timeout", type=int)
        elif name == "write":
            sp.add_argument("--src", required=True)
            sp.add_argument("--dest", required=True)
        elif name == "read":
            sp.add_argument("--paths", required=True, help="comma-separated paths")
        elif name == "raw":
            sp.add_argument("--json", required=True)

    wp = sub.add_parser("wait")
    wsub = wp.add_subparsers(dest="sub", required=True)
    for name in ("shell", "write", "read", "snapshot", "status"):
        sp = wsub.add_parser(name)
        if name == "shell":
            sp.add_argument("--cmd", required=True)
            sp.add_argument("--cwd")
            sp.add_argument("--timeout", type=int)
        elif name == "write":
            sp.add_argument("--src", required=True)
            sp.add_argument("--dest", required=True)
        elif name == "read":
            sp.add_argument("--paths", required=True)
    wp.add_argument("--job", help="wait on an already-knocked job id")
    wp.add_argument("--timeout", type=int, default=900)

    cp = sub.add_parser("check")
    cp.add_argument("--tail", type=int, default=5)
    cp.add_argument("--job")

    vp = sub.add_parser("vault")
    vsub = vp.add_subparsers(dest="vault_cmd", required=True)
    vsub.add_parser("list")
    pp = vsub.add_parser("put"); pp.add_argument("src"); pp.add_argument("name", nargs="?")
    gp = vsub.add_parser("get"); gp.add_argument("name"); gp.add_argument("--out")
    rp = vsub.add_parser("rm"); rp.add_argument("name")

    np = sub.add_parser("snap")
    nsub = np.add_subparsers(dest="snap_cmd", required=True)
    nsub.add_parser("list")
    sf = nsub.add_parser("fetch"); sf.add_argument("id")
    ss = nsub.add_parser("show"); ss.add_argument("id"); ss.add_argument("path")

    a = ap.parse_args()
    if a.action == "knock":
        if a.sub == "shell":
            knock("shell", payload_shell(a))
        elif a.sub == "write":
            knock("write", payload_write(a))
        elif a.sub == "read":
            knock("read", payload_read(a))
        elif a.sub == "snapshot":
            knock("snapshot", {})
        elif a.sub == "status":
            knock("status", {})
        elif a.sub == "raw":
            spec = json.loads(a.json)
            knock(spec["type"], spec.get("payload", {}))
    elif a.action == "wait":
        sys.exit(cmd_wait(a))
    elif a.action == "check":
        sys.exit(cmd_check(a))
    elif a.action == "vault":
        sys.exit(cmd_vault(a))
    elif a.action == "snap":
        sys.exit(cmd_snap(a))


if __name__ == "__main__":
    main()
