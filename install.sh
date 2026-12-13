#!/bin/sh
# Doorstep installer — https://github.com/yis-o/arena-ai-doorstep
# Usage:  curl -fsSL https://raw.githubusercontent.com/yis-o/arena-ai-doorstep/main/install.sh | sh
set -e

REPO="${DOORSTEP_REPO:-yis-o/arena-ai-doorstep}"
REF="${DOORSTEP_REF:-main}"
DEST="${DOORSTEP_HOME:-$HOME/.local/bin}"

need() {
    command -v "$1" >/dev/null 2>&1 || {
        echo "error: '$1' is required but was not found in PATH" >&2
        exit 1
    }
}

need curl
need git
need python3

PYVER=$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')
echo "python3 $PYVER: ok"

mkdir -p "$DEST"
curl -fsSL "https://raw.githubusercontent.com/$REPO/$REF/doorstepd.py" -o "$DEST/doorstep"
chmod +x "$DEST/doorstep"

case ":$PATH:" in
    *":$DEST:"*) ;;
    *) echo "note: $DEST is not in your PATH — add it (e.g. in ~/.zshrc: export PATH=\"\$PATH:$DEST\")" ;;
esac

echo
echo "Installed: $DEST/doorstep"
echo
echo "Next steps (in the project you want the agent to reach):"
echo "  1. cd /path/to/your/project"
echo "  2. doorstep init"
echo "  3. paste the line it prints to your Arena.ai agent in chat"
echo "  4. doorstep run"
