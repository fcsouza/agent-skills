# Placing and mixing sound

Read this when sounds must come from a place in the world, react to walls and rooms, or when too many sounds turn into noise. The code is `boilerplate/spatial-sfx.ts`.

## Pick by symptom

| Need or symptom | Term |
|---|---|
| "I cannot tell where that came from" | Spatial audio / HRTF |
| Enemies behind a wall sound as if in the open | Occlusion / obstruction |
| A cave and a field sound the same | Reverb zones / convolution |
| Fast cars and projectiles sound static | Doppler effect |
| The world is silent between events | Ambience beds |
| Footsteps sound like a machine gun of one sample | Randomized variation |
| Audio costs CPU on phones in crowded scenes | Audio LOD |
| Music does not follow the fight | Adaptive / dynamic music |
| Big fights turn into mush or clip | Sound priority / voice limiting |

## Bus layout

```
master (limiter)
├── music
├── sfx
├── voice
├── ambience
├── ui
└── reverb return   <- one send per bus, scaled by that bus's slider
```

- One volume slider per bus and one for master. Ducking uses a second gain per bus, so it never overwrites the slider.
- Scale each bus's reverb send with its slider and duck. Otherwise a muted bus still has an echo.
- Duck music and ambience while a voice line plays: depth 0.5 to 0.7, down fast, back over about half a second (starting values, tune by ear).
- Put a limiter on master. In Web Audio use a `DynamicsCompressorNode` with a high ratio and fast attack. It is not a brick-wall limiter and browsers add make-up gain, so listen for both.
- In Godot the buses are the Audio tab's bus layout, with a limiter effect on Master. In Unity use an Audio Mixer.
- `boilerplate/audio-manager.ts` sets `element.volume`, which iOS Safari ignores. `GainNode` buses in Web Audio are not affected by that limit.

## Terms

### Spatial audio / HRTF
What: A sound is filtered and attenuated by its position relative to the listener. HRTF (head-related transfer function) imitates how head and ears change a sound, so front, back and height become audible on headphones.
Apply: Web Audio: one `PannerNode` per positional voice; move `context.listener` with the camera or the character. `panningModel` is `equalpower` (default, cheap) or `HRTF`. `distanceModel` is `inverse` (default), `linear` or `exponential`; only `linear` uses `maxDistance` and can reach silence. Set `refDistance` to about the size of the emitter. three.js: `AudioListener` on the camera, `PositionalAudio` on the object; it already sets `HRTF`. Firefox lacks the listener's `positionX` parameters, so fall back to `setPosition` (three.js does). Godot: `AudioStreamPlayer3D` (`unit_size`, `max_distance`, `attenuation_model`); I found no HRTF option in its docs. Unity: `AudioSource.spatialBlend` 1; HRTF needs a spatializer plugin chosen in Project Settings > Audio.
Best on: first and third person, stealth, shooters. Skip HRTF for speakers and phone loudspeakers (it only colours the sound) and give a headphones setting. For 2D side views use stereo pan and volume.
Check: with headphones and eyes closed, point at a looping emitter placed left, right, ahead and behind.

### Occlusion / obstruction
What: Occlusion: a wall separates source and listener, so both the direct sound and its echoes are muffled. Obstruction: something blocks only the straight line while both share a room, so only the direct sound is muffled.
Apply: Cast one ray from listener to source against solid geometry, about 5 to 10 times a second per audible voice (starting value). On a hit, lower a low-pass cutoff and the gain. Smooth toward the target over about 100 ms so doorways do not click. For obstruction leave the reverb send untouched; for occlusion lower it too. In `spatial-sfx.ts` call `setOcclusion(0..1)` and `update(dt)`; its send follows the filtered signal, which is the occlusion case. Godot and Unity: drive an `AudioEffectLowPassFilter` bus or an `AudioLowPassFilter` from your own raycast.
Best on: stealth and shooters where hearing through walls is information. Skip for top-down games where the player sees the wall. The server decides which enemy positions a client receives at all (`game-anti-cheat`); muffling hides nothing.
Check: walk behind a pillar and back. The change is audible and has no click or flutter.

### Reverb zones / convolution
What: A reverb zone picks the room sound from where the listener is. Convolution reverb applies a recorded impulse response of a space to the signal.
Apply: Web Audio: one shared `ConvolverNode` fed by a send from each voice, never one per voice. `normalize` is true by default. Change zones by crossfading two convolvers over 0.5 to 2 s (starting value), because swapping one buffer cuts the tail; `setReverb(url, seconds)` does this. Three or four impulses (small room, hall, cave, outdoors as none) cover most games. Godot: `AudioEffectReverb` on a bus, `Area3D.reverb_bus_enabled` and `reverb_bus_name`; on web this needs the player's playback mode set to Stream, which adds latency. Unity: `AudioReverbZone`.
Best on: interiors, dungeons, caves. Skip on low-end phones (long impulses cost CPU) and for UI, music and narration, which stay dry.
Check: clap-like sound inside and outside each zone, then cross the boundary during the tail.

