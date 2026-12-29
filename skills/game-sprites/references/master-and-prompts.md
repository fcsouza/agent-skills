# The master and its prompts

One approved still of the character feeds every later picture. `scripts/paint.ts` writes the prompts from a small plan and keeps the rules below.

## Pick

| Symptom or need | Section |
|---|---|
| Start a character | The plan |
| Three takes, choose one | One approved master |
| The character changes between pictures | Reference roles |
| Faces the wrong way | Facing |
| Legs or arms swap | Near and far limbs |
| Head or weapon is cut off | Framing |
| Green fringe, painted checkerboard, odd scale | What not to write |

## The plan

```json
{
  "name": "smith",
  "style": "pixel",
  "identity": "A young smith: short red hair, soot on the cheek, blue leather apron over a cream shirt, brown boots, a long hammer with a dark iron head.",
  "proportions": "3 heads tall, short legs, large hands.",
  "facing": "e",
  "figurePct": 66,
  "moves": {
    "attack": {
      "drawings": [
        { "id": "01", "feet": "Both feet flat, NEAR foot half a step ahead.", "weight": "Hips drawn back over the FAR foot.", "hands": "Both hands hold the handle; the head of the hammer is behind the shoulder." },
        { "id": "02", "feet": "NEAR foot stamped forward, FAR heel up.", "weight": "Hips low over the NEAR foot.", "hands": "Both hands low in front; the hammer head touches the ground line.", "blow": true }
      ]
    }
  },
  "sheets": { "potions": { "kind": "icons", "grid": "4x2", "items": ["a round red potion", "a tall blue potion"] } }
}
```

A drawing may have `"pose": "frame.png"` in place of the three sentences. `style` is `pixel` or `hd`. `finish` replaces the style line. `references` adds pictures to the master, each as `{ "file", "role" }`.

## One approved master

- **What.** One standing picture that the user has accepted. It fixes face, costume, proportions and drawing style.
- **How.**

```bash
bun scripts/paint.ts master --plan smith.json --out art/smith --budget-usd 1
bun scripts/paint.ts accept --out art/smith --id master-2
bun scripts/paint.ts edit --plan smith.json --out art/smith --id master-2 --change "the apron is dark green" --budget-usd 1
```

Three takes, look at all of them, accept one. To fix a flaw, edit that picture with one change per call. Do not roll again: a new take changes things you liked. The edit is a new picture (`master-2-edit1`); accept it if it is better.
- **Skip when** the project has a finished sprite already: `import` it as `master-1` and accept it.
- **Check.** Enlarge it with hard edges. Count arms and legs. Say what each hand holds and where the held thing starts and ends. Look at it at game size too. A detail that vanishes there will flicker between drawings.

A small sprite is easy to misread. If two hands hold one handle and you read one arm, every later sentence is wrong.

## Reference roles

- **What.** Each picture sent gets a position and a job.
- **How.** The script sends the accepted master as reference image 1 and says what to copy from it. In `between`, images 2 and 3 are the drawings before and after. A style reference in `references` should say "match the outline and shading only; do not copy its costume".
- **Check.** `paint-log.json` lists the references of each call with their role and hash. A path written inside a prompt is not a reference.

## Facing

- **What.** Art faces east. West is a mirror, unless the body has a side (weapon hand, scar, text).
- **How.** The script says it three ways: the label, the parts that point to the edge (face, gaze, chest, toes), and which edge is forward and which the back.
- **Check.** Toes and nose point the same way in every picture.

## Near and far limbs

- **What.** In a side view a painter cannot tell left from right. NEAR is the limb on the viewer's side, full brightness. FAR is behind, one shade darker.
- **How.** Write NEAR and FAR in every sentence, and name the whole limb: "the NEAR leg, thigh and all". The script refuses "left hand", "right foot" and the like.
- **Stronger.** If two limbs still swap, give one a flat signal colour in the master (a whole violet sleeve), paint the move, then colour it back. This costs edits, so use it only after NEAR and FAR failed.
- **Words are not enough for a gait.** In a live test a run painted from NEAR and FAR sentences still led with the same leg twice. For a run use a clip as pose guide; for a walk, a clip or a drawn guide (`painted-keys.md`).
- **Check.** Follow each hand up its own arm to the shoulder, each foot up its own leg to the hip.

## Framing

- **What.** The figure with margin, so no blade or ear is cut.
- **How.** The script writes canvas percentages from `figurePct` (default 72, so 14 percent above and below). Painters draw larger than asked. Use 60 to 66 for a long weapon (starting value).
- **Check.** `paint.ts` warns when the drawing touches the canvas edge.

## What not to write

| Do not write | Why | Script |
|---|---|---|
| checkerboard, white or black background | it gets painted into the pixels or leaves a fringe | refused |
| HEX palette lists, colour caps | the palette is taken from approved pictures, by code | refused |
| "a 64x64 pixel grid" | painters ignore it; `pixelgrid.ts` finds the grid afterwards | refused |
| angles | say where a thing points and what it is level with | refused |
| feelings ("angry", "determined") | say what the body does instead | your job |
| "as in the first picture" inside a sentence | the sentence is reused where other pictures lie beside it | your job |
| effects on the body (trails, dust, glow) | they cover limbs and break the cut-out; effects are their own sheet | the prompt bans them |

Adapted from agent-sprite-forge (MIT), see `../NOTICE.md`. Its observations on painters come from its own trials, not from runs of this skill.
