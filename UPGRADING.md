# Upgrading

## Foundry VTT skills

`foundry-vtt-module-dev` and `foundry-vtt-system-dev` are now one skill, `foundry-vtt-dev`. Remove the two old skills and install `foundry-vtt-dev`.

## From 1.x to 2.0.0

Version 2.0.0 changes names and removes parts of the plugin.

- Skill names no longer carry a category prefix. `design-level-design` is now `level-design`. The prefixes `design-`, `engineering-`, `narrative-` and `infrastructure-` are gone.
- Two skills were removed: `claude-code-game-workflow` and `cursor-codex-integration`.
- The five plugin entries `game-dev-design`, `game-dev-engineering`, `game-dev-narrative`, `game-dev-infrastructure` and `game-dev-commands` are now one entry, `game-dev`.
- The hooks, agents and MCP config that shipped with the plugin are gone.

To upgrade, remove the old prefixed skills, then install again. Use `-g` for skills installed in your home directory, and leave it off for the current project.

```bash
bunx skills remove -g -y \
  design-game-design-fundamentals design-game-economy-design design-level-design \
  design-procedural-gen design-quest-mission-design design-skill-progression-trees \
  design-ui-ux-game \
  engineering-betterauth-integration engineering-bullmq-game-queues \
  engineering-elevenlabs-sound-music engineering-game-backend-architecture \
  engineering-game-state-sync engineering-gameplay-analytics \
  engineering-matchmaking-system engineering-postgres-game-schema \
  engineering-redis-game-patterns engineering-stripe-game-payments \
  infrastructure-ci-cd-game infrastructure-claude-code-game-workflow \
  infrastructure-cursor-codex-integration infrastructure-monitoring-game-ops \
  narrative-character-design-narrative narrative-quest-narrative-coherence \
  narrative-story-structure-game narrative-worldbuilding
```

Run the same command without `-g` in each project that has them. The command skips names that are not installed. If you use the Claude Code plugin, run `/plugin marketplace update fcsouza-agent-skills` and then `/plugin install game-dev@fcsouza-agent-skills`. Otherwise install the skills you want with `bunx skills add`, as the [README](README.md#install) shows.

The marketplace maps the five old entry names to `game-dev`, so Claude Code should move an enabled old entry to `game-dev`. If `claude plugin list` still shows an old entry, uninstall it in your shell:

```bash
claude plugin uninstall game-dev-design@fcsouza-agent-skills
claude plugin uninstall game-dev-engineering@fcsouza-agent-skills
claude plugin uninstall game-dev-narrative@fcsouza-agent-skills
claude plugin uninstall game-dev-infrastructure@fcsouza-agent-skills
claude plugin uninstall game-dev-commands@fcsouza-agent-skills
```

These act on user scope. Add `--scope project` or `--scope local` for an entry installed there.
