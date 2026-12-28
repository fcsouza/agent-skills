# Motivation and engagement

Why players keep playing, and what to build for it. Sources are in `references/sources.md`. Numbers marked "starting value" are this skill's guess: tune them by playtest.

## Pick by symptom

| Symptom | Term |
|---|---|
| The action is dull after five minutes | Core loop, Meaningful choice |
| Players quit after an hour | Meta loop, Mastery curve, Difficulty curve / pacing |
| Players only do the optimal thing | Risk vs reward, Emergence, Player expression |
| Every solution is the scripted one | Systemic design, Player agency |
| Players do not see what they can do | Affordance, Signifiers |
| They play for the reward and stop when it stops | Intrinsic vs extrinsic motivation, Variable reward |
| The loser gives up, the leader coasts | Rubber-banding (difficulty) |
| The second run feels the same | Replayability |
| The online world feels empty | Social presence |
| Nothing to do once the goals are done | Sandbox / toybox, Collections / completionism, Photo mode |

## The loop

### Core loop
What: the action the player repeats every few seconds, with its feedback and the next decision.
Apply: follow the Core loop section of `SKILL.md`. Write it as one line: verb, feedback, decision. Time one pass with a stopwatch and design the reward cadence around that number. Make the server resolve the outcome and the client play the feedback at once (`game-state-sync`).
Best on: every genre. In narrative or puzzle games the loop can be minutes long; do not force a combat-style cadence on them.
Check: a new player repeats the action unprompted, and can say what they chose and why.

### Meta loop
What: the slower loop around the core loop, between runs or sessions: unlocks, base, collection, season.
Apply: each core-loop session pays one currency or unlock into it, and each unlock changes how the next session plays, not only its numbers. Persist it server-side in one transaction with the match result (`postgres-game-schema`, `skill-progression-trees`).
Best on: roguelites, mobile, online progression games. Skip for short arcade or party games, where a meta loop only adds menus. In competitive PvP keep it cosmetic or unlock options, not power.
Check: ask a player after session three what they want next. No answer means the meta loop gives no goal.

## Challenge and growth

### Flow
What: absorbed play when challenge and skill stay in balance. Too hard reads as anxiety, too easy as boredom.
Apply: give a clear goal and immediate feedback, then let the player steer difficulty with choices inside play (harder route, elite enemy, optional objective). Jenova Chen's thesis argues for this over hidden automatic adjustment, which cannot read how the player feels.
Best on: action, rhythm, racing, puzzle. Do not chase it in horror or story beats that want discomfort or a pause.
Check: watch long sessions. Signs are no menu trips and no glances away. A ten-minute test cannot confirm it.

### Mastery curve
What: how player skill grows with practice, and whether the game keeps giving it something to do.
Apply: give a mechanic a floor (works on first try) and a ceiling (timing, combos, routing). Log one skill number per match or run, such as accuracy, clear time or deaths per room, and plot it against attempts (`gameplay-analytics`). When the line goes flat, introduce a new rule or a harder combination.
Best on: fighting, shooters, platformers, racing. In idle and narrative games mastery is weak; pull with discovery instead.
Check: veterans must beat novices by skill on equal gear. If not, numbers have replaced mastery.

### Difficulty curve / pacing
What: challenge across time: rises, rests, peaks.
Apply: use the Difficulty section of `SKILL.md`. Sawtooth, not a straight ramp. Curve shapes and modes are in `level-design` (`difficulty-curve` template and boilerplate).
Best on: any game with skill or power growth. Sandbox play has no single curve: let the player choose the risk by where they go.
Check: deaths and quit points per area. A spike in quits after one encounter is a wall.

### Rubber-banding (difficulty)
What: the game pushes trailing opponents forward or holds leaders back so contests stay close.
Apply: change the AI, never the human's inputs. Black Rock's racer Pure moved each AI group toward a target distance from the player, scaled the skill offset by distance with a cap, and faded it out near the finish so late mistakes and recoveries counted. Run it server-side. Starting values: offset at most 10 percent of speed or skill, off in the last 20 percent of the race.
Best on: party games, kart racers, solo racing against AI. Never in ranked PvP or time trials: it voids the result. Visible catch-up (items by position) reads fairer than secret speed.
Check: replay with a deliberately bad and a perfect driver. If both finish beside the same AI, it is too strong.

### Risk vs reward
What: a safe option with a small payout against a dangerous one with a large payout.
Apply: write each option's success chance and payout, and keep expected values close (80 percent of 10 against 40 percent of 20 are both 8). Let the player see the stake before committing. Roll on the server.
Best on: roguelites, extraction, card and party games. Go gentle for young children and story modes.
Check: telemetry share of each option. One above about 90 percent (starting value) means it is not a trade-off.

## Choice and freedom

