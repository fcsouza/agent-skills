# Examples

One small game, made by a coding agent with the game-dev skills of this repository.

![Lia fights the big straw man, then a night of small ones](media/play.gif)

## Play it

[Play it in your browser](https://claude.ai/artifact/Pm5kBghHe6gFsXWC3j3Y1V). That page also shows the effects, a lag demo and the prompts.

Or run it from the root of the repository, with [Bun](https://bun.sh):

```bash
bun examples/play/index.html
```

Hold out as many nights as you can. Each fifth night brings the big one.

| | Keys | Gamepad (Xbox names) | Touch |
|---|---|---|---|
| Walk | Arrows, or A and D | Left stick | Left, Right |
| Strike | Space | X or A | Strike |
| Parry | Down arrow | B or LB | Parry |
| Powers | 1 to 5 | Y, RB, LT, RT, up | One button each |

Straw men drop stars, and stars pay for the powers. A parry in time stuns a straw man and sends its shot back.

## What each skill did

| Skill | Here |
|---|---|
| [game-design-fundamentals](../skills/game-design-fundamentals/) | The loop: strike, earn stars, choose one of five powers |
| [game-sprites](../skills/game-sprites/) | Lia, from the first painting to the atlas and the hit boxes |
| [game-vfx](../skills/game-vfx/) | Every slash, bolt and fire, drawn live from a seed. The game loads no effect pictures |
| [game-feel](../skills/game-feel/) | The freeze on a hit, the shake, and the press that waits its turn when it comes late in a swing |
| [level-design](../skills/level-design/) | Five nights written by hand, then a budget that grows, with an easier night every third |
| [ui-ux-game](../skills/ui-ux-game/) | One hint at a time, warnings with a shape, touch buttons of 44 pixels or more |
| [elevenlabs-sound-music](../skills/elevenlabs-sound-music/) | The mixing rules. The browser makes the notes, so there are no sound files |
| [game-client](../skills/game-client/) | Keys by place, touch, gamepad, and a pause when the tab is hidden |
| [game-testing](../skills/game-testing/) | A robot that plays without a screen, and the tests in `tests/examples/` |

## The robot

`play/rules.ts` needs no screen, so a robot can play it hundreds of times:

```bash
bun examples/play/tune.ts 200
```

The first version ended after about 30 seconds for the beginner robot, and 73 of 100 beginner runs died at the first big one. Over 200 runs of each robot, the middle run now lasts 131 seconds for the beginner, 180 for the average player and 242 for the expert.

| File in `play/` | What it does |
|---|---|
| `rules.ts` | Decides everything, from a seed. The strike takes its box from `hero/lia.combat.json`, the file a game server would read, and reaches 14 pixels closer in |
| `view.ts`, `scene.ts`, `dolls.ts` | Draw the state, the backdrop and the straw men |
| `sound.ts` | Music and sounds |
| `main.ts` | Keys, clock and panel |
| `robot.ts`, `tune.ts` | The robot, and the report of where its games end |

## One character, two styles

![Lia running, in pixel art and in HD](media/run.gif)

Left, pixel art: eight poses. Right, HD: 24 frames of a video. The video also showed the painter where each leg goes in the pixel version.

## From painting to pixels

![The painted picture, the clean sprite, and the two faces side by side](media/before-after.png)

An image model paints something that looks like pixel art, on a loose grid with soft edges and thousands of colours (left, and top right). `pixelgrid.ts` finds the grid and makes a real sprite of 56 by 103 pixels in 32 colours (middle, and bottom right).

## The 16 effects

![All 16 effects of game-vfx](media/effects.gif)

In reading order: slash, hit spark, critical hit, parry; muzzle flash, projectile, explosion, ground slam; lightning, frost nova, heal, burning; death, spawn, pickup, loot beam.

## Use the hero

| File in `hero/` | What it is |
|---|---|
| `lia.png`, `lia.json` | Atlas for Phaser 4 and PixiJS 8 |
| `lia.anim.json` | Clips, times, sockets and boxes. The source for the other files |
| `lia.combat.json` | Hit boxes and ticks for the server |
| `plan.json` | What the painter was told: who she is, and the five drawings of the attack |

Lia was made with AI. You may use her picture files freely, in any project.

## How she was made

1. **Master.** Nano Banana 3 painted a few takes from `plan.json`. A person chose one.
2. **Attack.** Five drawings, each painted from the master.
3. **Run.** Gemini Omni made a short video of the HD version. Eight of its frames were the pose guides for the pixel drawings.
4. **Clean.** `matte.ts` cut out the video. `pixelgrid.ts` made true pixels, all on the master's palette plus two greys for the steel.
5. **Pack.** `frames.ts` put every drawing on one foot point, `motion.ts` measured the run, and `pack.ts` wrote the files above.

It cost about 2.38 US dollars in API calls, with the takes that were thrown away.
