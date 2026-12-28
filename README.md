<h1 align="center">
  <a href="https://claude.ai/artifact/Pm5kBghHe6gFsXWC3j3Y1V"><img src="examples/media/banner.gif" width="920" alt="Agent Skills. Below the title, a pixel-art hero fights a giant straw man at dusk. Opens the game in your browser"></a>
</h1>

<p align="center">
  Folders of instructions and scripts that a coding agent reads when the task calls for it.<br>
  A coding agent made the game above with the skills in this repository.
</p>

<p align="center">
  <a href="https://claude.ai/artifact/Pm5kBghHe6gFsXWC3j3Y1V"><img src="examples/media/play-button.png" width="260" alt="Play it now, in your browser"></a>
</p>

<p align="center">
  <a href="examples/"><b>See how the game was made</b></a> &nbsp;&nbsp;
  <a href="#install"><b>Install</b></a> &nbsp;&nbsp;
  <a href="#game-dev"><b>Game Dev</b></a> &nbsp;&nbsp;
  <a href="#fstack"><b>fstack</b></a> &nbsp;&nbsp;
  <a href="#standalone"><b>Standalone</b></a> &nbsp;&nbsp;
  <a href="#mods"><b>Mods</b></a>
</p>

## Ask in plain words

You do not have to call a skill by name. Say what you need, and the agent reads the one that fits.

| You say | The agent reads |
|---|---|
| My sword hits feel weak and presses get lost | [game-feel](skills/game-feel/) |
| Make a pixel-art hero for my game | [game-sprites](skills/game-sprites/) |
| Other players jump around the screen | [game-state-sync](skills/game-state-sync/) |
| I keep correcting the same mistake | [encode-corrections](skills/encode-corrections/) |
| Can I merge this pull request? | [judge](skills/judge/) |
| Specify this feature before we code | [specify](skills/specify/) |
| This query takes four seconds | [database-performance-tuning](skills/database-performance-tuning/) |
| Charge my customers with Pix | [asaas](skills/asaas/) |

## Install

In Claude Code:

```bash
/plugin marketplace add fcsouza/agent-skills
/plugin install game-dev@fcsouza-agent-skills
/plugin install fstack@fcsouza-agent-skills
/plugin install standalone-skills@fcsouza-agent-skills
```

Each plugin works alone, so install the ones you want. In OpenClaw or another agent, or to pick single skills:

```bash
bunx skills add fcsouza/agent-skills --skill game-feel --skill game-sprites
```

`bunx skills add fcsouza/agent-skills --list` shows them all.

<details>
<summary><b>Update, or install by hand</b></summary>

```bash
# Skills installed with the skills CLI: -p for this project, -g for your home directory
bunx skills update -p -y
bunx skills update -g -y

# Plugins (in your shell)
claude plugin marketplace update fcsouza-agent-skills
claude plugin update game-dev@fcsouza-agent-skills
claude plugin update fstack@fcsouza-agent-skills
claude plugin update standalone-skills@fcsouza-agent-skills
```

Restart Claude Code after `claude plugin update` to load the new version.

By hand:

```bash
# Individual skill
cp -r skills/<skill-name>/ .claude/skills/<skill-name>/

# For OpenClaw
cp -r skills/<skill-name>/ ~/.openclaw/workspace/skills/<skill-name>/
```

</details>

Coming from version 1.x? The names changed: see [UPGRADING.md](UPGRADING.md).

<a name="game-dev"></a>
<h2><img src="examples/media/title-game-dev.png" width="920" alt="Game Dev"></h2>

**The main plugin.** From the first idea to the live server, for canvas, Phaser, PixiJS, three.js, Godot and Unity.