### Meaningful choice
What: a decision with more than one live option, known enough to weigh, whose result shows.
Apply: for each decision list options, what the player knows, and what changes. Remove or merge a dominant or identical option. Sid Meier framed games as a series of interesting decisions.
Best on: strategy, RPG builds, deckbuilders. Pure reflex games need few choices; do not add dialogs to them.
Check: players of equal skill pick different options, and can explain why.

### Player agency
What: the player's sense that their actions change the world, and that they chose them.
Apply: make the world keep consequences: a broken door stays broken, an NPC remembers. Store world flags server-side. Acknowledge choices soon, even if the big payoff comes later. Branch cost is in `story-structure-game`.
Best on: RPG, immersive sim, sandbox. Linear games can give agency in how, not where. Do not offer choices that secretly lead to one result if the player will replay.
Check: ask "what did you change?" after a session. Silence means none.

### Player expression
What: ways to do things that show who the player is: style, build, look, what they make.
Apply: offer axes that do not rank each other: cosmetics, loadout synergies, base layout, emotes, free placement. Save and show them to other players. Do not attach power to cosmetics.
Best on: social, building, fighting and RPG games. In a tight puzzle game it adds noise.
Check: screenshots from ten players should differ. Identical ones mean one meta or no options.

### Sandbox / toybox
What: toys and systems that are fun before any goal is added.
Apply: build a test room with the verbs and objects and no objectives. Watch whether people play anyway. Then add goals on top and keep the room as optional space. Spawn limits and authority live on the server.
Best on: building, physics, creative and party games; also as the first prototype of any game. A pure sandbox without prompts loses players who want direction, so add opt-in goals.
Check: testers invent their own goals within a few minutes (starting value: three).

### Emergence
What: results nobody scripted, from simple rules that act on each other.
Apply: define a few elements, materials and states, then rules between them. Breath of the Wild's designers used three rule kinds: elements change materials, elements change elements, materials do not change materials. Keep rules as data, evaluate on the server, cap reactions per tick.

| Element | wood, dry | wood, wet | metal | flesh |
|---|---|---|---|---|
| fire | burning, spreads | dries | hot | hurt |
| water | wet | - | wet | wet |
| electric | - | - | charged, spreads | stunned |

The code holds three of these rules, and one for wood that is already burning. Add the rest as rows.

```ts
type ElementKind = 'fire' | 'water' | 'electric';
type Material = 'wood' | 'metal' | 'flesh';
type State = 'dry' | 'wet' | 'burning' | 'charged';

interface Rule {
	element: ElementKind;
	material: Material;
	from: State;
	to: State;
	spreads?: ElementKind; // the target now applies this element to neighbours
}

const rules: readonly Rule[] = [
	{ element: 'fire', material: 'wood', from: 'dry', to: 'burning', spreads: 'fire' },
	{ element: 'fire', material: 'wood', from: 'wet', to: 'dry' },
	{ element: 'water', material: 'wood', from: 'burning', to: 'wet' },
	{ element: 'electric', material: 'metal', from: 'dry', to: 'charged', spreads: 'electric' },
];

const react = (element: ElementKind, material: Material, state: State) =>
	rules.find((r) => r.element === element && r.material === material && r.from === state);
```

Per tick, pop `(element, targetId)` events from a queue, apply `react`, broadcast state changes, and push `spreads` events for neighbours to the next tick. Stop at a budget (starting value: 200 events) and carry the rest over.
Best on: immersive sims, survival, roguelikes. Avoid where authored puzzles must have one answer.
Check: property-test that no rule set loops forever on a grid (`game-testing`), and that players report a solution you did not plan.

### Systemic design
What: building the game as systems that react to each other (rules, AI needs, physics, weather), not as one script per situation.
Apply: every object exposes tags and states, not special cases: `flammable`, `wet`, `edible`, `noisy`. AI and items query tags. A new object is a new data row, not new code. Keep rules in a table or JSON that the server loads and the client reads only to predict effects.
Best on: large open or repeated play where content must multiply. Skip for short linear games: scripting is cheaper and more controllable.
Check: add one new material and count the code changes. Zero is the goal.

## Seeing what is possible

