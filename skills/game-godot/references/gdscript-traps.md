# GDScript traps

Checked against Godot 4.8-stable, its migration page and its source, 2026-12-28. Each item is a change an assistant trained on older Godot gets wrong.

## Godot 3 to Godot 4

| Godot 3 habit | Godot 4 |
|---|---|
| `export var speed = 200`, `onready var label = $Label`, `tool` | `@export var speed = 200`, `@onready var label = $Label`, `@tool` |
| `yield(get_tree().create_timer(1), "timeout")` | `await get_tree().create_timer(1).timeout`. `yield` survives only as a reserved keyword |
| `button.connect("pressed", self, "_on_pressed")` | `button.pressed.connect(_on_pressed)`. The string form still exists but signal-name errors then show only at run time |
| Child `_ready()` also ran the parent's `_ready()` | Lifecycle overrides no longer call the parent. Call `super()` at the top of the override |
| Tween node | Removed; use Tweeners (`create_tween()`) |
| `File`, `Directory` | `FileAccess`, `DirAccess`; several methods are now static |
| `Spatial`, `KinematicBody`, `KinematicBody2D`, `Sprite`, `AnimatedSprite`, `SpatialMaterial` | `Node3D`, `CharacterBody3D`, `CharacterBody2D`, `Sprite2D`, `AnimatedSprite2D`, `StandardMaterial3D` |
| `TileMap` with layers | `TileMap` is deprecated. One `TileMapLayer` node per layer; the editor can extract layers from an old TileMap |
| Fixed random sequence without a seed | `randomize()` runs on project load. Seed explicitly for reproducible runs |
| Setter and getter syntax | Changed; the converter handles it only partly |
| `String` everywhere | `String` and `StringName` are distinct. `"a" == &"a"` is true but `is_same("a", &"a")` is false |

`godot --headless --path . --validate-conversion-3to4` lists what the converter would rename before you run `--convert-3to4`.

## Changes inside Godot 4

- **4.4**: FileAccess `store_*` methods return `bool` instead of nothing. `@export_file` stores `uid://` paths, so exported file arrays can mix `uid://` and `res://`. `.uid` files appear beside scripts and shaders.
- **4.5**: GDScript supports variadic functions (`func log_all(...args)`) and abstract classes and methods with `@abstract`.
- **4.6**: Jolt is the default physics engine for new 3D projects; existing projects keep their setting. New Windows projects default to Direct3D 12. `StreamPeerTCP` and `TCPServer` methods such as `poll` and `get_status` moved to the base classes `StreamPeerSocket` and `SocketServer`. AnimationPlayer's `current_animation`, `assigned_animation` and `autoplay` became `StringName`. Scenes stop writing `load_steps` and start writing node `unique_id`s.
- **4.7**: mouse and keyboard events use `InputEvent.DEVICE_ID_MOUSE` and `InputEvent.DEVICE_ID_KEYBOARD` as device IDs, not `0`, because some joypads use `0`. `Object.is_class()` takes a `StringName`.
- **4.8**, code that stops working:
  - `self.free()` is a parse error. Write `queue_free()`.
  - A script cannot extend its own inner class. Use `extends "res://other.gd"`.
  - `Image.compress()` and `compress_from_channels()` take `profile` where they took `astc_format`.
  - `Node3D._enter_world()` and `_exit_world()` are gone. Handle `NOTIFICATION_ENTER_WORLD` and `NOTIFICATION_EXIT_WORLD`.
  - `ClassDB.can_instantiate()` ignores `class_name` scripts. Use `ProjectSettings.get_global_class_list()`.
  - C# needs .NET 10.
- **4.8**, behaviour that changes in upgraded projects too:
  - Alt+Enter toggles fullscreen (also Ctrl+Cmd+F on macOS). Remove your own toggle and rebind `ui_toggle_fullscreen`, or turn `display/window/size/enable_toggle_fullscreen_shortcut` off.
  - MSDF font text draws about 6% smaller, because 4.7 drew it too large. Check HUD layouts; `gui/fonts/compatibility/msdf_legacy_scaling` restores the old size.
  - Gamepad gyro calibrates itself. Turn it off per pad with `Input.set_joy_motion_sensors_auto_calibration_enabled(id, false)`.
  - `@onready var x = $Node as Type` warns, because a wrong type gives `null` without an error. Write `@onready var x: Type = $Node`.
- **4.8**, defaults for new projects only: focus strategy Balloon, gamepad input ignored while the window has no focus, multi-bounce ambient occlusion on. The project manager writes them. A project an agent makes from an empty `project.godot` and runs headless keeps the old defaults, so write the settings you want.