| Area | Skills |
|---|---|
| **Start here** | [game-dev](skills/game-dev/) sends a task to the right skill |
| **Design** | [game-design-fundamentals](skills/game-design-fundamentals/), [game-economy-design](skills/game-economy-design/), [game-feel](skills/game-feel/), [game-localization](skills/game-localization/), [level-design](skills/level-design/), [mmo-design](skills/mmo-design/), [procedural-gen](skills/procedural-gen/), [quest-mission-design](skills/quest-mission-design/), [ui-ux-game](skills/ui-ux-game/) |
| **Art and assets** | [elevenlabs-sound-music](skills/elevenlabs-sound-music/), [game-blender](skills/game-blender/), [game-rendering](skills/game-rendering/), [game-sprites](skills/game-sprites/), [game-vfx](skills/game-vfx/) |
| **Engineering** | [betterauth-integration](skills/betterauth-integration/), [bullmq-game-queues](skills/bullmq-game-queues/), [game-anti-cheat](skills/game-anti-cheat/), [game-backend-architecture](skills/game-backend-architecture/), [game-client](skills/game-client/), [game-godot](skills/game-godot/), [game-performance](skills/game-performance/), [game-save-load](skills/game-save-load/), [game-state-sync](skills/game-state-sync/), [game-testing](skills/game-testing/), [game-unity](skills/game-unity/), [gameplay-analytics](skills/gameplay-analytics/), [matchmaking-system](skills/matchmaking-system/), [postgres-game-schema](skills/postgres-game-schema/), [redis-game-patterns](skills/redis-game-patterns/), [skill-progression-trees](skills/skill-progression-trees/), [stripe-game-payments](skills/stripe-game-payments/) |
| **Infrastructure** | [ci-cd-game](skills/ci-cd-game/), [monitoring-game-ops](skills/monitoring-game-ops/) |
| **Narrative** | [character-design-narrative](skills/character-design-narrative/), [quest-narrative-coherence](skills/quest-narrative-coherence/), [story-structure-game](skills/story-structure-game/), [worldbuilding](skills/worldbuilding/) |
| **Workflows** | [game-architect](skills/game-dev-commands/game-architect/), [game-build](skills/game-dev-commands/game-build/), [game-expand](skills/game-dev-commands/game-expand/), [game-balance](skills/game-dev-commands/game-balance/), [game-review](skills/game-dev-commands/game-review/), [game-lore](skills/game-dev-commands/game-lore/), [game-playtest](skills/game-dev-commands/game-playtest/), [game-quest](skills/game-dev-commands/game-quest/) |

<details>
<summary><b>What each game-dev skill does</b></summary>

Start with `game-dev`. It routes a game task to the right skill below, states the project conventions and holds a [vocabulary](skills/game-dev/references/vocabulary.md): each game-dev term, what it means and the file that says how and where to apply it.

| Skill | Description |
|-------|-------------|
| [game-dev](skills/game-dev/) | Entry point: routes a game task to the right skill and states the project conventions |

**Design**

| Skill | Description |
|-------|-------------|
| [game-design-fundamentals](skills/game-design-fundamentals/) | Design loop, core loops, difficulty, rewards |
| [game-economy-design](skills/game-economy-design/) | Currencies, faucets and sinks, loot tables, exploit review |
| [game-feel](skills/game-feel/) | Controls that respond and hit hard: coyote time, buffering, hitstop, camera shake, easing, aim assist, haptics |
| [game-localization](skills/game-localization/) | Localize a game: string tables with stable IDs, plurals and formatting through Intl, text expansion, pseudo-localization |
| [level-design](skills/level-design/) | Levels, environments, difficulty curves |
| [mmo-design](skills/mmo-design/) | Persistent worlds: shards, economy at scale, alts, roles, guilds, endgame, live ops |
| [procedural-gen](skills/procedural-gen/) | Seeded dungeons, terrain and worlds, generator validation |
| [quest-mission-design](skills/quest-mission-design/) | Quests, objectives, quest trees |
| [ui-ux-game](skills/ui-ux-game/) | HUD, menus, onboarding, accessibility |

**Art and assets**

| Skill | Description |
|-------|-------------|
| [elevenlabs-sound-music](skills/elevenlabs-sound-music/) | SFX generation, adaptive music, voice acting |
| [game-blender](skills/game-blender/) | Blender in a game asset pipeline: headless export, glTF and FBX, LODs, collision, baking |
| [game-rendering](skills/game-rendering/) | Light, shadow, materials, reflections, sky, water, post effects, anti-aliasing and foliage, with what each renderer supports |
| [game-sprites](skills/game-sprites/) | 2D characters, animation, tilesets and lit 2.5D sprites: painted with Nano Banana 3, cleaned, checked and packed for Phaser, PixiJS, Godot and Unity |
| [game-vfx](skills/game-vfx/) | Visual effects: a TypeScript core with ready pixel-art effects, engine recipes for HD, a server event contract, a flash check and a live gallery |

**Engineering**

