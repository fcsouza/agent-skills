# Video clips

`scripts/clip.ts` sends the approved still to Gemini Omni, cuts the video into frames and removes the key colour.

**What was tested** (one HD character, one day, one take each): idle and run, 4 s at 720p, $0.29 a clip. Identity and camera held in the frames looked at. The run had one clean cycle of 24 frames (at 24 fps) in its middle and stood still at both ends, because both ends are pinned. The keyer left magenta in small closed pockets: look for it. **Not tested:** attacks and other one-shots, other characters or body shapes, front and back views, green key, other resolutions, how often a take fails.

## Pick

| Need or symptom | Section |
|---|---|
| Clip or key drawings | When a clip beats keys |
| Make one | Run it |
| Is this take usable | Gates |
| A take failed | Retakes |

## When a clip beats keys

| Case | Use |
|---|---|
| HD loop: walk, run, idle with hair and cloth | clip, first frame = last frame |
| Attack, anything with a weapon or two hands on one thing | keys |
| Quick blow, smear-prone parts | keys |
| Pixel art walk and run | a clip as pose guide, every frame repainted from the pixel master (`painted-keys.md`, "Walk and run from a clip"). Never downscale a clip into pixel art |
| Pixel art, other moves | keys from sentences |
| No model budget | keys through codex or agy, or code |

Upstream clips from other video models pushed the camera in by 12 to 40 percent, turned characters round and slowed one-shots. Expect some of that.

## Run it

```bash
bun scripts/clip.ts --still art/smith/master-2.png --plan smith.json --name run --loop \
  --action "runs in place as on a treadmill, clear alternating strides with a brief flight, arms pumping" \
  --out art/smith --seconds 4 --fps 12 --budget-usd 3 --dry-run
```

Drop `--dry-run` to pay. What happens:

1. The still is laid on magenta (`--key green` for a purple or pink character) and padded to 16:9, or 9:16 for a tall figure. The model makes no other shape.
2. `--loop` sends the still twice, as first and last frame. `--pin-end` does the same for a one-shot that returns to stance.
3. The video is saved as `clips/<name>/clip.mp4`. Frames are cropped back to the still's size into `raw/`, then cut out into `frames/<name>/`.
4. A rerun cuts the same video again without paying. `--video file.mp4` cuts a clip made elsewhere.

Writing `--action`: one action per clip, as a verb phrase. Say "in place". Do not ask for "tiny" or "very slow" motion; it disappears at game size. The script adds identity, facing lock, locked camera, flat key and no effects.

Length: whole seconds, 3 to 10 with a pinned last frame. The clip is 24 frames a second and always has audio, which is dropped.

Then find the cycle with `bun scripts/motion.ts take art/smith/frames/run --min 8 --max 48` (frames, starting values). Keep one cycle from the middle and align it with `frames.ts`. Do not loop the whole clip: it begins and ends standing. Extract with `--fps 24` when you want every frame of the cycle.

## Gates

Look at the frames. Thresholds are upstream's (H is body height in the master):

| Gate | Fail when |
|---|---|
| Size | body area outside 0.72 to 1.32 times the master's |
| Feet | ground line moves more than 0.05 H |
| Zoom | scale changes more than 8 percent |
| Turn | facing changes in any frame |
| Edge | the body comes within 2 px of the frame edge |
| Extras | parts that are not the character: dust, sparks, trails |
| Colour | new hues on the body |
| Loop | last to first step differs much from the other steps (`motion.ts`) |
| Identity | face, costume or weapon changed. Judge by eye: upstream's number gate first rejected 18 of 24 good takes |

Also compare colours with the master. Video encoding can shift them.

## Retakes

- Keep the prompt. Add one sentence for each failed gate with `--fix`, and `--redo` to pay again.
- Stop at three takes. After two failures with the same fault, change the action (a smaller recoil, a level spear) or paint keys.

| Fault | `--fix` sentence |
|---|---|
| zoom or growth | "The character is exactly the same size in every frame, before and after the action." |
| turned round | "The character never shows the back and never faces the camera." |
| weapon bends or doubles | "The weapon stays one single weapon of the same length and shape." |
| effects appear | "Nothing else appears in the frame: no dust, no sparks, no motion trails." |
| new design details | "Face, hair, colours and costume stay exactly as in the image; nothing new appears." |
| feet slide on a planted move | "Both feet stay planted on the same ground line." |
| feet drift in a walk or run | "Every step lands on the same ground line; the character never drifts." Never ask a run to keep its feet planted |

Each take is kept (`clip.mp4`, `clip.2.mp4`). `bun scripts/paint.ts accept --out art/smith --id clip-run` locks the good one.

Adapted from agent-sprite-forge (MIT), see `../NOTICE.md`.
