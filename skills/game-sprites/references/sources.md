# Sources

Each page was opened on the date shown. Code we ported is credited in `../NOTICE.md`.

## Painting and video

- Google, Generate and edit videos with Gemini Omni Flash - https://aistudio.google.com/docs/omni.md - supports: model id, Interactions request, aspect 16:9/9:16, resolution, duration 3-15 s (3-10 with last frame), first/last frame by two images, delivery uri and Files polling, limits - checked 2026-12-28
- Google, Gemini API video generation - https://aistudio.google.com/docs/video.md - supports: Veo 3.1 preview shut down, Omni is the clip model - checked 2026-12-28
- Google, Gemini Omni Flash model page - https://aistudio.google.com/docs/models/gemini-omni-flash.md - supports: stable model code, 24 fps output, audio - checked 2026-12-28
- Google, Gemini API pricing - https://aistudio.google.com/docs/pricing.md - supports: Omni and Nano Banana 3 token prices, per-second video cost, paid tier only - checked 2026-12-28
- Google, Nano Banana image generation - https://aistudio.google.com/docs/image-generation.md - supports: background transparent, image input parts, 14 reference images, prompt tips for alpha - checked 2026-12-28
- 0x0funky, agent-sprite-forge - https://github.com/0x0funky/agent-sprite-forge - supports: prompt rules, key drawing method, take gates, fix clauses, codex and agy recipes (read from a local clone, not run) - checked 2026-12-28

## Cleaning and pixel grid

- Björn Ottosson, A perceptual color space for image processing - https://bottosson.github.io/posts/oklab/ - supports: OKLab matrices and colour distance used by pixelgrid.ts - checked 2026-12-28
- 0x0funky, agent-sprite-forge (MIT) - https://github.com/0x0funky/agent-sprite-forge - supports: matte, pixel grid, palette hysteresis, sheet slicing and anchor algorithms ported in matte.ts, pixelgrid.ts, frames.ts - checked 2026-12-28

## Packing, engines and checks

- 0x0funky, agent-sprite-forge - https://github.com/0x0funky/agent-sprite-forge - supports: ported loop seam, hold, stride and half-stride formulas and thresholds (forge_core.py, gait_loop.py, MIT) - checked 2026-12-28
- Aseprite, doc_exporter.cpp - https://raw.githubusercontent.com/aseprite/aseprite/main/src/app/doc_exporter.cpp - supports: JSON export fields (frames, duration, frameTags, repeat, slices, meta.image) - checked 2026-12-28
- Aseprite, Command line interface - https://www.aseprite.org/docs/cli/ - supports: export flags - checked 2026-12-28
- Phaser, JSONHash.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/textures/parsers/JSONHash.js - supports: per-frame anchor becomes customPivot - checked 2026-12-28
- Phaser, Animation.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/animations/Animation.js - supports: per-frame duration replaces msPerFrame - checked 2026-12-28
- Phaser, TransformerImage.js v4.3.0 - https://raw.githubusercontent.com/phaserjs/phaser/v4.3.0/src/renderer/webgl/renderNodes/transformer/TransformerImage.js - supports: flipX turns around the origin when the frame has a custom pivot - checked 2026-12-28
- PixiJS, Spritesheet.ts v8.24.0 - https://raw.githubusercontent.com/pixijs/pixijs/v8.24.0/src/spritesheet/Spritesheet.ts - supports: anchor and animations read from the sheet - checked 2026-12-28
- PixiJS, AnimatedSprite.ts v8.24.0 - https://raw.githubusercontent.com/pixijs/pixijs/v8.24.0/src/scene/sprite-animated/AnimatedSprite.ts - supports: {texture,time} frames, updateAnchor, onFrameChange - checked 2026-12-28
- Godot, SpriteFrames class - https://docs.godotengine.org/en/stable/classes/class_spriteframes.html - supports: add_frame duration, speed, set_animation_loop_mode - checked 2026-12-28
- Godot, AnimatedSprite2D class - https://docs.godotengine.org/en/stable/classes/class_animatedsprite2d.html - supports: offset, centered, flip_h - checked 2026-12-28
- Unity, AnimationUtility.SetObjectReferenceCurve - https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AnimationUtility.SetObjectReferenceCurve.html - supports: sprite keyframes in an AnimationClip - checked 2026-12-28
- Unity, AnimationUtility.SetAnimationEvents - https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AnimationUtility.SetAnimationEvents.html - supports: animation events - checked 2026-12-28
- Unity, TextureImporterSettings - https://docs.unity3d.com/6000.0/Documentation/ScriptReference/TextureImporterSettings.html - supports: custom sprite pivot and mesh type - checked 2026-12-28
- Unity, Newtonsoft Json package - https://docs.unity3d.com/Packages/com.unity.nuget.newtonsoft-json@3.2/manual/index.html - supports: package name for JSON parsing - checked 2026-12-28

