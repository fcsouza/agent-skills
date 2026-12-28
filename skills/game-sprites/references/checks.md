# Motion checks

Read before you accept a clip. The numbers warn. Your eyes decide. Nothing is deleted.

| Symptom | Section |
|---|---|
| A video take with several strides in it | Loop window |
| A hitch each time the loop restarts | Loop seam |
| Motion stutters or pauses | Held and repeated frames |
| Feet skate on the floor | Foot slide |
| Character bobs off the floor or sinks | Ground line |
| Character grows, shrinks or breathes | Size |
| The numbers are fine but it looks wrong | What to look at |

```bash
bun scripts/motion.ts take frames/take-1
bun scripts/motion.ts report art/hero.anim.json --speed 96
bun scripts/review.ts art
```

`take` searches a folder of PNG frames, in name order. `report` prints a value, a verdict (`ok`, `look`, `bad`) and frame indices from 0 for each drawn clip. The gallery shows the same, with frames counted from 1. The clip name picks the checks: `jump`, `fall`, `death` and the like skip the ground line; only `walk`, `run`, `sprint`, `move` and `jog` get foot slide. A flier's `idle` or `move` has no such word, so pass `--airborne` to `report`: every clip of the file then skips both. The gallery does not take the flag.

## Loop window
What: the stretch of a take that repeats, its period, and one cycle to keep (`keep`).
How: cut the listed frames. A standing start or end and a change of pace fall outside `window` on purpose. `halfRatio` under 1.25 means half that length looks the same: check that both legs take a step. No period means nothing repeats long enough: make a new take.
Check by eye: the frame after the last kept one should match the first.
Limit: two legs drawn exactly alike make half a stride look like a full one.

## Loop seam
What: the step from the last frame to the first, over the median step. About 1 is clean.
How: ok from 0.5 to 2, look to 0.25 or 3, then bad. Far above 1: add an in-between or cut elsewhere. Near 0: the last frame repeats the first, so drop it.
Skip when: the clip plays once.

## Held and repeated frames
What: frames that barely differ from the one before.
How: remove the copy and add its ticks to the frame before. A hold on purpose is one frame with more ticks.

## Foot slide
What: how far the planted foot moves back per frame, and the ground speed that matches the clip.
How: move the character at `speedPxPerSecond`, or play the clip at `game speed / speedPxPerSecond` (the `playbackRate` field with `--speed`). `frames` lists steps that disagree with the rest. Two per stride are normal, where the weight changes foot. Check in the gallery's moving ground view.
Skip when: the feet leave the floor for most of the cycle, or the view is top down.
Limit: the check reads the rows just above the floor, so a cane, a staff tip, a tail or a dragged weapon down there counts as a foot and bends the number. Erase it in a copy of the frames and run `report --frames` on the copy.

## Ground line
What: how far the lowest pixel sits from `pivot.y`, in pixels.
How: ok within 1. Fix the frame's position, not the pivot. A shadow or effect below the feet also trips it.

## Size
What: change of the square root of the body area against the median frame.
How: ok within 8%. A weapon or a swing can cause it: compare head size by eye before redrawing.

## What to look at

No number sees these. Play at real speed and 1x first, then step through.

- Limbs: count them, and check that the near leg and the far leg trade places.
- The same hand holds the weapon in every frame.
- Leg length and head size stay put.
- The hit frame reads at 1x, and its box covers what the drawing shows.
- Mirrored, nothing handed is now wrong.
- On light, dark and checker: no halo, no stray pixels.

The seam, hold and half-stride ideas come from agent-sprite-forge (MIT, see NOTICE.md). The window search and its 0.75 limit are ours, measured on one 96-frame run take. Treat every threshold as a starting value.
