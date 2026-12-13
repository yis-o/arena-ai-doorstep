# Decisions so far (plain English)

One line each. This is the state of the idea, not the technical detail.

1. **The agent runs in Arena. Your PC does the actual work.** Your program sits on your PC, connected to the chat.
2. **Connection = a browser extension,** not a public URL. The extension sits on the Arena page; your program sits
   on your PC. They talk locally.
3. **The agent's own cloud workspace is just a cache.** Nothing important lives there. Your disk is the workspace.
4. **The interface is one window:** your files on the left, chat in the middle, Arena's panel on the right.
5. **The left panel takes the hamburger sidebar's place,** because it's collapsible and nothing breaks.
6. **Two dials, not one.**
   - *Looking:* the agent can browse the whole PC (read-only), so it can find things — downloads, configs,
     whatever you point it at. One switch.
   - *Changing:* moving, deleting, writing, running — only inside the folder you granted, unless you click to
     allow a specific action elsewhere.
   - A short "ask me first" list for sensitive places (browser data, `.ssh`, wallets, password managers).
   - It runs as you, so Windows keeps it out of other accounts and system files for free.
   - Consequence: "it can't see my PC" is no longer the safety net. The **log** is — a receipt of folders
     visited is shown every turn. Anything it reads does go to the AI provider.
7. **Running things needs your click.** Before any command runs, you see the exact text and press Run.
8. **Undo exists.** A copy is saved before changes, so "put it back" is one button.

Still unknown (one thing): can the agent be told to use these tools, given it has its own? Answer: prompt it
clearly, and make the wrong path useless — it can't touch your disk except through your program.

Next question to settle: **how much is the agent allowed to do without asking?** Something like:

- Ask for every command (safest, most clicks)
- Ask only for things that change files or run scripts; reading is free
- Ask only outside the folder you granted
