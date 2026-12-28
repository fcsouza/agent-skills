# Simulation tests

Tests for the part of the game that decides things. All of them run headless, without a renderer.

## Pick

| Need | Term |
|---|---|
| Say what "working" means for a system | Systems correctness, Invariants |
| Trust a green run | Vacuously true |
| Find cases you did not think of | Property-based testing, Fuzzing |
| Notice that behaviour changed | Golden / snapshot tests |
| Stop a worse build from merging | Regression gates |

### Systems correctness

What: the game does what its rules say in every state players can reach, not only on the path you played. It splits into safety (nothing bad happens) and liveness (something good happens in the end).
Apply: for each system, write two or three sentences of rules before testing: "a trade moves both items or neither". Turn each into an invariant or a scenario. Concurrency terms live in `game-backend-architecture`.
Best on: systems with value or many actors: trade, inventory, matchmaking, turn order, save data. Skip the ceremony for pure decoration such as particle spread.
Check: every rule in the list names the test that covers it. A rule with no test is a gap.

### Invariants

What: a statement that must hold after every step, whatever the input.
Apply: check them after each tick in tests. In production, check the cheap ones and log, not crash. Start with these:

- Currency is conserved: balances change only by named faucets and sinks (`game-economy-design`).
- HP stays between 0 and max.
- Each item has exactly one owner, or is on the ground, never both.
- Positions stay inside the world bounds.
- The tick number only increases.
- A finished match accepts no more moves.

Some compare two states (conservation, tick), so keep the previous state. `boilerplate/sim-harness.ts` passes both to each check.
Best on: server simulation and economy. Weak for "fun" or "looks right", which have no true or false. On a large world, checking everything every tick is slow: check touched entities, or every N ticks, and say so.
Check: plant the bug. Allow an overdraw and the currency invariant must report a tick.

### Vacuously true

What: "every X has property P" is true when there is no X. A test over an empty set passes and proves nothing.
Apply: give each invariant an `applies` test, count how often it was true, and fail at zero. Raise the floor for rare cases: require, say, 20 overdraw attempts (starting value, tune to your input generator). Assert that loops over query results ran: `expect(rows.length).toBeGreaterThan(0)` before the loop. In fast-check, `fc.statistics` shows how generated values spread.
Best on: every suite. It matters most with random inputs, where a narrow generator may never produce a death, a full inventory or a reconnect.
Check: run the harness with an input generator that does nothing. It must fail with "vacuous", not pass.

```ts
import { assertSim, runSim } from '../boilerplate/sim-harness';

assertSim(
	runSim({
		seed: 42,
		ticks: 5000,
		createState,
		step,
		inputs: randomCommand,
		invariants: [
			{
				name: 'no negative gold',
				applies: (_prev, _next, command) => command.type === 'spend',
				check: (_prev, next) => next.players.every((p) => p.gold >= 0),
			},
		],
		minExercised: 20,
	}),
);
```

### Property-based testing

What: you state a property that holds for all inputs. A library generates many inputs and, on failure, shrinks to a small failing one.
Apply: use fast-check 5 with `bun test` (`bun add -d fast-check`). The library prints `seed` and `path` for a failure; pass them back to `fc.assert` to replay it. For sequences of actions use model-based commands: each command has `check(model)` (may it run now?) and `run(model, real)` (do it on both, compare). Run them with `fc.modelRun`, or `fc.asyncModelRun` when a command awaits the server. Replaying commands also needs the printed `replayPath`, given to `fc.commands`.

```ts
import { expect, test } from 'bun:test';
import fc from 'fast-check';

test('a trade never creates gold', () => {
	fc.assert(
		fc.property(
			fc.array(fc.record({ from: fc.integer({ min: 0, max: 3 }), amount: fc.integer() })),
			(trades) => {
				const bank = createBank([100, 100, 100, 100]);
				for (const t of trades) bank.send(t.from, (t.from + 1) % 4, t.amount);
				expect(bank.total()).toBe(400);
			},
		),
		// After a failure: { seed: <printed>, path: '<printed>' }
	);
});
```

Best on: pure logic with a clear rule: inventory, economy, encoders, grid moves. Poor where the only property you can write repeats the code.
Check: break the rule on purpose. The report should show a short counterexample, not a list of 200 trades.

### Fuzzing

What: throwing random or broken input at the system to find crashes, hangs and state that breaks an invariant.
Apply: two targets.

1. The simulation: random input logs through `runSim`, one seed per run, many seeds in a nightly job. Bias the generator toward trouble: the same player twice in a tick, amounts of 0, -1 and `Number.MAX_SAFE_INTEGER`, actions on dead or missing entities.
2. The WebSocket handler, on a local server only: random text, random bytes, valid JSON with wrong types (`fc.jsonValue()`), huge arrays, messages before login. The server must answer with an error or close, keep its tick running and keep other players connected.

Set a time limit on each case so a hang counts as a failure.
Best on: parsers, message handlers, save loaders (`game-save-load`). It finds little about rules unless invariants run with it. Never fuzz a shared or production server.
Check: the log shows how many messages were accepted and how many rejected. All rejected means the fuzzer never got past the first validator.

### Golden / snapshot tests

What: store the output of a known run and compare later runs to it. For a game: the state hash every N ticks of a recorded input log.
Apply: record seed and inputs from a real session or a script. Run with `hashEvery: 60` and save the hashes in a JSON file next to the test. Compare with `toEqual`. The first hash that differs gives a window of N ticks: rerun with `hashEvery: 1`, or diff the two states. Update a golden only when the behaviour change was intended, and say why in the commit. A log stops being valid when input meaning changes: record it again.
Best on: determinism (lockstep, rollback, replays) and refactors that must not change behaviour. Noisy while rules change daily. Floating-point results can differ between engines and CPUs, so make and compare on the same runtime (`game-state-sync`).
Check: change one damage number. The test must fail and name a tick.

### Regression gates

What: a check in CI that blocks a merge when a measured thing gets worse than an agreed limit.
Apply: three gates cover most games. This skill's rule: set each limit from the current baseline plus a margin that a few runs on the CI machine show to be noise.

- Gameplay: golden hashes, invariants over fixed seeds, a bot that must still finish level 1.
- Performance: run N ticks with a full room, fail when the p99 tick time passes the budget. Shared CI machines are noisy, so keep the margin wide or use a fixed runner. `game-performance` owns how to measure.
- Bundle size: build and sum the output, fail above the budget.

```ts
const result = await Bun.build({ entrypoints: ['./src/main.ts'], minify: true });
if (!result.success) throw new Error(result.logs.join('\n'));
const bytes = result.outputs.reduce((sum, output) => sum + output.size, 0);
const budget = 1_500_000; // starting value: your current size plus a margin
if (bytes > budget) throw new Error(`bundle ${bytes} B is over ${budget} B`);
```

Best on: things with a number. Feel and beauty need people or a blind review (`visual-tests.md`). A gate that fails at random gets switched off: fix it or remove it.
Check: each gate has failed once on purpose.
