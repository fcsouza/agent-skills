---
name: game-dev
description: "Entry point for game development work: routes a task to the right game-dev skill and states the project conventions. Use when starting or continuing work on a game project, when it is unclear which game-dev skill applies, or when a wish is vague (better feel, more real, less lag) and needs the right game-dev term."
---

# Game Dev

Find the task in the table, then load the skill named beside it. Commands run a whole workflow; start with them when one fits.

## Route

### Design

| Need | Skill |
|---|---|
| Design loop, core loop, difficulty, rewards | `game-design-fundamentals` |
| Currencies, sinks and faucets, loot, crafting, shops | `game-economy-design` |
| Controls that feel laggy, floaty, stiff or weak: jump, input forgiveness, hitstop, camera, easing, aim, haptics | `game-feel` |
| Translation: string IDs, plurals, text expansion, pseudo-localization | `game-localization` |
| Level layout, pacing, encounter placement, difficulty curve | `level-design` |
| Persistent world with many players: shards, economy at scale, alts, roles, guilds, endgame, live ops | `mmo-design` |
| Dungeons, maps, terrain, seeds | `procedural-gen` |
| Quests, missions, objectives, rewards | `quest-mission-design` |
| HUD, menus, onboarding, accessibility | `ui-ux-game` |

### Art and assets

| Need | Skill |
|---|---|
| Sound effects, music, voice | `elevenlabs-sound-music` |
| 3D models from Blender: headless export, glTF and FBX, LODs, collision, baking | `game-blender` |
| How it looks: light, shadow, materials, reflections, sky, water, post effects, anti-aliasing, foliage, and what each renderer supports | `game-rendering` |
| 2D characters, sprite sheets, animation cycles, tilesets, parallax, lit 2.5D sprites, atlas and hit boxes | `game-sprites` |
| Slashes, hit sparks, explosions, magic, particles, trails, effects in multiplayer | `game-vfx` |

### Engineering

| Need | Skill |
|---|---|
| Login, sessions, roles, WebSocket auth | `betterauth-integration` |
| Queues, delayed jobs, scheduled work | `bullmq-game-queues` |
| Cheating: input validation, hidden state, dupes, detection, bans | `game-anti-cheat` |
| Game server, WebSocket, rooms, tick loop | `game-backend-architecture` |
| Browser client: stack choice (web, Phaser, PixiJS, Three.js), loop, input, assets | `game-client` |
| Godot 4: GDScript or C#, headless export, WebSocket client to our server | `game-godot` |
| Low or uneven frame rate, hitches, draw calls, LOD, culling, streaming, shader compile stalls | `game-performance` |
| Saves, slots, save versions and migration, cloud sync conflicts | `game-save-load` |
| Lag, desync, jitter; prediction, reconciliation, interpolation | `game-state-sync` |
| Prove it works: invariants, property tests, fuzzing, replays, visual regression, blind A/B review, bisecting | `game-testing` |
| Unity: Unity CLI and batch mode, API traps, WebSocket client to our server | `game-unity` |
| Player events, retention, funnels | `gameplay-analytics` |
| Pairing players, lobbies, ranks | `matchmaking-system` |
| Tables, player data, inventory, Drizzle | `postgres-game-schema` |
| Leaderboards, presence, rate limits, cache-aside | `redis-game-patterns` |
| Skill trees, talent trees, unlock graphs | `skill-progression-trees` |
| Payments, purchases, subscriptions, webhooks | `stripe-game-payments` |

### Narrative

| Need | Skill |
|---|---|
| Characters, NPCs, dialogue, arcs | `character-design-narrative` |
| Check new content against existing lore and quests | `quest-narrative-coherence` |
| Branching story, acts, player agency | `story-structure-game` |
| World, factions, geography, timeline | `worldbuilding` |

### Infrastructure

| Need | Skill |
|---|---|
| Pipelines, deploys, migrations, a database per pull request | `ci-cd-game` |
| Logging, alerts, server health, tick time, error rates | `monitoring-game-ops` |

### Workflows

| Need | Skill |
|---|---|
| Start a project: interview, research, MVP plan | `/game-architect` (`game-architect`) |
| Check economy, difficulty or progression balance | `/game-balance` (`game-balance`) |
| Build one component from the plan | `/game-build` (`game-build`) |
| Add a post-MVP feature to the plan | `/game-expand` (`game-expand`) |
| Add a faction, location, NPC or event to the lore | `/game-lore` (`game-lore`) |
| Get a first look at a proposal from a critic and simulated players | `/game-playtest` (`game-playtest`) |
| Design one quest end to end | `/game-quest` (`game-quest`) |
| Audit code against the design rules | `/game-review` (`game-review`) |

Installed as the Claude Code plugin, the commands are `/game-dev:<name>`, for example `/game-dev:game-build`.

## Vocabulary

An agent builds what the request names. `references/vocabulary.md` lists the game-dev terms this pack covers, what each one means, and the file that says how to apply it and where it works best.

- Read it when a request is vague ("make it feel better", "make it look real", "it lags"): find the terms that match the symptom, then load the file each row names.
- Search it for a term the user names. Do not read the whole file for one term.
- State a request as term, value, place and check: "Add coyote time, 100 ms, to the ground jump in the shared step; show me a test that a jump 5 ticks after the ledge works."

## Project files

- `docs/mvp-first-draft.md`: the MVP plan, created by `game-architect`, then extended by `game-expand`.
- `docs/build-registry.md`: components built so far, created and kept by `game-build`.
- `docs/world-lore.md`: canonical world state, created by `game-architect`, then kept by `game-lore`.
- `docs/playtests/NN-<topic>.md`: paper playtest reports, written by `game-playtest`.
- `docs/quest-registry.md`: every quest, created by `game-architect` (or by `game-quest` when missing), then kept by `game-quest`.

## Rules

- Run all game logic on the server and treat the client as display only. A client the player controls can be edited.
- Apply `quest-narrative-coherence` before writing a quest, character or lore entry. New content then cannot contradict what exists.
- Read `postgres-game-schema` before writing database code. Queries written without the schema drift from it.
- Keep shared code free of genre-specific mechanics. Genre-specific logic in shared code breaks the next game that reuses it.

## Missing skill

If a skill in the table is not installed, run:

```bash
bunx skills add fcsouza/agent-skills --skill <name>
```

## New project

Paste `templates/game-project-claude.md` into the game repo as its `CLAUDE.md` and fill in the placeholders.
