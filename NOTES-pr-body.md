# Note: how to update PR #2

`gh pr edit` **fails silently-ish** on this repo: it exits 1 with

    GraphQL: Projects (classic) is being deprecated ...

and rolls the entire edit back. The PR title and body had reverted to their
original design-only text twice because of this, and it looked like something
external was resetting them.

Use the REST API instead:

```sh
python3 -c "
import json
print(json.dumps({'title':'...','body':open('/tmp/pr2.md').read()}))" > /tmp/patch.json
gh api -X PATCH repos/yis-o/arena-ai-doorstep/pulls/2 --input /tmp/patch.json -q '.title'
```

Verify with `bodylen`, not just the exit code:

```sh
gh api repos/yis-o/arena-ai-doorstep/pulls/2 -q '{title:.title,files:.changed_files,adds:.additions,bodylen:(.body|length)}'
```
