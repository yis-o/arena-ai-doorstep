# 04 — Open questions

Genuinely undecided. Each has a recommended default so nobody is blocked; change them if you disagree.

---

### Q1. Which mode does M1 target — Direct or Agent Mode?

**Recommendation: Direct.** It is a plain one-reply chat, which makes completion detection and prompt injection
dramatically simpler, and it works on any provider. Agent Mode can follow once the loop is proven.
*Cost of being wrong:* if Agent Mode turns out to be the only mode people use, M1's adapter is throwaway.

### Q2. Is the extension first-class or a compatibility tier?

**Recommendation: first-class, but only one provider at first.** Eleven adapters is a later problem; one working
adapter is a decision.
*Cost of being wrong:* a too-narrow adapter becomes the architecture instead of an implementation detail.

### Q3. Windows first — what does "Windows" mean?

`%LOCALAPPDATA%` install, HKCU registry, tray icon, toast notifications. No installer framework decided.
**Recommendation:** ship a zip with a `start.bat` first (as ZeroScript does), sign it later. Packaging is a
distribution problem, not an M1 problem.

### Q4. How does a session begin and end?

Does the daemon trust any chat on arena.ai, or does the user pair each session (`@site` becomes active only after
a click in the tray)? Pairing costs a click but makes "which chat is driving my PC?" answerable.
**Recommendation:** pair per session in M1 — one click, and it removes a whole class of confusion.

### Q5. What happens when the model ignores the preamble entirely?

Nothing in the design *depends* on compliance — but a model that never emits a batch makes the product look dead.
**Recommendation:** after two turns with no batch, the daemon injects one short, plain reminder. That is the
ZeroScript "Reminder" chip, and it is worth copying exactly.

### Q6. Can two chats drive the same PC at once?

**Recommendation: no.** One active session; a second chat gets `BUSY` with a plain explanation.

### Q7. What is it actually called?

"Doorstep" is a working name and it is not great — it sounds like a delivery service.
**Recommendation:** keep it until M1 works, then rename once, everywhere, before anyone sees it.

---

## Answered, for the record

| Question | Answer |
|---|---|
| Does Arena accept a custom tool server? | **No** — verified by screenshot, `research/04` |
| Is a tunnel needed? | **No** — nothing is exposed |
| Does the agent's cloud workspace matter? | **No** — it's a cache |
| Can the agent read the whole PC? | **Yes**, read-only, no prompts |
| Can it change things outside the granted folder? | **Only with a click** |
