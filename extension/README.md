# Extension — step 2

A real Chrome/Edge extension that puts the Doorstep panel on **arena.ai**. No PC daemon yet, no tool calls. This
step answers one question: *can we live on that page without breaking it?*

## Install (2 minutes)

1. Chrome or Edge → `chrome://extensions` (Edge: `edge://extensions`)
2. Turn on **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the folder `extension/` — the one containing `manifest.json`
5. Open <https://arena.ai/agent> and reload the page

You should see the panel on the left, with the file tree and a `RUN THIS?` card.

## What to try

| Action | Expected |
|---|---|
| `Run` / `Skip` | card disappears, a demo line updates at the bottom |
| `Undo last turn` | becomes enabled after `Run`, then disables again |
| `Alt+Shift+D` | panel hides → a pill appears bottom-left |
| Click the pill | panel comes back |
| Reload the page | panel comes back on its own |
| Your own sidebar toggle | **does the panel hide?** — right now only `Alt+Shift+D` does it |

## What I need from you

The inspector. Open the console (`F12` → Console) on the Arena page and run:

```js
__doorstep.copy()
```

That copies a JSON report. Paste it here. It tells me:

- what the composer element actually is (`textarea`? `contenteditable`? which class?)
- what assistant messages look like in the DOM
- how wide Arena's sidebar is
- whether our host survived the page's re-renders

That single blob replaces about a dozen guesses I'd otherwise be making.

## Known limitations of this step

- Demo data only. The tree is hard-coded; `assets` with the 🔒 is fake.
- Hiding is bound to `Alt+Shift+D`, not to Arena's real sidebar button. Once we know which element that is, we bind
  to it directly.
- No daemon, so nothing on the panel reflects your real machine.
- Chrome's DevTools stays closed on reload; open it after the page loads if you see nothing.

## Troubleshooting

**No panel.** Check `chrome://extensions` — is there an error card? Click "Errors". Then confirm the URL starts
with `https://arena.ai/`.

**Panel appears then vanishes.** Arena removed our host and the `MutationObserver` failed to re-attach. Run
`__doorstep.report()` and send it — `attached: false` tells me exactly that.

**Panel appears over Arena's sidebar instead of beside it.** Expected for now: we sit at `left: 0`. Once the real
sidebar width is known, the panel offsets by it.
