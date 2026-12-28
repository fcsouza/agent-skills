# Contributing

[Open an issue](https://github.com/fcsouza/agent-skills/issues/new/choose) before you change the tools or add a skill, so we can agree on the need. Send small fixes straight as a pull request.

## How a skill is laid out

All skills follow a flat layout:

```
skills/<skill-name>/
├── SKILL.md            # Main skill file (YAML frontmatter + body)
├── references/         # Deep-dive reference files (optional)
├── templates/          # Document and config templates (optional)
├── boilerplate/        # Starter code to copy and customize (optional)
└── ARCHITECTURE.md     # System design decisions (optional)
```

The eight workflow commands sit under `skills/game-dev-commands/<name>/`.

- `SKILL.md` is always the entry point — read this first
- `references/` holds deep-dive files that `SKILL.md` links to
- `templates/` are document/config templates to fill in
- `boilerplate/` files are starter code, copy and customize
- `ARCHITECTURE.md` explains system design decisions

## Checks

The game-dev skills have a lint, a typecheck and CI.

```bash
bash tools/check-skills.test.sh
```

```bash
tools/check-skills.sh --final
```

```bash
bun install --frozen-lockfile && bun run typecheck
```

```bash
bun test --parallel tests
```

- `tools/check-skills.sh` checks names, that each frontmatter is valid YAML, links, the marketplace list, the index and the README against each other, that each vocabulary row points at a file with an entry for the term, banned strings, and that each skill keeps its citations in `references/sources.md`. `.github/workflows/skills.yml` runs all four commands on every pull request and on `main`.
- `tests/` holds the tests of the scripts in `game-sprites` and `game-vfx`, and of the example game. No test calls a paid API. The clip tests need `ffmpeg`.
- `examples/` holds a small game made with the skills. It imports the skills' own files, so the typecheck fails when a skill's API changes under it. `tests/examples/` covers its rules, not its drawing.
- A few files exist in two skills, because each skill must run when it is installed alone. Lint check K1 fails when a copy drifts from its original.
- The skill plugins in `.claude-plugin/marketplace.json` use `"source": "./skills"`, and their skill paths are relative to that folder. Keep it that way. Claude Code installs dependencies into each cached plugin version when the plugin root has a `package.json` and a lockfile, so a `./` source would copy the typecheck's `node_modules` into every install.
- The typecheck compiles every `boilerplate/` and `templates/` file against the versions pinned in `package.json`. Each file that imports a package starts with a `// Verified against: <pkg> <version> (<date>)` line. When you bump a version, rerun the typecheck and update that line.
- To re-verify a source, open the URL in its `references/sources.md` line and check that the page still supports the claim after `supports:`. If it does not, fix or remove the claim and the line, and update the `checked` date.
- `tools/eval-game-dev.sh` runs the eval suite in `evals/game-dev/` against a temporary copy of the game-dev skills, because the repo root is a marketplace and `claude plugin eval .` finds no plugin there. Pass `claude plugin eval` options through, for example `--case 'trigger-*' --concurrency 4`. Only the last `--case` counts, so pass one glob per run. Each case is a real Claude run on your account, so the full suite costs money. Reports land in `evals/results/`, which git ignores.
- A new game-dev skill needs a trigger case in `evals/game-dev/trigger-<name>/` and its name in every `trigger-negative-*` grader. Lint check E1 fails until both exist.
- `tools/eval-nano-banana-3.sh` runs the trigger evals in `evals/nano-banana-3/` against a temporary plugin that holds only that skill. It takes the same options. The plugin holds one skill, so these evals do not test the skill against others that cover nearby ground.
- Both scripts call `tools/eval-suite.sh <suite>`, which builds the temporary plugin for any folder in `evals/`.
- When a skill never fires, run `/skill-doctor` in Claude Code and tighten that skill's `description`.
