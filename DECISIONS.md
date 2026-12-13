# Decisions so far (plain English)

One line each. This is the state of the idea, not the technical detail.

1. **The agent runs in Arena. Your PC does the actual work.** Your program sits on your PC, connected to the chat.
2. **Connection = a browser extension,** not a public URL. The extension sits on the Arena page; your program sits
   on your PC. They talk locally. **Confirmed by screenshot: Arena's connector menu has no "add custom server"
   option** — 17 curated services, nothing else. So the extension is the only road, not a fallback. No tunnel, no
   open port, no public URL anywhere. Re-check after any Arena update; design as if it never arrives.
3. **The agent's own cloud workspace is just a cache.** Nothing important lives there. Your disk is the workspace.
4. **The interface is one window:** your files on the left, chat in the middle, Arena's panel on the right.
5. **The left panel takes the hamburger sidebar's place,** because it's collapsible and nothing breaks.
6. **Two dials, not one.**
   - *Looking:* the agent can browse the whole PC (read-only), so it can find things — downloads, configs,
     whatever you point it at. One switch.
   - *Changing:* moving, deleting, writing, running — only inside the folder you granted, unless you click to
     allow a specific action elsewhere.
   - It runs as you, so Windows keeps it out of other accounts and system files for free.
   - Consequence: "it can't see my PC" is no longer the safety net. The **log** is — see #9.
7. **Running things needs your click.** Before any command runs, you see the exact text and press Run.
8. **Undo exists.** A copy is saved before changes, so "put it back" is one button.

9. **The log stays vague.** No full file-explorer tree of the whole PC. The left panel stays focused on the
   granted folder; wandering is reported as a short summary of folders visited ("looked in Downloads, Pictures
   this turn"), not every file. Also keeps the interface calm.
10. **No privacy warnings, no scare screens.** The owner has decided reading is fine. The guards that remain are
    the ones that stop *damage* — approvals for changing things and running commands, and undo. Not surveillance
    of what the agent reads.
11. **Fixed: reading is free everywhere; changing and running need a click, except inside the granted folder.**
    That was the open question — this is the answer.

Still unknown: can the agent be told to use these tools, given it has its own? Answer: prompt it clearly, and make
the wrong path useless — it can't touch your disk except through your program.
