# Design rules

Short. These are the rules that keep the interface honest, not a visual spec.

## The one sentence

**Your files on the left, the conversation in the middle, Arena's stuff on the right.**

Nothing is duplicated. Left is the truth (your disk). Right is Arena's copy. If they disagree, that disagreement is
information — show it, don't hide it.

## The panel

| | |
|---|---|
| Width | 260 px, resizable 200–420 |
| Position | the strip left empty by Arena's collapsed sidebar |
| Behaviour | hides entirely when Arena's sidebar opens (decision #6) |
| Collapsed state | never shown — the whole panel hides; the status pill carries the state (#10) |
| Isolation | a closed shadow root — the page cannot restyle it, read it, or click it |
| Keyboard | `Alt+Shift+D` toggles it |

Contents, top to bottom:

1. `DOORSTEP` + connection dot (`● connected` / `● disconnected`)
2. `@site ⌄` — the granted folder; switching or adding happens in the tray app on the PC, never in the page
3. the file tree, with three marks only:
   - **orange dot** — changed this turn
   - **🔒** — exists, outside the grant, will need a click
   - **dimmed** — ignored by policy (`node_modules`, `.git`)
4. the **approval card** (see below)
5. `⟲ Undo last turn`
6. one grey line: what was visited this turn

## The approval card

The most important six square centimetres in the product.

```
┌──────────────────────────────────┐
│ RUN THIS?                        │
│ move assets/*.png assets/img/    │  ← monospace, exact, never truncated
│                                  │
│ [ Run ]  [ Skip ]                │
│ requested by this session · 4 min │
└──────────────────────────────────┘
```

Rules:
- **The exact text**, monospace. Never a description, never a summary, never a shortened version.
- **Always shows the path.** If a command touches something outside `@site`, that fact is stated in words above
  the buttons, not hidden in a detail view.
- **Run is never the default action** for anything outside the grant. Enter does not approve.
- **Skip is a real answer.** It stops this action and tells the agent, which can try something else.
- **One card at a time.** A queue behind it, with a count. Never two competing choices.
- **Never only in the panel** when the panel is hidden — the pill is amber and clicking opens it.

## Status colours

Three things, three colours, used consistently everywhere:

| | |
|---|---|
| green | working / connected |
| amber | waiting for you |
| grey | idle |

Red is not used. Nothing here is an emergency, and red trains people to panic.

## Text

- Plain words. "Move 12 images into `assets/img`?" not "executing filesystem operation".
- No exclamation marks, no celebration, no "Great job!".
- The receipt is a sentence, not a table: *"Read 14 files, changed 2, ran nothing."*
- Paths in monospace, always full and canonical. Never a shortened path, never a guess.

## Motion

Almost none. Two exceptions: the status pill pulsing slowly while working, and the approval card appearing without
animation (it should not sneak up).

## What it must never do

- Show a real filesystem path in the page's own text (handles only — `@site`).
- Render anything the page can read or click.
- Block or cover Arena's own controls. If we fight over a click, Arena wins.
- Survive in a state where the user cannot see that it's waiting.
