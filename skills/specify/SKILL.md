---
name: specify
description: Use when the user wants a new feature or screen specified, planned, designed or scaffolded before code. Interviews the user, writes the spec to a file, draws the screens, waits for one approval, then plans, builds and ships by the rules of the repository. Not for bugs, renames or changes that need no decision. Triggers on "specify X", "spec out X", "write a spec", "design this feature", "scaffold feature X", "especifica essa feature", "faz a spec", "planeja essa feature".
---

# Specify

Take a feature from an idea to production: interview, spec, design, approval, plan, code, ship. The order is fixed. What goes in the spec and how code is built come from the repository.

Skip it for a bug, a rename or a change that needs no decision. A visual change to an existing screen skips the interview, the spec and the plan: read the rules, draw it, get the approval, then code and ship.

## Step 0: Read the rules of the repository

1. The "Specify" section of its `CLAUDE.md` or `AGENTS.md`. It may set: where specs go, extra sections of the spec, the order of the layers, the check to run at the end, and what to update when the feature ships.
2. A `.claude/skills/specify/SKILL.md` in the repository is an older local copy of this skill. Take from it everything that is specific to the repository: the sections of the spec, the order of the layers, the constraints, the check, and what to update on ship. The steps are the ones here, so a spec still goes in a file and still waits for approval.
3. Where the project keeps its index of features and its design canvas, if it has them.

What the repository says wins over the defaults below.

| Not set by the repository | Default |
|---|---|
| Folder of the specs | the one that already holds specs, else `docs/specs/<yyyy-mm-dd>-<slug>.md` |
| Order of the layers | the order that the last similar feature followed |
| Check | its scripts for typecheck, lint and tests |
| Index of features, canvas | none: skip what the steps say about them |

If the index or the canvas exists but this session cannot reach it, go on and tell the user what was not updated.

## Step 1: Interview

Read the index, the existing specs and the code near the feature first. It may be half built or already decided.

Then ask the user what changes the result: who it is for, how it behaves, the edge cases, the tradeoffs, what stays out. Use the question tool when there is one. Give a recommendation with each question. Do not ask what the code answers.

Record the feature in the index as started, if the index tracks that.

## Step 2: Spec

Write the file. Drop the sections that do not apply, and add the ones the repository asks for.

```markdown
# <Feature>

Status: waiting for approval
Design: <link, when there is UI>

## Problem
<who has it, when, and what it costs to leave it>

## Goal
<one sentence>

## Out of scope

## How it works
<the behaviour, with the edge cases and the errors>

## Decisions
<each choice from the interview, and why>

## Acceptance criteria
- [ ] <something a test or a person can check>

## Access
<who may do it, and what the others see>

## Data
<tables and columns, foreign keys, indexes, personal data, migration>

## API
<routes: method, path, input, the fields it returns>

## Screens
<pages and components, and which existing ones to reuse>

## Risks
<concurrency, isolation, money, abuse>
```

The spec is the contract. When a decision changes later, change the file in the same pull request.

## Step 3: Design

Only with UI. Draw it where the project keeps its designs, in the existing canvas and not in a new file: on the page of its area when the canvas has one page for each area, else on a new page. Without one, use the design tool the user prefers. Follow the design system of the project. For a new screen, show two or three directions that differ in layout, and let the user pick. Put the link in the spec.

## Step 4: Approval

Present the spec and the design together, once: a short summary, the links, and what is still open. Mark the feature in the index as waiting for the user.

**Write no code before the user approves.** An answer to a question is not an approval. After it, set `Status: approved on <date>` in the spec, if there is one, and update the index.

## Step 5: Plan

Turn the spec into steps in the repository's order of layers. For each one: the files to create or change, the existing code to reuse with its path, and new dependencies. Each step is one result that can be checked by itself, such as "the route answers and its test passes". Track them with the task tool when there is one, with their dependencies.

If the plan shows that the spec is wrong, stop and take the change to the user.

## Step 6: Code

One step at a time: write the test first where the repository asks for it, write the code, run the check for what changed, then go to the next step. At the end run the full check of the repository. While it fails, the feature is not done.

Go through the acceptance criteria one by one and say how each was checked.

## Step 7: Ship

Ship the way the repository does. In the same pull request, update the spec and the documents that changed. When the feature is live, mark it in the index as live, with links to the spec and the pull request.

## The section in a repository

A repository adapts this skill with a short section in its `CLAUDE.md`. All lines are optional:

```markdown
## Specify

- Specs: `docs/specs/<yyyy-mm-dd>-<slug>.md`
- Add to the spec: <sections this product always needs>
- Order: <layers, first to last>
- Check: <command>
- On ship: <documents and index to update>
```
