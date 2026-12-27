# Agent queue

Work a background agent could pick up without a conversation. `FEEDBACK.md` says what
the user wants. This folder holds the pieces small and clear enough to hand over.

Status, 2026-12-25: **nothing reads this folder automatically yet.** A brief runs only
when the user approves it by hand.

The four briefs in `proposed/` all ran on 2026-12-25. **Don't run them again.** Their
checked findings are in `FEEDBACK.md`. They stay here until the user says keep or drop.

## How a brief moves

| Where it is | What it means | Who moves it |
|---|---|---|
| `proposed/` | A draft. Never runs | Any session or agent may add one |
| `ready/` | The user said yes to this exact text, to run once | Only on the user's word |

A session must not move its own brief to `ready/` without the user naming it. Editing a
brief in `ready/` sends it back to `proposed/`.

After it runs, the user keeps or drops the result. If kept, put the findings under the
matching `FEEDBACK.md` entry. Either way, delete the brief.

## What may go in a brief

**This repository is public, and briefs go to a cloud model.** Public questions only. No
Daily OS cards, health, money, names of other managers, keys, or details of the user's
computers and accounts.

Research only for now. Code jobs need a separate yes, and would end in a draft pull
request, never a merge: merging here deploys to production.

## Writing one

One file per job, named with lowercase letters, numbers and dashes. The settings are the
ones the scheduler accepts, and it refuses any others:

```text
---
title: What the user will see in a list
plan: gemini
kind: research
minutes: 15
---
The request. It must make sense to someone who has never seen this repository.
```

A good brief says which decision the answer is for, what to compare, and what "finished"
looks like. Ask for a link behind every claim. Earlier reports cited a page that didn't
exist, so also ask the agent to list anything it could not open or confirm.
