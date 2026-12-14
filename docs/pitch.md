# Doorstep

*A working name. An AI agent that can use your actual computer.*

## The problem

AI agents are smart, but they live in a browser tab. They cannot see your files, your folders, your scripts.
So you copy-paste, upload zips, and describe your own computer to a machine that has never touched it.
Everything useful on your PC stays out of reach.

## The idea

Two small pieces:

- **A program on your PC.** It talks to your files and nothing else.
- **A browser extension.** It sits on the AI chat page and carries messages between the chat and that program.

Together, the chat gets hands. It can look around your computer, read files, move folders, run scripts.
You watch it happen in one window: your files on the left, the chat in the middle.

## The rules that make it safe

- **Looking is free.** The agent can search your whole PC, so it can find things you forgot about.
- **Changing needs a click.** Before anything is moved, deleted, written or run, you see the exact command and
  press Run. Inside the folder you picked, it can work on its own.
- **Undo always exists.** A copy is saved first, so "put it back" is one button.
- **The log stays short.** "Looked in Downloads and Pictures this turn." Not a wall of file names.

## Who it is for

Anyone who works on their own machine. Developers, designers, people with a Downloads folder they are afraid of.
Not a tool for cloud work. A tool for *your* computer.

## Why it can work now

Three things changed recently:

- A standard called **MCP** exists now. AI tools can be plugged in like appliances instead of built by hand.
- Chat models are good enough to plan a task and follow a format.
- Browsers can now talk to a local program safely, through extensions.

An existing project, **ZeroScript**, already proved the pattern: a browser extension plus a local program drives
Roblox Studio from a normal chat. Nobody has done it for the whole computer yet.

## What is not proven yet

- Whether Arena (or another provider) lets you plug in your own tool. If not, the extension carries everything,
  which works but is slower.
- Whether a busy agent can be trusted to follow a protocol. Prompting helps. A good design does not depend on it.

## Where it starts

Version one is **read-only**: one folder, no changes, no scripts. If that is already useful — and it is — then
approvals and commands are added next. Step by step, never all at once.