### Doppler effect
What: Pitch rises while source and listener close in and falls as they part.
Apply: Web Audio has no built-in Doppler any more; the working group removed it from `PannerNode`. Compute it and set `playbackRate` on the source: `rate = (c + vListenerToSource) / (c - vSourceToListener)` with `c` about 343 m/s, velocities positive when closing. Clamp to 0.5 to 2 (this skill's rule) and ramp with `setTargetAtTime`. three.js: `setPlaybackRate`. Godot: `doppler_tracking` on `AudioStreamPlayer3D` and on the camera or listener; not on web in Sample playback mode. Unity: `AudioSource.dopplerLevel`.
Best on: racing, flight, flybys of rockets and arrows. Skip for voice, music and slow characters, where it sounds like a fault. Teleports and network corrections give huge velocities, so take speed from smoothed motion.
Check: drive past a looping emitter. One clean fall in pitch, no warble when the camera jitters.

### Ambience beds
What: A quiet looping layer that says where you are, plus random one-shots on top so the loop is not noticed.
Apply: One non-positional stereo bed per area on the ambience bus, 30 s or longer, crossfaded over 1 to 3 s between areas. Over it, fire birds, drips or creaks every 4 to 15 s at random positions around the listener (starting values). Positional loops (river, fire) are separate emitters. Generate beds with ElevenLabs sound effects and `loop: true`.
Best on: exploration, open worlds, horror. Skip or keep very low in competitive games, where the bed masks footsteps.
Check: stand still for two minutes. You should not be able to name the moment the loop restarts.

### Randomized variation
What: Small random changes so a repeated sound does not sound copied.
Apply: Record or generate 3 to 6 takes. Never play the same take twice in a row, or go round robin when order matters (left and right foot). Add pitch of about ±1 semitone and gain of about ±2 dB (starting values). `SoundDef` takes `urls`, `pitchJitterSemitones` and `gainJitterDb`. Godot: `AudioStreamRandomizer` (`random_pitch_semitones`, `random_volume_offset_db`, `playback_mode`). Unity: Audio Random Container.
Best on: footsteps, hits, gunfire, pickups. Skip for voice lines, tuned musical cues and UI confirmations the player learns by ear.
Check: trigger it 20 times in two seconds. No phasing, no obvious twin.

### Audio LOD
What: Spending less on sounds the player barely hears.
Apply: Cull one-shots beyond `maxDistance` before creating nodes. Use `HRTF` only for near or important voices and `equalpower` for the rest (`hrtfDistance`). Skip the reverb send and occlusion rays for far voices. Replace twenty distant emitters (crowd, rain on many roofs) with one bed. Ship mono for positional effects.
Best on: phones, crowds, strategy and survivor-style games. Not worth it with a handful of voices.
Check: profile the busiest scene and count live voices with the culling on and off (`game-performance` for profiling).

### Adaptive / dynamic music
What: Music that changes with game state. Horizontal re-sequencing jumps between sections or tracks. Vertical layering plays stems in sync and fades layers in and out.
Apply: Horizontal: a map of state to track, a crossfade per transition, and, for musical joins, switching on the next bar. `boilerplate/audio-manager.ts` does the first two. It does not wait for a bar, play synced stems or layer intensity. Vertical: decode all stems to `AudioBuffer`s of equal length, `start()` them at the same context time with `loop` true, and ramp each gain over 1 to 2 s. Route them into `busInput('music')`. Godot: `AudioStreamSynchronized` for stems, `AudioStreamInteractive` for transitions. Unity: several `AudioSource`s started with `PlayScheduled` on an Audio Mixer.
Best on: combat and tension that rise in steps (layers); distinct places and bosses (re-sequencing). Stems cost download and memory, so skip layers on a small web build.
Check: toggle the state every second. No restart from bar one, no pile-up, no drift between stems.

### Sound priority / voice limiting
What: A cap on sounds playing at once, and a rule for which one gives way.
Apply: Cap voices (24 is this layer's starting value). At the cap drop the lowest priority, then the farthest, then the oldest, and drop the new sound if it is weaker. Add a cooldown per sound so 30 enemies dying in one tick play a few deaths, not 30. Fade a stolen voice for a few ms. Player hits, warnings and voice outrank footsteps and debris. Godot: `max_polyphony` per player cuts the oldest; priority is your code. Unity: `AudioSource.priority` 0 (highest) to 256, default limit 32 real voices; note its scale runs the other way from this layer.
Best on: any game with bursts: shooters, horde, idle games with many ticks. A puzzle game with a few sounds does not need it.
Check: spawn 100 hits at once. The warning cue is still heard and the meter does not clip.
