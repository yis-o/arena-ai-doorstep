# 05 — Panel layout (decided): local files left, Arena's stuff right

**Decision:** the Doorstep panel docks **left**, taking the space of Arena's hamburger sidebar, which is
collapsible. Arena's own workspace/files panel stays on the right, untouched, as the "just in case" view.

Reason it's right: it matches every editor people already know — explorer on the left, content/diff on the right —
and it puts **your** files in the position that means "the real thing," while Arena's panel keeps meaning "the
agent's copy."

```
┌──────────────┬───────────────────────────┬───────────────────┐
│ ☰  @site  ⌄  │                           │  Arena workspace  │
│ ─────────────│      chat + agent         │  ── their copy ── │
│ ▾ src        │                           │  gallery.tsx (Δ)  │
│   gallery.tsx│  "add lazy loading to      │  …                │
│   index.tsx  │   the gallery"            │                   │
│ ▸ public     │                           │  (diff / preview) │
│ ▸ tests      │  agent: done — 2 files    │                   │
│              │                           │                   │
│ ─────────────│                           │                   │
│ ⟲ undo turn  │                           │                   │
│ ⚠ 1 approval │                           │                   │
└──────────────┴───────────────────────────┴───────────────────┘
   ↑ ours            ↑ theirs, unchanged         ↑ theirs
```

## What goes in the left panel

- **Handle switcher** at the top: `@site ⌄` — switches between granted folders, or opens the PC-side picker to add
  one. Never a raw path; the path lives in the tray app.
- **File tree** of the granted folder. Marked-up states: modified this turn (dot), locked/out-of-scope (🔒,
  visible but unbrowsable — this is the "adjacent zone" from doc 02), ignored by policy (`node_modules`, `.git`).
- **Bottom bar:** `⟲ undo last turn` (checkpoint revert) and a small approvals badge that appears only when
  something is waiting.
- **One honest status line:** `read-only` / `can edit` / `disconnected`.

Everything else — diffs, previews, what the agent wrote — is Arena's right panel. Don't duplicate it. Duplication
makes people distrust the copy that matters.

## The useful bit of keeping their panel

Because their right panel shows the **sandbox** copy and ours shows the **disk**, a divergence indicator is
possible and genuinely helpful: when the agent has changed files in the cloud that haven't been applied locally,
show a small `≠` next to those files in *our* tree. That turns "just in case" into "here's exactly what's out of
sync," which is the difference between reassurance and an actual feature.

## Implementation: two stages, the first one has zero risk

**Stage 1 — occupy the collapsed slot (overlay, no layout shift).**
Arena's sidebar collapses to a narrow rail (~56 px) when you close it. Put our panel there: when their sidebar is
collapsed, ours is shown at its full width (260 px) floating over that empty strip; when they open theirs, ours
collapses to its rail. Nothing in Arena's layout is modified, so nothing in Arena can break — and it visibly
respects the "don't fight it" rule.

Drawbacks: chat horizontal space shrinks only while their sidebar is closed, and their sidebar opening hides ours.
Readable and honest, and it's a fine permanent home if you like the "one sidebar at a time" behaviour.

**Stage 2 — real dock (shift Arena right).**
Only if the overlay feels cramped. Shift the app container, not `body`:

```css
body > #root, body > #__next        { margin-left: var(--doorstep-w, 260px); }
```

`position: fixed` elements ignore margins, so Arena's sticky header/composer will need explicit nudges
(`left: var(--doorstep-w)`) or they'll slide under our panel. Expect a few of those; patch them as you find them
and don't be surprised. This is the only place where you have to touch their layout, so keep it in one stylesheet
you can delete.

**Mounting:** `document.body.prepend(host)` with a **shadow root** inside it (`host.attachShadow({mode:'closed'})`).
The closed shadow root is the important detail — Arena's page CSS can't restyle your panel, and page scripts get no
handle to read it or click it. That's the same isolation that makes the approval surface trustworthy (doc 03 §6).

**Surviving re-renders:** Arena is a React app and will blow away foreign nodes in its own containers. Mounting
directly under `body` (not inside theirs) is the trick; then watch with a `MutationObserver` and re-attach if the
host gets removed. Keep the panel's state in the extension's service worker, so a remount restores instantly
instead of flashing empty.

## Sizing and behaviour

| Thing | Value | Why |
|---|---|---|
| Width | 260 px, resizable 200–420 | matches Arena's own sidebar |
| Collapsed | 48 px icon rail | same rhythm as theirs |
| Remembered | yes, per browser | nothing more annoying than a panel that forgets |
| Auto-collapse | when viewport < ~1100 px, collapse ours first | chat is the point; the tree is the accessory |
| Toggle | click the rail, plus `Alt+Shift+D` | keyboard path for people who live in editors |
| Z-index | above Arena's canvas, below their modals | never trap the user behind your panel |

## What the panel must never do

- Never show a real filesystem path (use handles).
- Never let the page render into it, or read from it (closed shadow root).
- Never be the *only* place an approval can be granted — the tray/toast path stays primary, so a page-with-no-panel
  is still safe.
- Never block Arena's own controls. If the panel and Arena fight over a click, Arena wins.
