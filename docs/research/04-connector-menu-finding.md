# 06 — Evidence check: the connector menu (answer: no custom URL)

**What the screenshots showed** (since deleted; the finding below is what they established): the whole Connectors
panel, scrolled top to bottom. Seventeen curated services, every one with a brand logo and a one-line description:

GitHub · Drive · Docs · Notion · Gmail · Linear · Calendar · Slides · Sheets · Dropbox · Vercel · Supabase ·
WordPress · Figma · (and more below the scroll in the same style)

Every row is either a **toggle** (GitHub, already connected) or a **+** that starts that service's own OAuth flow.

**There is no "Add custom connector", no URL field, no "Server" entry.** The panel ends at the last curated
service.

## What this settles

Doc 02 assumed the connector URL question was a five-minute test that decided the architecture. It is now a
**no**:

- **Door A (custom MCP connector) is not available** in this build of Arena, for this account. Anything that
  depends on pasting your own server URL is out.
- The only connectors that will ever exist are the curated ones. You cannot add a program on your PC to the list.

## What it does not settle

It doesn't prove the capability doesn't exist at all — it might be behind a tier, a feature flag, or shipped
later. So: **re-check after any Arena update**, but do not build on it. Design as if it never arrives.

## What survives

Everything that matters. Doc 03's Path B (`Direct + extension`) never needed a connector, and it is now **the**
path rather than the fallback:

| | Before | Now |
|---|---|---|
| Path A — Agent Mode via connector | probably works | **not available** |
| Path B — extension carrying tool calls | fallback | **primary** |
| Tunnel / public URL | needed for A | not needed at all |
| MCP | the way in | still useful *inside* (your daemon can speak MCP to local apps, as ZeroScript does with Roblox) |

Two silver linings:

1. **No inbound exposure.** The extension design needs no public URL, no tunnel, no open port. Strictly safer,
   and simpler to explain.
2. **It works on other providers too.** The same extension works wherever a chat UI exists — which is what you
   wanted for publishing.

## The one consequence to design around

Without a connector, the agent cannot call your tools natively. It must **say** them in the chat (doc 04). That
means:

- The prompt preamble is load-bearing, not optional.
- Batching matters more, not less — one turn per batch is the only way this stays usable.
- The cloud workspace *becomes* the scratch space, which matches what you said: it's a ~128 MB cache, the real work
  is on your PC.

## Re-check list (five minutes, after any Arena update)

1. Connectors panel: is there an "Add custom" or a URL field anywhere (including under a "+" menu)?
2. Settings / Workspace settings: any "MCP servers" page?
3. On a Pro/Team tier: does the panel grow a new entry?
