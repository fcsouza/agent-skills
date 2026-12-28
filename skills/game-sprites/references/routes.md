# Routes: who paints, what it costs

Prices and limits were read in Google's docs on 2026-12-28. Check them again before a large run.

## Pick

| Need | Section |
|---|---|
| Default, with a Gemini key | Gemini |
| No key, a Codex plan | Codex |
| No key, Antigravity | Antigravity |
| What will it cost | Cost |
| Commands | Commands |

## Gemini

| | Pictures | Clips |
|---|---|---|
| Model | `gemini-nano-banana-3` (Nano Banana 3) | `gemini-omni-1.2-flash` |
| Endpoint | `POST /v1beta/interactions`, header `x-goog-api-key` | the same, then `GET /v1beta/files/<id>` and `:download?alt=media` |
| Tier | paid only | paid only |
| Shape | 1:1, 16:9 and others; 1K at pixel art, 2K at HD | 16:9 or 9:16; 360p, 720p (default), 1080p, 4k |
| Input | up to 14 images (10 objects, 4 characters) | first frame, or first and last |
| Output | transparent RGBA PNG | 3 to 15 s at 24 fps with audio; 3 to 10 s with a last frame |

The key is read from `GEMINI_API_KEY`, or the variable named with `--key-env`. It is never logged. Omni has no negative-prompt field; say what not to do in the prompt. Editing images of minors is blocked in the EEA, Switzerland and the UK.

**Status.** The request shapes follow the docs and are tested against a local stand-in server. Live, on one character on one day: Nano Banana 3 pictures with native transparency, and two 4 s Omni clips through `clip.ts`. Nothing else was tried live.

## Codex

`--provider codex` writes `prompts/<id>.codex.txt` and prints a `codex exec` command. **Not tested by this skill.** The recipe comes from agent-sprite-forge, recorded on an older Codex CLI: check the flags with `codex exec --help`. The picture lands in Codex's generated-images folder. It has no transparent background here, so the prompt asks for flat magenta: run `matte.ts`, then `import`.

## Antigravity

`--provider agy` writes a one-line JSON message and prints an `agy` command. **Not tested by this skill.** Upstream saw it save JPEG and use up its picture quota after two pictures. Same magenta, `matte.ts`, `import` path.

## Cost

| Call | About |
|---|---|
| 1K picture | $0.034 image, plus thinking ($7.50 per million tokens) and input ($1.50) |
| 2K picture | $0.050 image, plus the same |
| Thinking | `--thinking minimal` to `high`; a `high` call can cost more in thinking than in picture |
| Omni 720p | about $0.07 a second ($12 per million video tokens) |
| Omni 360p, 1080p, 4k | about $0.023, $0.104, $0.209 a second |

Seen live: a key drawing cost $0.05 to $0.08, eight pose-guided run frames $0.48 together, a 4 s 720p clip $0.29. So a pixel run by the clip route is about $0.80.

`--budget-usd` is the cap for everything in one `--out` folder, pictures and clips together. A live call that could pass it is not made. The script estimates before the call and records the token cost after it, so the total can end slightly off Google's bill. A call with no answer, or a 5xx, is counted at the estimate.

## Commands

```bash
bun scripts/paint.ts master  --plan p.json --out art/hero --budget-usd 1
bun scripts/paint.ts accept  --out art/hero --id master-2
bun scripts/paint.ts keys    --plan p.json --out art/hero --move attack --budget-usd 2
bun scripts/paint.ts poses   --plan p.json --move run --frames art/hd/frames/run --pick 36,39,42,45
bun scripts/paint.ts between --plan p.json --out art/hero --move attack --after 01 --before 02 --say "..." --budget-usd 2
bun scripts/paint.ts edit    --plan p.json --out art/hero --id attack-01 --change "..." --budget-usd 2
bun scripts/paint.ts icons   --plan p.json --out art/hero --sheet potions --budget-usd 2
bun scripts/paint.ts keys    --plan p.json --out art/hero --move attack --provider codex
bun scripts/paint.ts import  --out art/hero --id attack-01 --file painted.png --provider codex
bun scripts/paint.ts status  --out art/hero
bun scripts/clip.ts --still art/hero/master-2.png --plan p.json --name run --loop --action "..." --out art/hero --budget-usd 3
```

`--dry-run` prints the requests and estimates with no key and no cost.

A run is safe to repeat: finished pictures are kept. `stale` in the output means the plan changed since the picture was painted; add `--redo` to pay for a new one. An accepted picture is never painted again. `paint.ts` exits with 2 when a call failed or the budget stopped the run, `clip.ts` with 1.
