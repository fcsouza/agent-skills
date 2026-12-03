# Art pipeline notes

From a Godot game with image-model art and generated audio (checked 2026-12-03).

## Parts of one object

Parts of one object (rocket body, fins, window) do not compose when an image model draws each alone and you stack them: sizes, angles and light disagree. Instead:

- Lay the slots out overlapping, the way the parts sit on the finished toy, back to front.
- Show each empty slot as the part's silhouette: a `canvas_item` shader with a dark fill taken from alpha and a rim built from neighbouring alpha samples. The player sees where each part fits.

## Regeneration

A generator that skips existing outputs silently keeps the old file. Move or delete the old raw file before you regenerate it.

## Sound effects

Generated sound effects vary in loudness. Normalise them as `elevenlabs-sound-music` describes (pitfall 11): `loudnorm` with `-ar 44100`, and by ear for clips under about 0.4 s.