### Affordance
What: an action that is possible between this player and this object, seen or not (Gibson's term, brought to design by Norman).
Apply: list which verbs work on which objects. Make the rule the same everywhere: if one crate breaks, all crates that look like it break. Do not build objects that look usable and are not (`ui-ux-game` calls these false affordances).
Best on: every game with interaction. In puzzle games hiding an affordance can be the puzzle, but reveal it once it is learned.
Check: a new player tries to use things that cannot be used, or misses things that can.

### Signifiers
What: the perceivable cue that tells the player an affordance exists: shape, color, glow, sound, animation.
Apply: pick one visual language per verb (climbable ledges share a color; interactables share a highlight) and keep it across areas. Add a second channel for color-blind players. Norman's advice: design signifiers, since hidden affordances go unused. HUD prompts belong to `ui-ux-game`; in-world placement to `level-design`.
Best on: 3D action and exploration, where art noise hides objects. Skip on screens where the whole UI is already buttons.
Check: grayscale screenshot: can you still point at what is usable?

## Rewards and motives

### Variable reward
What: a reward whose timing or size varies, so the next one is uncertain.
Apply: tie randomness to player action, show what can drop, keep a pity floor, and roll on the server. Tables and pity counters are in `game-economy-design`. Variety of praise, loot quality or world events also counts and needs no money.
Best on: loot and action games. Do not use for required progress. Never sell random rewards to children or use near-miss or countdown pressure on them: this skill's rule. Some markets ban paid random items for minors; `game-economy-design` has the rule.
Check: compute the worst-case drought and read it as a player would.

### Intrinsic vs extrinsic motivation
What: playing for the activity itself, or for something outside it. Self-determination theory names three needs that feed the first: competence, autonomy and relatedness. Ryan, Rigby and Przybylski (2006) link game enjoyment to them.
Apply: give control (autonomy), clear skill feedback (competence), and others to matter to (relatedness). Use praise that informs. Avoid paying for what players already enjoy: a meta-analysis of 128 studies found expected tangible rewards reduced free-choice interest (the overjustification effect, tested by Lepper, Greene and Nisbett in 1973), more so for children. Positive feedback raised it. These are lab studies, not game telemetry.
Best on: any long-lived game. A daily-quest layer is the usual place the effect bites.
Check: remove the reward in a test branch and see if people still do the activity.

## Time and return

### Collections / completionism
What: a set with visible gaps that the player wants to fill.
Apply: show owned, missing and how to get each. Keep sets small (starting value: 5 to 12) and give a payout at the end of each. Never make a set depend on paid random drops. Store ownership as rows, not a JSON blob (`postgres-game-schema`).
Best on: creature, cosmetic, lore and achievement games. Time-limited sets push players who fear missing out; offer a later way in.
Check: how many players finish at least one set, and where they stall.

### Daily rhythm / day-night routines
What: the world and the player's habits on a repeating clock: day and night, NPC schedules, daily tasks.
Apply: the server sends one world epoch and a day length; clients compute the time from it (never their own wall clock). NPC schedules are data: hour range to place and activity. Daily rewards use a server day boundary and do not punish a missed day (`bullmq-game-queues` for schedulers).
Best on: life sims, survival, MMOs. In a session shooter use a fixed time per map. If night is darker, check readability.
Check: join at two times of day and see different but readable behaviour.

### Replayability
What: reasons to play again that are not the same run.
Apply: vary at least one of: map (`procedural-gen`), build choices, enemy mix, goals, or other players. Save the seed so a run can be shared. Offer modifiers and leaderboards after the first clear. Vary decisions, not only scenery.
Best on: roguelites, strategy, PvP. A short authored story does not need it; make it good once.
Check: compare the choices made on run one and run five. The same ones mean the second run feels the same.

### Photo mode
What: a mode to frame and save pictures of the game.
Apply, client:
- Free camera with limits on distance and collision, only over state the client already has.
- Pause: single player stops the simulation. Multiplayer never pauses the server: freeze only the local presentation, or allow it in safe zones.
- Hide HUD, names and chat; restore after.
- Filters applied in the renderer (post-processing), so the saved file matches the preview.
- Export: browser `canvas.toBlob` right after rendering (or create the WebGL context with `preserveDrawingBuffer`, which costs memory or speed); Phaser `renderer.snapshot`; PixiJS `app.renderer.extract`; Godot `await RenderingServer.frame_post_draw`, then `get_viewport().get_texture().get_image()`, with `process_mode` set to Always on the photo UI; Unity `ScreenCapture.CaptureScreenshot` with `Time.timeScale = 0` and unscaled time for the camera.

Best on: scenic 3D games and games with cosmetics. Skip in hidden-information PvP, where a free camera tempts cheating (`game-anti-cheat`).
Check: saved image has no HUD, matches the preview, and works on a phone.

## People

### Social presence
What: the sense that real others are here and can notice you.
Apply: the server sends, within the area of interest: who is here (id, display name, look), position and action state at a lower rate than your own, emotes and pings, and notable events ("Ana opened the gate"). For asynchronous presence, send ghosts, messages or traces left by others. Keep presence in Redis (`redis-game-patterns`). Offer hide, mute, block and report; no free chat for children. Journey paired strangers with no names or voice chat during play.
Best on: co-op, MMO lite, async games. Skip or make opt-out in solo story games.
Check: play alone on a live server and ask testers whether anyone else was there.

## First time

### Onboarding / FTUE
What: the first-time user experience: from launch to the first fun moment and the first goal.
Apply: `ui-ux-game` owns the rules (few things at once, reason before detail, text when the player can act). In level space see Teach by doing in `level-design/references/world-guidance.md`. Measure the funnel step by step (`gameplay-analytics`).
Best on: every game; most for free-to-play, where players leave early.
Check: time to first meaningful action, and drop-off per step.
