---
name: game-playtest
description: Runs a paper playtest of a game proposal before anything is built. A critic and three to five simulated players, one per audience the game seeks, each read the proposal alone and answer in a fixed format; the command writes their answers and what repeated to docs/playtests/. Takes the proposal's path or topic as `$ARGUMENTS`, or from the user's message. Use when a design, system, quest, screen or MVP plan needs a cheap first look from the player's side, or when setting up the critic and player personas for a project.
argument-hint: path or topic to playtest (e.g. "docs/mvp-first-draft.md", "the crafting system", "quest The Merchant's Debt")
---

# Game Playtest: Paper Playtest Command

A paper playtest is a cheap first look, not a test. A simulated player gives hypotheses to check with real players. It never replaces them, and every report says so.

## Requires

- `game-dev`
- `game-design-fundamentals`

Before you apply a skill listed here, check that it appears in your available skills list. If it is not, name it, give this install line, and stop: `bunx skills add fcsouza/agent-skills --skill <name>`.

## Prerequisites

- Something to read: a plan (`docs/mvp-first-draft.md`), a design document, a quest, a screen spec. A one-line idea is too thin; ask for more or run `/game-architect` first.

## Phase 0: Context load (silent, before any output)

Input: `$ARGUMENTS`. If it is empty, take it from the user's message. It names the proposal. If no proposal can be found, or it is a one-line idea, say: "Stopped: nothing to playtest. Give a path or a document, or run `/game-architect` first." Then stop.

1. Apply the `game-dev` skill, then `game-design-fundamentals`.
2. Read the proposal and `docs/mvp-first-draft.md` if it exists. Note the design pillars and the target audience.
3. Look for the table: a critic and player personas the project already has (in Claude Code, files in `.claude/agents/`; elsewhere, `docs/playtests/personas/`). If they exist, skip to Phase 2.

## Phase 1: Set up the table (first run only)

1. **Find the audiences.** List three to five kinds of player the game seeks. Take them from real data first: a survey, store reviews of the reference games, a past playtest. Where there is none, derive them from the plan's genre and references, and mark each persona "from the plan, no data".
2. **Make them disagree.** Pick audiences that want different things, such as short sessions against long ones, story against systems, solo against group. A table that agrees tells you nothing.
3. **Write one persona per audience.** Copy `templates/player-persona.md` to one file per persona: `.claude/agents/player-<audience>.md` in Claude Code, `docs/playtests/personas/player-<audience>.md` elsewhere. Each persona has habits, wants, limits and at least three concrete reasons to quit. Describe a kind of player, never a real person.
4. **Write the critic.** Copy `templates/critic.md` to `player-advocate.md` in the same folder. The critic argues against the proposal from the player's side and checks it against the pillars.
5. **Make them read-only.** The critic and the players read and answer; they do not edit files. In Claude Code, give each agent file `tools: Read, Grep, Glob`.
6. **Give the specialists taste, if the project has specialist agents.** Copy `templates/specialist-principles.md` into each: five or six craft principles written as the project's own rules, plus the references that carry its taste. Do not tell an agent to be a named person; see Pitfalls.
7. Show the user the personas and ask whether an audience is missing or wrong. Wait for the answer.

## Phase 2: Run the table

1. Give each persona and the critic the same proposal and the same question, each in its own fresh context, so none reads another's answer. Name the files each may read, and tell each not to open `docs/playtests/` or another persona's file: read-only tools do not stop that by themselves. In Claude Code, run them as parallel subagents.
2. Each player answers in the persona's fixed format: would I play, what holds me, what makes me quit and when, what I would ask, a score from 1 to 5.
3. The critic answers with a verdict, the problems from worst to least, and what is good and should stay.
4. If an answer ignores the format or drifts into design advice, run that one again. A player says what they feel, not how to fix it.

## Phase 3: Read the table

1. List what repeated across answers. A problem two or more raised alone is the strongest signal this table can give. It is still weak: the personas are one model run several times, so their answers lean the same way.
2. List where they disagreed. A split is a decision for the user, often one audience against another.
3. Do not average the scores, and do not treat agreement as proof. If all of them agree, say so and treat it as a warning.
4. Sort the findings: must decide before building, check with real players, ignore for now.

## Phase 4: Write the report

Copy `templates/playtest-report.md` to `docs/playtests/NN-<topic>.md`, with the next free number. It holds the proposal's name and date, what repeated, where they split, each answer in full, and the line that this is a paper playtest. Change no design document: the findings are questions for the user.

## Phase 5: Summary

Tell the user, in this order: what repeated, where the table split, the decisions that are now theirs, and the path of the report. Offer to run the table again after the proposal changes.

## Pitfalls

- **Treating the table as a test.** Synthetic users help with desk research and hypotheses, not with final decisions. Real players in a prototype are the proof.
- **Personas of famous people.** A persona in the system prompt does not improve a model's answers. This skill's advice, not a sourced rule: an agent told to be a real person also puts words in that person's mouth. Write principles and audiences instead.
- **Personas from nothing.** A persona with no data behind it is the author's guess with a name. Mark it, and replace it when data comes.
- **A table that agrees.** Similar personas repeat each other. Choose audiences in tension.
- **Players who design.** A player who answers with a fix has left the role. Keep fixes for the critic and the designers.
- **Letting them read each other.** An answer written after reading another converges on it. Run each alone.
- **Acting on one voice.** One persona's complaint is a hypothesis. Look for it in a second answer or in real data before changing the design.

## Files

- `templates/player-persona.md`: copy for each simulated player.
- `templates/critic.md`: copy for the critic.
- `templates/specialist-principles.md`: copy into each specialist agent to give it craft principles and taste.
- `templates/playtest-report.md`: copy for each report in `docs/playtests/`.
- `references/sources.md`: read when you need the source behind a claim above.

## Related skills

- `game-design-fundamentals`: the playtest plan for real players, which this command comes before and never replaces.
- `game-architect`: writes the plan this command reads.
- `game-balance`: checks the numbers; this command checks how the proposal feels.
- `gameplay-analytics`: measures what real players do once the game runs.
