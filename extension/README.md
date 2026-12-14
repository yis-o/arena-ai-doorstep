# The extension

A Chrome/Edge MV3 extension that puts the Doorstep panel on **arena.ai**, reads
the assistant's replies, and sends messages into the chat.

No daemon yet, no tool calls. Reading and sending are verified; the daemon is the
next milestone.

## What it does, in order

1. **Watches the transcript.** One report per finished reply, never the reasoning
   rows or your own prompts.
2. **Closes Arena's review panel** when it appears. It never answers it — `✕` and
   `Esc` mean "not now", not "yes" or "no".
3. **Sends.** `Follow-up: one` sends a single test message after the next reply;
   `Loop: 3` sends one after each reply for three rounds.
4. **Checks its own work.** A send only counts when a new user turn carrying our
   text appears in the transcript. An empty composer proves nothing.

## The panel rows

| Row | Meaning |
|---|---|
| `composer` | the editor element found, or `none` |
| `sender` | who the last turn came from |
| `last reply` | size of the last reported answer |
| `seen` | candidates found / reports made |
| `send` | `ready`, or `blocked · no composer` |
| `Loop: N` | rounds planned; becomes `Stop loop` while running |

## Install / update (2 minutes)

1. Chrome or Edge → `chrome://extensions` (Edge: `edge://extensions`)
2. Turn on **Developer mode** (top-right toggle)
3. **Load unpacked** → select the folder `extension/` — the one containing `manifest.json`
4. Open <https://arena.ai/agent>
5. **After any code change: click the ⟳ reload icon on the extension card, then reload the tab.**

## Controls

| Keys | Does |
|---|---|
| `Alt+Shift+D` | show / hide the panel |
| `Alt+Shift+X` | show / hide the measurement overlay |
| `Alt+Shift+←` / `→` | nudge the panel 8 px left / right (remembered) |

Console helpers: `__doorstep.report()`, `__doorstep.copy()`, `__doorstep.nudge(12)`, `__doorstep.measure()`.

## How positioning works

Nothing is hard-coded. On load and on every layout change the extension measures:

- **header height** — the panel starts *below* Arena's top bar, so it never covers it
- **sidebar width** — the panel starts *after* Arena's sidebar
- **expanded or collapsed** — a thin rail (≈48 px) means "collapsed, show the panel"; anything wider means Arena's
  own sidebar is open, so ours **yields entirely** (decision #6) and a pill appears instead

If the result is a few pixels off, nudge it. The value is stored and reapplied on every reload.

## What to look at after loading

1. **Does the panel sit clear of Arena's sidebar and header?** It should start just right of the rail and just
   below the top bar.
2. **Press `Alt+Shift+X`.** The overlay shows the boxes we detected:
   - `header` — the element name and height we found
   - `sidebar` — name, width, and whether we think it's collapsed or expanded
   - `composer` — the input box we found
   - `attached` — `yes` means our host survived the page's re-render
3. **Open Arena's own sidebar.** The panel should vanish and the pill appear.
4. **Click the pill.** The panel should come back over the top.

## What I need from you

The overlay screenshot is ideal (or `__doorstep.copy()` pasted here). Specifically:

- if `sidebar` says `none` or a silly width, the panel will sit in the wrong place — that's the number to fix
- if `composer` says `none`, we cannot type into the chat yet, and that is the next thing to solve
- if `attached` says `NO`, the page is deleting our host

## Step 3a — the chat adapter

A section at the bottom of the panel. **Off by default** — press `off` to arm it, then `Auto: off` to turn
automation on. It then reports every new reply by itself, with no clicks.

| Control | Does |
|---|---|
| `off` / `armed` | the master switch. Disarmed means nothing is read and nothing is typed |
| `Read last reply` | waits until the assistant's message stops changing (700 ms of quiet, 90 s cap), then reports its length |
| `Auto: off/on` | automation. Armed **and** Auto on = it reports every completed reply on its own |

Why so cautious: this is the first part of the project that can act on a live conversation. So it *reports* and
*types*, and decides nothing. Reading is refused when unarmed; a timeout is reported as unknown, never as a reply.

### What to check

1. Arm it, turn `Auto` on
2. Send a message. Do not touch the panel.
3. When the answer finishes streaming, the `read` row fills in by itself
4. Send a second message — it must fire again. **`seen N found · M reported`** should count matches, not
   everything the page contains

If typing fails with `INSERT_FAILED`, the composer rejects synthetic input and we need a different approach —
that is a real finding, not a bug to hide.

## Known limitations of this step

- Demo data only. The tree is hard-coded; `assets` with the 🔒 is fake.
- Hiding is bound to `Alt+Shift+D`, **not** to Arena's real sidebar button. Once we know that element, we bind
  to it directly.
- No daemon, so nothing on the panel reflects your real machine.
- Our panel ends up *behind* Arena's sidebar when it opens — deliberate, see above.

## Reporting a problem (one click)

Something looks wrong? **Click `Copy report`** at the bottom of the chat-adapter section, then paste it here.

The report contains everything needed to diagnose it without a second round trip:

- extension version, URL, timestamp, viewport
- measured header / sidebar / toggle / composer / theme
- which reply element was chosen, and its length
- detection counters (`found`, `reported`, last report time)
- the last 30 detection events
- **every candidate element with its score and why** — chrome, transient, faded, role, and the first 50 characters

No console, no shortcuts, no instructions to remember.

## Troubleshooting

**No panel.** Check `chrome://extensions` for an error card. Then confirm the URL starts with `https://arena.ai/`.

**Panel over the sidebar.** Press `Alt+Shift+→` a few times, and send me the overlay — the measured `sidebarW` is
too small.

**Panel vanished after a second.** Usually Arena's sidebar opened (or we misdetected it as expanded). The overlay
will say `expanded → panel yields`. Press `Alt+Shift+D` to force it back.


## Copy page snapshot

`Copy page snapshot` copies the anatomy of the live page as text: the
composer's ancestor chain, every button near it with its box and computed
style, the review panel's markup, the last five transcript turns, every
published `data-*` attribute on the page, and every visible button with its
label.

It exists because guessing at markup cost more time than the adapter did. When
something behaves unexpectedly, take a snapshot — it answers "what is actually
there" without anyone opening devtools or pasting fragments by hand.

## Tests

```sh
npm test
```

Plain node, no browser, no dependencies. The tests run the real source files and
assert on behaviour and on the shape of the code — they are documentation of
decisions as much as checks. `node tests/<file>.js` runs one.

They cannot prove the live page works. Several times during step 3a they passed
while the real thing failed, because the fixture disagreed with Arena. When
something looks wrong in the browser, take a page snapshot rather than trusting
a green test.