## Tiles, parallax and 2.5D

- Tiled, TMX map format (wangid order) - https://raw.githubusercontent.com/mapeditor/tiled/master/docs/reference/tmx-map-format.rst - supports: wangid order top, top-right, ... top-left, 0 is unset - checked 2026-12-28
- Tiled, JSON map format - https://doc.mapeditor.org/en/stable/reference/json-map-format/ - supports: tileset, Wang set and Wang tile fields - checked 2026-12-28
- Tiled, Using terrains - https://doc.mapeditor.org/en/stable/manual/terrain/ - supports: Corner Set matches tiles at their corners - checked 2026-12-28
- Godot, TileSetAtlasSource - https://docs.godotengine.org/en/stable/classes/class_tilesetatlassource.html - supports: margins, separation, use_texture_padding - checked 2026-12-28
- Godot, Parallax2D - https://docs.godotengine.org/en/stable/classes/class_parallax2d.html - supports: scroll_scale, repeat_size - checked 2026-12-28
- Godot, Spatial shaders - https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/spatial_shader.html - supports: MAIN_CAM_INV_VIEW_MATRIX in the shadow pass - checked 2026-12-28
- Godot, SpriteBase3D - https://docs.godotengine.org/en/stable/classes/class_spritebase3d.html - supports: billboard and alpha_cut; no normal map property - checked 2026-12-28
- three.js, Sprite - https://threejs.org/docs/pages/Sprite.html - supports: sprites do not cast shadows - checked 2026-12-28
- three.js, WebGLShadowMap r188 source - https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgl/WebGLShadowMap.js - supports: shadow pass copies map and alphaTest; back side drawn for a front-sided material (read in the installed 0.188.0 package) - checked 2026-12-28
- Phaser, Tilemaps - https://docs.phaser.io/phaser/concepts/tilemaps - supports: external tilesets not loaded, CSV or uncompressed Base64, margin and spacing in addTilesetImage - checked 2026-12-28
- Phaser, Tile Sprite - https://docs.phaser.io/phaser/concepts/gameobjects/tile-sprite - supports: scroll the texture with tilePosition, keep it view sized - checked 2026-12-28
- Phaser, Game object components - https://docs.phaser.io/phaser/concepts/gameobjects/components - supports: setScrollFactor - checked 2026-12-28
- Unity, URP Lit shader (6.7) - https://docs.unity3d.com/6000.7/Documentation/Manual/urp/lit-shader.html - supports: Alpha Clipping, Render Face Both, Normal Map - checked 2026-12-28
- Unity, ShadowCastingMode.TwoSided (6.7) - https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rendering.ShadowCastingMode.TwoSided.html - supports: single-sided quads cast shadows from either side - checked 2026-12-28
- Unity, 2D lighting in URP (6.4) - https://docs.unity3d.com/6000.4/Documentation/Manual/urp/Lights-2D-intro.html - supports: 3D light has no effect on the Sprite Renderer of 2D Renderers - checked 2026-12-28