## Rules that do not change between versions

- **Lifecycle order**: `_enter_tree()` runs parent first, then children; `_ready()` runs children first, then the parent. `queue_free()` deletes the node at the end of the current frame, with all its children.
- **Memory**: `RefCounted` and `Resource` free themselves when no longer referenced. A `Node` or plain `Object` stays until `free()` or `queue_free()`. Break reference cycles with `weakref()`; check a freed object with `is_instance_valid()`.
- **Processing**: `_physics_process()` runs at a fixed rate (60 per second by default); `_process()` runs once per rendered frame with a variable `delta`. Move physics bodies in `_physics_process()`. With physics interpolation on, call `reset_physics_interpolation()` after placing or teleporting a node, or it streaks.
- **Physics tick rate**: at very low rates, usually below 30 per second, physics can break down, and input lags. Godot also simulates at most `max_physics_steps_per_frame` ticks per rendered frame; past that, the game slows down.
- **Coordinates**: 3D is Y-up and right-handed, 1 unit is 1 metre. 2D has its origin top-left, Y pointing down, units in pixels. Angles are radians.
- **Naming**: snake_case for files, functions, variables and signals; PascalCase for `class_name`, node names and enums; CONSTANT_CASE for constants and enum members.
- **Tool scripts**: a `@tool` script runs in the editor. Freeing nodes from it, especially the script's owner, can crash the editor.
- **Input**: gameplay input goes in `_unhandled_input()`, so GUI controls see events first. Map keys to actions in the InputMap and read them with `Input.is_action_pressed()`.

## Traps that fail late or silently

Found in a Godot 4.7.2 project (checked 2026-12-03; the lambda, `get_meta` and mouse filter items on 2026-12-04). Headless probes on 4.8-stable gave the same result for `class_name`, ternary arrays, `queue_free()`, lambdas, `get_meta` and mouse filters (2026-12-28).

- **New `class_name`, then `--import`.** A script with a new `class_name` is unknown to other scripts until the global class cache is rebuilt. Run `godot --headless --path . --import` before tests or the game, or you get "Identifier not declared" parse errors.
- **Ternary arrays are untyped.** `[] if cond else ["a"]` is a plain `Array`. Assigning it to an `Array[String]` stops the function with a script error. Declare the typed variable first, then branch and append.
- **`get_tree().create_timer()` outlives the screen.** An `await` on it resumes after the node is freed. Wait on the node itself: `await create_tween().tween_interval(t).finished`. A tween made by a node dies with it, so the wait dies too.
- **`queue_free()` is not immediate.** The node stays in the tree until the frame ends. A node you create with the same name in the same frame is auto-renamed, so `get_node(name)` returns the dying one. Call `remove_child(node)` before `queue_free()`, or keep references in a dictionary and never look nodes up by name.
- **A lambda that captures a local keeps its connection after the node is freed.** Godot drops a connection when the node that owns a connected method is freed, and also a lambda that reads only the node's own members. A lambda that captures a local variable, such as a `Label` built in `_ready()`, stays connected. When a screen connects such a lambda to an autoload's signal and the screen closes, the next emit logs "Lambda capture at index 0 was freed" and then a script error on `Nil`. Connect a method to an autoload's signal from any node that can be freed. A test can check `signal.get_connections().size()` before creating the node and after `free()` (or one frame after `queue_free()`).
- **`get_meta(key, null)` still logs an error.** A default of `null` counts as no default, so a missing key logs "does not have any 'meta' values" and returns `null`. Check `has_meta(key)` first.
- **A full-screen `ColorRect` blocks every touch.** `ColorRect` and `PanelContainer` default to `MOUSE_FILTER_STOP`; `Label` defaults to `MOUSE_FILTER_IGNORE`. Set a dimming shade that must not block input to `MOUSE_FILTER_IGNORE`, or a drag on what lies under it never starts; a shade that takes taps itself stays `STOP` (`android.md`, Shades). In one game's `ScrollContainer`, setting the rows' controls to `MOUSE_FILTER_PASS`, except ranges and text fields, made a drag that starts on a panel scroll the list; connecting `child_entered_tree` sets it on rows added later. That was on 4.7.2. 4.8 gave `ScrollContainer` its own touch handling, so test the drag on a phone before you add this workaround.
- **A merge can bring back a `const`.** A file-wide merge may restore a constant you removed, which leaves a duplicate. Godot reports it only when that script loads, so tests that never load it pass. After a merge, grep each changed script for duplicate `const` names.
