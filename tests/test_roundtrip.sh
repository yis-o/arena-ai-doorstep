#!/bin/bash
# Doorstep end-to-end round-trip test.
# Simulates the whole bridge locally: a bare repo as origin, a project dir
# with the daemon configured, the agent client knocking, and doorstepd running.
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

ORIGIN="$TMP/origin.git"
PROJ="$TMP/proj"
SECRET="testsecret-0123456789abcdef"

git init --bare -q "$ORIGIN"
git init -q "$PROJ"
git -C "$PROJ" -c user.name=t -c user.email=t@t commit --allow-empty -m init
git -C "$PROJ" remote add origin "$ORIGIN"
mkdir -p "$PROJ/.doorstep"
cat > "$PROJ/.doorstep/config.json" <<EOF
{"repo":"local/test","remote":"origin","branch":"doorstep/main","mode":"auto","interval":1,"timeout_sec":30,"allow_shell":["echo ","git status"]}
EOF
printf '%s\n' "$SECRET" > "$PROJ/.doorstep/secret"

export DOORSTEP_REPO="$ORIGIN"
export DOORSTEP_BRANCH="doorstep/main"
export DOORSTEP_SECRET="$SECRET"
export DOORSTEP_AGENT_CACHE="$TMP/agent-cache"
export HOME="$TMP"   # isolate from real user config

fails=0
ok()   { echo "  ok: $1"; }
fail() { echo "  FAIL: $1"; fails=$((fails+1)); }
# run python assertion snippet with $ORIGIN and $PROJ in env; snippets exit 0 on pass
assert_py() {
    if python3 -c "$1"; then ok "$2"; else fail "$2"; fi
}

meta_status() { # meta_status <origin> <jid> <field>
    python3 - "$1" "$2" "$3" <<'PYEOF'
import subprocess, sys, json, os
origin, jid, field = sys.argv[1:4]
def show(path):
    return subprocess.run(["git", "-C", origin, "show", f"refs/heads/doorstep/main:{path}"],
                          capture_output=True, text=True).stdout
meta = json.loads(show(f"runs/{jid}/meta.json") or "null") if True else None
print(meta.get(field) if meta else None)
PYEOF
}

echo "== 1. agent knocks =="
python3 "$ROOT/agent/doorstep.py" knock shell --cmd "echo hello-doorstep" >/dev/null
python3 "$ROOT/agent/doorstep.py" knock write --src "$PROJ/.doorstep/config.json" --dest "nested/written.json" >/dev/null
python3 "$ROOT/agent/doorstep.py" knock snapshot >/dev/null
python3 -c "import subprocess,sys; sys.exit(0 if subprocess.run(['git','-C','$ORIGIN','rev-parse','refs/heads/doorstep/main']).returncode==0 else 1)" \
    && ok "channel branch created" || fail "channel branch created"

echo "== 2. daemon processes jobs =="
python3 "$ROOT/doorstepd.py" --root "$PROJ" run --once 2>&1 | sed 's/^/  | /'

echo "== 3. agent sees results =="
IDS=$(python3 "$ROOT/agent/doorstep.py" check --tail 10 | awk '{print $1}')
echo "$IDS" | sed 's/^/  result: /'
J1=$(echo "$IDS" | sed -n 1p); J2=$(echo "$IDS" | sed -n 2p); J3=$(echo "$IDS" | sed -n 3p)

echo "== 4. assertions =="
assert_py "
import subprocess
out = subprocess.run(['git','-C','$ORIGIN','show','refs/heads/doorstep/main:runs/$J1/stdout.txt'],
                     capture_output=True, text=True).stdout
exit(0 if 'hello-doorstep' in out else 1)
" "shell stdout captured"
assert_py "
import json, subprocess
m = json.loads(subprocess.run(['git','-C','$ORIGIN','show','refs/heads/doorstep/main:runs/$J1/meta.json'],
                capture_output=True, text=True).stdout)
