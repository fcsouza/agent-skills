# HD-2D and 2.5D: sprites in a lit scene

2D actors in a scene with depth, light and shadow. This file owns the sprite side. Lights, shadow bias, fog, bloom, depth of field, blob shadows and alpha testing belong to `game-rendering`.

## Pick

| Symptom or need | Section |
|---|---|
| Shadows in the art point the wrong way | Paint colour, not light |
| Some things look sharper or blockier than others | One texel size |
| Which camera angle | Camera pitch |
| Sprite turns, leans or tears into the ground | Billboards |
| Sprite casts no shadow or takes no light | Light and shadow per engine |
| The scene looks flat | Depth cues |
| Miniature look | Tilt-shift |
| It looks pasted on, floats or glows | Common failures |

## Paint colour, not light

- What: plates, props and sprites are painted as on a grey day. Sun, lamps and shadows come from the engine.
- Why: a painted shadow cannot be removed or turned, and it fights the real one.
- How: put "flat even light, no cast shadows, no rim light" in every art prompt. Then build the normal map:

```bash
bun scripts/normals.ts art/hero/*/*.png --preview lit.png
```

Then set `"normals": true` in `art/hero.anim.json`. Without it `pack.ts` leaves the normal atlas out.

- Skip when: the style asks for a painted key light, as in a hand-rendered look with strong form shading. Then paint one key, from the same side in every picture, and keep the engine's light on actors soft, or the form is lit twice. The cost is in mirrored views: the painted light flips with the figure and no normal map undoes it. Paint both facings, or put the key above and near the camera so that left and right are close.
- The map is a guess from one picture: a rounded rim plus the drawing's own tones. Good for bodies and rocks, weak for flat walls with painted brick. Lower `--detail` if the grain sparkles, lower `--strength` if the figure looks like a balloon.
- Check: `lit.png` shows the sprite lit from left, right, top and bottom. Each side must brighten when its light is on.

## One texel size

One sprite pixel is the same size in the world for actors, props and ground (`unitsPerPixel`). A far wall gets fewer pixels because it is far, not because its texture was scaled. For pixel art use nearest filtering and no mipmaps.

## Camera pitch

- An orthographic or narrow perspective camera looking down by 30 to 45 degrees (starting value). Fix it: art is painted for one angle.
- An upright plane looks shorter by `cos(pitch)`. Stretch it by `1 / cos(pitch)` (`cameraPitch` in the boilerplate).
- A ground painted as one picture with the angle already in it maps onto a flat mesh without distortion with an orthographic camera: `z = (py - H/2) / sin(pitch)`, with the painting's own pixels as UVs.

## Billboards

- Turn about the vertical axis only. A plane that faces the camera fully tilts into the floor.
- Put the pivot on the foot point, at the plane's origin.
- Cut out with an alpha test at 0.5, not blending, so depth and shadows work.
- Mirror west from east only when nothing on the body has a side. The normals must mirror with the picture.
- Frames come from one atlas by UV offset, so actors share the texture.
- Pass all frames of a character to `normals.ts` in one call, or the roundness changes between frames.

## Light and shadow per engine

| | three.js | Godot 4 | Unity 6 |
|---|---|---|---|
| File | `boilerplate/lit-billboard.ts` | `boilerplate/lit_sprite.gdshader` and `lit_sprite.gd` | `boilerplate/Billboard.cs` |
| Object | `Mesh` with a plane, Lambert | `MeshInstance3D` with a quad, spatial shader | `MeshRenderer` with a quad, URP Lit |
| Do not use | `Sprite` (casts no shadow) | `Sprite3D` if you need a normal map (it has no such property) | `SpriteRenderer` with the 2D Renderer (no 3D light) |
| Cast shadow | `castShadow`, `shadowSide: DoubleSide` | `cull_disabled` and alpha scissor | Shadow casting "Two Sided" |
| Tested | three 0.188.0, WebGL, headless Chrome | Godot 4.8 window capture, Forward+ | not run |

- three.js: the shadow pass copies the colour map and alpha test, so the shadow has the figure's outline. `WebGPURenderer` was not run.
- Godot: the shader turns toward the main camera in the shadow pass too (`MAIN_CAM_INV_VIEW_MATRIX`), so the shadow matches what is seen. It adds no contact blob; put a `Decal` or a dark quad under the feet. Tighten `directional_shadow_max_distance` if the shadow looks grainy.
- Unity: new projects use 6.7 LTS; existing 6.3 projects stay. Use the 3D renderer. The 6.4 manual states that 3D light has no effect on the Sprite Renderer of the 2D Renderer; `Sprite-Lit` with `Light2D` is a 2D effect with no depth. The C# file builds the mesh and changes UVs per frame, so actors can share one material.
- A light from the side sees the plane edge on and the shadow gets thin. Keep the key light within about 60 degrees of the camera direction, and keep a contact blob under the feet.
- Keep a little of the figure's own colour in shadow (`selfLight`, starting value 0.1). At 0 faces go black; high values look pasted on.

## Depth cues

Use in this order and stop when it reads: a contact shadow under every standing thing, a cast shadow, darker near corners and paler far ones, height fog, objects that pass in front of actors, then a little blur far away. An actor hidden behind a wall needs a silhouette or a fade of the wall (`game-rendering`, transparency).

## Tilt-shift

- What: blur above and below the play area so the scene reads as a miniature.
- How: blur by screen height or depth, with zero blur over the whole band where actors can stand. Draw actors after the blur, or mask them out of it.
- Never blur the player, an enemy, a pickup or an attack warning.
- Skip on: phones short of frame time, and pixel art, where blur reads as a mistake.

## Common failures

| What you see | Cause and fix |
|---|---|
| Actor looks pasted on | No contact shadow, or painted light the style did not ask for, or a different texel size |
| Actor floats | Pivot is not on the feet, or shadow bias is too high |
| Dark stripes on the sprite | It shadows itself: raise `shadow.normalBias` a little, or turn `receiveShadow` off for actors |
| Halo or fringe around the cut-out | Colour left in empty pixels, or mipmaps: clean the alpha, use nearest or preserve alpha coverage |
| Colours differ from the art | Tone mapping and coloured lights shift painted colours; test with a white light first |
| Light on the wrong side of a mirrored actor | The normal map was not mirrored with the colour |
| Normals look inverted from above | Green is flipped: this pack writes y up; `--flip-y` for a y down engine |
