# Claude Code mods

Mods are Claude Code plugins built on function hooks, except [typescript-native-lsp](#typescript-native-lsp), which only names a language server. They run inside Claude Code and can guard tool calls or draw above the prompt. Each folder here is one mod. They need Claude Code 2.1.287 or later.

| Mod | What it does |
| --- | --- |
| [commit-guard](commit-guard/) | Blocks a commit whose staged diff holds a home-folder path or a `link:`/`file:` reference, or that stages a `.env` file. Blocks `git add -A`, `git add .` and `git add .env`. Blocks pushes straight to `main` or `master`. |
| [prod-guard](prod-guard/) | Holds every write call to the Dokploy MCP server until you press Proceed. Reads pass through. Secret fields show by name only. |
| [bun-only](bun-only/) | Rewrites `npm`, `npx`, `yarn` and `pnpm` to `bun` and `bunx`. Sends `bunx biome` to `bun run format` or `bun run lint:biome`. |
| [done-gate](done-gate/) | Shows the files a turn edited and which checks (format, lint, typecheck, test) have not run since. Reads the checks from `package.json` scripts. |
| [worktrees](worktrees/) | Shows the repo's git worktrees, their branches, uncommitted changes, and the count against a limit of 10. Hidden when there is only one. |
| [usage-rings](usage-rings/) | Shows context, 5h and 7d usage. Each ring turns green, yellow, orange or red by level, and shows the time left until the limit resets. Compact runs `/compact`; Code review runs `/code-review high --fix`. Each running subagent gets a row with a progress bar, its model, time and tool count. Subagents are asked in their prompt to report their plan through a `progress` tool; one that does gets a real bar (3/5), one that does not gets a sweeping bar. |
| [pr-status](pr-status/) | Shows the pull request of the current branch: CI checks passed, failed and running, and the review decision. Reads `gh`; hidden when the branch has no open PR. |
| [sql-guard](sql-guard/) | Holds `psql` commands that write (INSERT, UPDATE, DELETE, DROP, TRUNCATE, ALTER...) or run a SQL file, and `drizzle-kit push`/`migrate`, until you press Proceed. Local databases pass; passwords are hidden on screen. |
| [pino-guard](pino-guard/) | Blocks edits that add a pino transport without an `isDevelopment()` guard: under `bun build` its worker thread kills every log stream. |
| [typescript-native-lsp](typescript-native-lsp/) | Code navigation for TypeScript and JavaScript through `tsc --lsp`, the native server of TypeScript 7. Not a function hook: it only names the language server. See below. |

## Install

In a terminal session:

```
/plugin marketplace add fcsouza/agent-skills
/plugin install commit-guard@fcsouza-agent-skills
```

Swap in any mod name from the table. In the desktop app, click + next to the prompt box, then Plugins, Add marketplace with `fcsouza/agent-skills`, then Add plugin.

To keep only the subagent rows, turn on **Only show subagents** when you install usage-rings, or later in `/config`. The band then appears only while a subagent runs, and a few seconds after.

usage-rings replaces the usage band of the [skins](https://github.com/hellosverre/claude-skins) mod. If you use skins, run `/skin band off`.

### typescript-native-lsp

It takes the place of the official `typescript-lsp`, which starts `typescript-language-server` and a `tsserver` per session, with no memory limit ([claude-code#102642](https://github.com/anthropics/claude-code/issues/102642)). On one monorepo (2 apps, 700 files), after the same requests:

| | typescript-lsp | typescript-native-lsp |
| --- | --- | --- |
| Memory | 2,023 MB | 626 MB |
| First answer | 1.1 s | 0.55 s |
| Callers of a method | 6 to 17 s | 0.01 s |

Two runs each, on an M-series Mac, with TypeScript 7.1.2. Memory was within 7% between them.

1. Install TypeScript 7 or later so that `tsc --version` answers it in any folder: `bun add -g typescript`. An older `tsc` has no `--lsp` and exits, so no server starts: `which -a tsc` shows which one comes first. The project may stay on TypeScript 5 or 6 if its `tsconfig.json` uses no option that 7 removed. With `baseUrl`, for example, imports that depend on it do not resolve.
2. Install this plugin.
3. Disable the official one: `claude plugin disable typescript-lsp@claude-plugins-official`. With both on, the first one registered handles the files.
4. Start a new session.

**No type errors after an edit.** Claude Code shows the errors a server sends by itself, and for source files this one only answers when asked (checked on Claude Code 2.1.358). Run your typecheck, such as `bun check` or `tsc --noEmit`.

## Develop

```
claude --plugin-dir mods/commit-guard
claude plugin validate mods/commit-guard
claude plugin test mods/commit-guard
```

The bands switch to a compact form under 80 columns. Pure logic sits in its own file (`rules.ts`, `checks.ts`, `parse.ts`, `meters.ts`, `status.ts`) so the tests call it directly.