| Skill | Description |
|-------|-------------|
| [betterauth-integration](skills/betterauth-integration/) | Player login, staff roles, session checks on WebSocket |
| [bullmq-game-queues](skills/bullmq-game-queues/) | Job queues, async events, scheduled tasks |
| [game-anti-cheat](skills/game-anti-cheat/) | Defend an online game against cheating: server-side validation, hidden-state filtering, detection, enforcement |
| [game-backend-architecture](skills/game-backend-architecture/) | Game servers, WebSocket, rooms, tick loops |
| [game-client](skills/game-client/) | Browser game client: choose plain web, Phaser, PixiJS or Three.js/R3F; loop, input, assets, canvas sizing, cleanup |
| [game-godot](skills/game-godot/) | Godot 4 for this stack: GDScript and C#, headless runs and export, Godot 3 traps, WebSocket client to the Bun server |
| [game-performance](skills/game-performance/) | Client frame time: measure, find the CPU or GPU bound, fix it, prove it |
| [game-save-load](skills/game-save-load/) | Save and load: browser and server saves, versioned format with migrations, atomic writes, cross-device conflicts |
| [game-state-sync](skills/game-state-sync/) | Client-server sync: prediction, reconciliation, interpolation, delta compression |
| [game-testing](skills/game-testing/) | Prove a game works: invariants, property tests, fuzzing, replays, visual regression, blind A/B review, bisecting |
| [game-unity](skills/game-unity/) | Unity 6 for this stack: Unity CLI and batch mode, API changes, WebSocket client to the Bun server, licensing facts |
| [gameplay-analytics](skills/gameplay-analytics/) | Retention analytics, funnels, D1/D7/D30 |
| [matchmaking-system](skills/matchmaking-system/) | Matchmaking, lobbies, rating systems, skill-based queues |
| [postgres-game-schema](skills/postgres-game-schema/) | Game DB schemas, Drizzle ORM, inventory |
| [redis-game-patterns](skills/redis-game-patterns/) | Leaderboards, presence, rate limits, cache-aside |
| [skill-progression-trees](skills/skill-progression-trees/) | Skill trees, talent trees, unlock graphs |
| [stripe-game-payments](skills/stripe-game-payments/) | In-app purchases, subscriptions, webhooks |

**Infrastructure**

| Skill | Description |
|-------|-------------|
| [ci-cd-game](skills/ci-cd-game/) | CI/CD pipelines, GitHub Actions, deployment |
| [monitoring-game-ops](skills/monitoring-game-ops/) | Logging, alerts, server health |

**Narrative**

| Skill | Description |
|-------|-------------|
| [character-design-narrative](skills/character-design-narrative/) | Characters, NPCs, character bibles, dialogue |
| [quest-narrative-coherence](skills/quest-narrative-coherence/) | Narrative coherence check, lore validation |
| [story-structure-game](skills/story-structure-game/) | Branching narratives, player agency, story arcs |
| [worldbuilding](skills/worldbuilding/) | Lore, factions, geography, world bibles |

**Workflows**

Each workflow is a skill. In Claude Code you can also run it as a slash command. Installed as the Claude Code plugin, the commands are `/game-dev:<name>`, for example `/game-dev:game-build`.

| Command | Description |
|---------|-------------|
| [game-architect](skills/game-dev-commands/game-architect/) | Interview you, then write an MVP plan with starter project files |
| [game-build](skills/game-dev-commands/game-build/) | Build one component from the MVP plan, with tests and mocks |
| [game-expand](skills/game-dev-commands/game-expand/) | Add a feature to an existing MVP plan |
| [game-balance](skills/game-dev-commands/game-balance/) | Check economy, difficulty, progression and rewards for imbalances |
| [game-review](skills/game-dev-commands/game-review/) | Audit game code for server authority, auth, payments and scope drift |
| [game-lore](skills/game-dev-commands/game-lore/) | Add or update one lore entry and keep it consistent |
| [game-playtest](skills/game-dev-commands/game-playtest/) | Run a paper playtest: a critic and simulated players read a proposal before you build |
| [game-quest](skills/game-dev-commands/game-quest/) | Design one quest from objective tree to registry entry |

</details>

<p align="center"><img src="examples/media/before-after.png" width="640" alt="Left, a painting by an image model. Middle, the clean pixel-art sprite that game-sprites made from it. Right, both faces up close"></p>

## Not about games

Two smaller plugins and a few Claude Code mods live here too.

<a name="fstack"></a>
<h2><img src="examples/media/title-fstack.png" width="920" alt="fstack"></h2>

