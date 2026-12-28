---
name: game-testing
description: >-
  Proving that a game works: invariants and property tests on a headless simulation, fuzzing of inputs and WebSocket messages, replay and golden state hashes, performance and bundle regression gates, visual regression screenshots, A/B captures with blind review, and git bisect. Use when a rule breaks only sometimes, a fix cannot be reproduced, a change made the game look, feel or run worse, tests pass but the bug ships, or an agent must judge its own screenshots.
---

# Game Testing

A game test answers one question: what would be on screen, in the database or on the wire if this were broken? Pick the test from the failure, then check that the test can fail.

## What can go wrong, and which test

| What can go wrong | Test | Read |
|---|---|---|
| A rule is broken: money appears, HP goes below zero, an item has two owners | Invariant plus property test on the headless simulation | `references/simulation-tests.md` |
| The server crashes or corrupts state on odd input | Fuzz random input logs and malformed messages | `references/simulation-tests.md` |
| Same seed, different result | Replay a recorded input log and compare golden state hashes | `references/simulation-tests.md` |
| The picture changed | Visual regression against a reference screenshot | `references/visual-tests.md` |
| It looks or feels worse, and no number says so | A/B captures plus blind review | `references/visual-tests.md` |
| It was fast, small or winnable before | Regression gate in CI | `references/simulation-tests.md` |
| It worked last week | Bisect | `references/visual-tests.md` |
| The design is not fun or not clear | A playtest, not an assertion | `game-design-fundamentals` |

## Vacuous tests

A check passes when its condition holds, and also when it never ran on a real case. "No player ever has negative gold" is true in a simulation where nobody spends. This is the most common way a green suite lies.

1. Every invariant says when it applies. Count the cases.
2. Fail the run when a count is zero.
3. Show each invariant failing once: plant the bug it should catch, run, see the message, remove the bug.
4. Do the same for screenshot tests: change one colour and watch the test fail.

`boilerplate/sim-harness.ts` does steps 1 and 2 for a headless simulation.

## Order of work

1. Make the simulation a function: state, input and seeded random numbers in, state out. No clock, no `Math.random`, no database. `game-state-sync` explains determinism and the fixed timestep.
2. Write the invariants for the rules that cost most when broken: currency, items, win conditions.
3. Drive them with generated inputs. Keep each failing seed as a fixed test.
4. Record one input log per important scenario and store its hashes.
5. Add screenshots for the few screens that break often.
6. Gate CI on all of the above. `ci-cd-game` owns the workflow files.

## Pitfalls

- **A test that cannot fail.** See "Vacuous tests".
- **Updating the golden to make CI green.** A new hash or screenshot is a claim that the change was meant. Look at the difference first, and commit it apart from unrelated work.
- **Testing through the renderer what the server decides.** The server owns the rules, so test them headless. Screenshots are for pictures.
- **Unseeded randomness.** A failure you cannot replay is a rumour. Print the seed with every failure.
- **Screenshots from two machines.** Font and GPU rendering differ. Make and compare references on one image.
- **Judging your own change while knowing which is new.** Shuffle the labels and use a fresh reviewer.

## Files

- `references/simulation-tests.md`: read when testing rules, invariants, property tests, fuzzing, golden hashes or CI regression gates.
- `references/visual-tests.md`: read when judging pictures or feel: A/B captures, blind review, reference matching, look development, screenshot tests, playtests and bisecting.
- `references/sources.md`: read when checking where a claim comes from.
- `boilerplate/sim-harness.ts`: copy when you have a deterministic step function and want seeded or recorded runs, counted invariants, state hashes and the first failing tick.

## Related skills

- `game-state-sync` for determinism, fixed timestep and replay of inputs.
- `game-backend-architecture` for concurrency correctness.
- `ci-cd-game` for the workflow that runs the gates and for kill switches when a test missed something.
- `game-performance` for how to measure what a performance gate checks.
- `game-design-fundamentals` for planning a playtest with people; `game-playtest` for a paper playtest before anything is built.
- `formal-verification` for proving a design with TLA+, and `bombadil` for fuzzing a web UI. Both ship in this repo's `fstack` plugin: use them if it is installed.