exit(0 if m['status']=='ok' and m['exit_code']==0 else 1)
" "shell meta ok/exit 0"
assert_py "exit(0 if open('$PROJ/nested/written.json').read().find('local/test')>=0 else 1)" \
    "write job landed in working tree"
SNAPS=$(git -C "$ORIGIN" for-each-ref --format='%(refname)' refs/doorstep/snapshots/)
assert_py "
import subprocess
snap = subprocess.run(['git','-C','$ORIGIN','for-each-ref','--format=%(refname)','refs/doorstep/snapshots/'],
                      capture_output=True, text=True).stdout.split()
exit(1 if not snap else 0)
" "snapshot ref exists on origin"
assert_py "
import subprocess
snap = subprocess.run(['git','-C','$ORIGIN','for-each-ref','--format=%(refname)','refs/doorstep/snapshots/'],
                      capture_output=True, text=True).stdout.split()
out = subprocess.run(['git','-C','$ORIGIN','show',f'{snap[0]}:nested/written.json'],
                     capture_output=True, text=True)
exit(0 if out.returncode==0 and 'local/test' in out.stdout else 1)
" "snapshot contains uncommitted files"

echo "== 5. bad signature rejected =="
DOORSTEP_SECRET="wrong-secret" python3 "$ROOT/agent/doorstep.py" knock status >/dev/null
python3 "$ROOT/doorstepd.py" --root "$PROJ" run --once >/dev/null 2>&1
BADID=$(python3 "$ROOT/agent/doorstep.py" check --tail 1 | awk '{print $1}')
assert_py "
import json, subprocess
m = json.loads(subprocess.run(['git','-C','$ORIGIN','show','refs/heads/doorstep/main:runs/$BADID/meta.json'],
                capture_output=True, text=True).stdout)
exit(0 if m['status']=='rejected' and 'signature' in m['error'] else 1)
" "forged job rejected, not executed"

echo "== 6. path guard: read of .doorstep/secret refused =="
python3 "$ROOT/agent/doorstep.py" knock read --paths ".doorstep/secret" >/dev/null
python3 "$ROOT/doorstepd.py" --root "$PROJ" run --once >/dev/null 2>&1
RID=$(python3 "$ROOT/agent/doorstep.py" check --tail 1 | awk '{print $1}')
assert_py "
import json, subprocess
r = json.loads(subprocess.run(['git','-C','$ORIGIN','show','refs/heads/doorstep/main:runs/$RID/result.json'],
                capture_output=True, text=True).stdout)
err = r['files'][0].get('error','')
exit(0 if 'not readable' in err else 1)
" "secret read refused"

echo "== 7. traversal guard: read outside root refused =="
python3 "$ROOT/agent/doorstep.py" knock read --paths "../../$PROJ/.doorstep/secret" >/dev/null
python3 "$ROOT/doorstepd.py" --root "$PROJ" run --once >/dev/null 2>&1
TID=$(python3 "$ROOT/agent/doorstep.py" check --tail 1 | awk '{print $1}')
assert_py "
import json, subprocess
r = json.loads(subprocess.run(['git','-C','$ORIGIN','show','refs/heads/doorstep/main:runs/$TID/result.json'],
                capture_output=True, text=True).stdout)
exit(0 if 'escapes' in r['files'][0].get('error','') else 1)
" "path traversal refused"

echo "== 8. vault =="
echo "remember: user likes dark mode" > "$TMP/note.md"
python3 "$ROOT/agent/doorstep.py" vault put "$TMP/note.md" preferences.md >/dev/null
python3 "$ROOT/agent/doorstep.py" vault get preferences.md | grep -q "dark mode" \
    && ok "vault round-trip" || fail "vault round-trip"

echo
if [ $fails -eq 0 ]; then echo "ALL TESTS PASSED"; else echo "$fails TEST(S) FAILED"; exit 1; fi