**Make an agent's work checkable.** The four skills come from Lauren Tan's talk [All Code Is Slop (Except Mine)](https://www.youtube.com/watch?v=O_zcc6Xl12g): every correction becomes a check, and verification is how you trust the result. Installed as the Claude Code plugin, the commands are `/fstack:<name>`.

| Skill | What it does |
|---|---|
| [encode-corrections](skills/encode-corrections/) | A correction you give becomes a check that fails next time |
| [runtime-verification](skills/runtime-verification/) | The agent runs the real app and keeps the evidence |
| [bombadil](skills/bombadil/) | A fuzzer looks for the UI bugs you did not think of |
| [formal-verification](skills/formal-verification/) | A model checks the race that tests miss |

<details>
<summary><b>What each fstack skill does, and how they fit together</b></summary>

| Skill | Description | Platform |
|-------|-------------|----------|
| [encode-corrections](skills/encode-corrections/) | Turn each correction you give an agent into a check that fails next time: architecture first, then types, a lint whose error names the fix, a test, a hook, and prose last | Claude Code |
| [runtime-verification](skills/runtime-verification/) | Give a project a scripted way to run the real app, drive it as a user would and keep evidence: generates a `verify-<app>` skill with a feature map, and audits it when the app changes | Claude Code |
| [formal-verification](skills/formal-verification/) | Verify one property where tests do not reach: a TLA+ model checked with TLC or generated inputs on the real code, a broken variant that fails, a Mermaid statechart, and a project skill that rechecks it | TLA+ / fast-check |
| [bombadil](skills/bombadil/) | Find UI bugs with property-based testing: write a Bombadil spec for a web or terminal app, run a bounded test, read the trace, reproduce and shrink a violation | [Bombadil](https://github.com/antithesishq/bombadil) |

**How they fit together**

Each skill works on its own, so you can adopt one at a time. Together they follow the order the talk gives [at 2:03](https://www.youtube.com/watch?v=O_zcc6Xl12g&t=123s): the codebase and deterministic checks first, then verification, with prose rules last.

| Step | Skill | When |
|------|-------|------|
| 1 | `encode-corrections` | All the time. Each correction you give the agent becomes architecture, a type, a lint, a test or a hook. Start here. |
| 2 | `runtime-verification` | Once per project. It writes a `verify-<app>` skill so the agent can run the app and keep evidence. Run its Maintain mode when the app changes. |
| 3 | `bombadil` | After the app starts on its own, locally or on staging, with disposable data. Each UI rule you state becomes a property. |
| 4 | `formal-verification` | Only where tests and fuzzing do not reach: a race, a retry, a lease, a state machine. One target at a time. |

Only step 3 needs another step first: Bombadil needs a running app, and step 2 is what gives the agent one.

The skills hand work to each other:

- A bug that `bombadil` or the `verify-<app>` skill finds is a correction. Give it to `encode-corrections` so a check stops it from coming back.
- Replay a `formal-verification` counterexample against the real code before you report it as a bug: as a test, or live with the `verify-<app>` skill.
- Review the change with [judge](skills/judge/), from the `standalone-skills` plugin. Its "Promote to lint rule" section lists findings for `encode-corrections`.

A first session in a project can look like this:

```
/fstack:encode-corrections sweep this repo for mistakes that happened twice
/fstack:runtime-verification make a verification skill for this repo
/fstack:bombadil fuzz the checkout page; the cart total never goes negative
/fstack:formal-verification can two workers commit the same job?
```

</details>

<a name="standalone"></a>
<h2><img src="examples/media/title-standalone.png" width="920" alt="Standalone"></h2>

**One skill per job.** Each stands on its own. Install one, or all of them with the `standalone-skills` plugin.

| Area | Skills |
|---|---|
| **Payments and shops** | [asaas](skills/asaas/), [nuvemshop-sdk](skills/nuvemshop-sdk/) |
| **Ads and e-mail** | [meta-ads](skills/meta-ads/), [domain-email-in-gmail](skills/domain-email-in-gmail/) |
| **Pictures and motion** | [nano-banana-3](skills/nano-banana-3/), [react-animations](skills/react-animations/) |
| **Code and data** | [specify](skills/specify/), [judge](skills/judge/), [database-performance-tuning](skills/database-performance-tuning/) |
| **Agents** | [claude-agent-sdk](skills/claude-agent-sdk/), [openclaw-genie](skills/openclaw-genie/) |
| **Tabletop** | [foundry-vtt-dev](skills/foundry-vtt-dev/) |

<details>
<summary><b>What each standalone skill does</b></summary>

| Skill | Description | Platform |
|-------|-------------|----------|
| [asaas](skills/asaas/) | Charge in Brazil with the Asaas API: Pix charges and QR codes, Pix Automático, subscriptions, customers, webhooks and sandbox, plus the `$aact_` key quoting traps | [Asaas](https://www.asaas.com) |
| [claude-agent-sdk](skills/claude-agent-sdk/) | Build agents with the Claude Agent SDK in TypeScript or Python: permissions, settings isolation, subagents, hooks, custom tools, sessions and hosting, with pointers to the official docs | Claude Agent SDK |
| [database-performance-tuning](skills/database-performance-tuning/) | Find and fix slow Postgres and MySQL queries: measure first, read the plan, change one thing, verify. Ships a read-only Postgres diagnostic script | PostgreSQL / MySQL |
| [domain-email-in-gmail](skills/domain-email-in-gmail/) | A professional address on your own domain inside a personal Gmail, for free: receive through Cloudflare Email Routing, send through Resend with "Send mail as", keep the key out of sight, add a signature and prove both directions | Gmail / [Cloudflare](https://developers.cloudflare.com/email-service/) / [Resend](https://resend.com) |
| [foundry-vtt-dev](skills/foundry-vtt-dev/) | Build and migrate Foundry VTT v14 modules and game systems: manifests, TypeDataModel, ApplicationV2 sheets, GM-checked queries, Active Effects V2, Regions, world migrations, Vite build and release | [Foundry VTT](https://foundryvtt.com) |
| [judge](skills/judge/) | Review a pull request, branch or diff before merge: deterministic checks, fresh-context reviewers, verified findings with evidence, a coverage table, a gate script, then a fix loop | Claude Code |
| [meta-ads](skills/meta-ads/) | Create and edit Meta campaigns, ad sets, creatives and ads through the Meta Ads MCP: call order, required fields, common rejections and fixes, confirm-first and paused-by-default, and launch practice (UTMs, in-app browser tests, pixel privacy) | [Meta Ads MCP](https://developers.facebook.com/docs/marketing-api/) |
| [nano-banana-3](skills/nano-banana-3/) | Create and edit images with Nano Banana 3 on the Gemini API: transparent assets, masked edits, try-on with reference images, layers, layered SVG, sprite sheets, 8K upscaling, Batch, and depth, normal and mask maps, with tested limits and scripts that send requests, check pixels and decode maps | [Gemini API](https://aistudio.google.com/docs/image-generation) |
| [nuvemshop-sdk](skills/nuvemshop-sdk/) | Build, audit and publish Nuvemshop/Tiendanube apps: OAuth and scopes, webhook signature checks, Nexo, NubeSDK and App Store homologation | [Nuvemshop](https://nuvemshop.dev) |
| [openclaw-genie](skills/openclaw-genie/) | Install, configure and deploy the OpenClaw gateway safely: points to the official docs and sets rules for secrets, channels and network exposure | [OpenClaw](https://openclaw.ai) |
| [react-animations](skills/react-animations/) | Motion for React: CSS or Motion, exit animations, reduced motion, bundle size, and game HUD effects such as health bars, card flips and screen shake | React |
| [specify](skills/specify/) | Take a feature from idea to production: interview, spec in a file, design, one approval before any code, then plan, build and ship by the rules in the repository's `CLAUDE.md` | Claude Code |

</details>

<a name="mods"></a>
<h2><img src="examples/media/title-mods.png" width="920" alt="Mods"></h2>

Mods are plugins built on function hooks: they run inside Claude Code, guard tool calls and draw above the prompt. typescript-native-lsp is the exception: it names a language server. See [mods/](mods/) for install steps.

| Mod | Description |
|-----|-------------|
| [bun-only](mods/bun-only/) | Rewrites npm, npx, yarn and pnpm to bun |
| [done-gate](mods/done-gate/) | Shows edited files and the checks still owed |
| [worktrees](mods/worktrees/) | Shows git worktrees, their changes, and the count |
| [usage-rings](mods/usage-rings/) | Context and plan usage, coloured by level |
| [pr-status](mods/pr-status/) | The current branch's PR: CI checks and review |
| [typescript-native-lsp](mods/typescript-native-lsp/) | TypeScript code navigation through the native server of TypeScript 7 |

## More

[CONTRIBUTING.md](CONTRIBUTING.md) says how a skill is laid out and which checks a change must pass.

Built by [Fabricio Cavalcante](https://github.com/fcsouza), software engineer and AI specialist. [MIT licence](LICENSE).
