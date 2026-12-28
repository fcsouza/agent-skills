# Builds a SpriteFrames resource and an AnimatedSprite2D scene from an anim.json
# written for this contract: frame time = ticks at speed 60, loops, the foot
# pivot as offset, nearest filter for pixel style. Events and mirrored clips go
# into metadata. Tested with Godot 4.8 headless.
#
# Put the anim.json and its frame folders (<name>/<clip>/<nn>.png) in the
# project, then, from the project folder:
#   godot --headless --import
#   godot --headless --script res://godot_sprite_import.gd -- res://art/hero.anim.json
# It writes <name>.frames.tres and <name>.tscn next to the anim.json.
#
# In the game, the node's position is the foot:
#   var sprite: AnimatedSprite2D = preload("res://art/hero.tscn").instantiate()
#   var mirrors: Dictionary = sprite.sprite_frames.get_meta("mirrors")
#   sprite.scale.x = -1.0 if mirrors.has("run_w") else 1.0   # turns around the foot
#   sprite.play(mirrors.get("run_w", "run_w"))
#   sprite.frame_changed.connect(func():
#       for event in sprite.sprite_frames.get_meta("events").get(sprite.animation, []):
#           if event.frame == sprite.frame: print(event.name))  # sound and effects only
# `flip_h` turns around the middle of the frame, not the foot: use scale.x.
extends SceneTree


func _init() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() < 1:
		_stop("usage: godot --headless --script godot_sprite_import.gd -- res://path/name.anim.json")
		return
	var path: String = args[0]
	var file: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not file is Dictionary or file.get("version") != 1.0 or file.get("tickHz") != 60.0:
		_stop("%s: not a version 1 anim.json with tickHz 60" % path)
		return

	# Names become paths: check them all before one is built.
	var unsafe := _unsafe_name(file)
	if unsafe != "":
		_stop("%s: '%s' is not safe as a file name" % [path, unsafe])
		return

	var folder := path.get_base_dir()
	var sprite_frames := SpriteFrames.new()
	sprite_frames.remove_animation("default")
	var events := {}
	var mirrors := {}
	for clip_name: String in file.clips:
		var clip: Dictionary = file.clips[clip_name]
		if clip.has("mirrorOf"):
			mirrors[clip_name] = clip.mirrorOf
			continue
		if clip.frames.size() != clip.ticks.size():
			_stop("%s: %s has %d frames and %d ticks" % [path, clip_name, clip.frames.size(), clip.ticks.size()])
			return
		sprite_frames.add_animation(clip_name)
		sprite_frames.set_animation_speed(clip_name, 60.0)
		# 4.8 has set_animation_loop_mode (0 none, 1 linear); older 4.x set_animation_loop.
		if sprite_frames.has_method("set_animation_loop_mode"):
			sprite_frames.call("set_animation_loop_mode", clip_name, 1 if clip.loop else 0)
		else:
			sprite_frames.call("set_animation_loop", clip_name, clip.loop)
		for i in clip.frames.size():
			var texture_path := folder.path_join(clip.frames[i] + ".png")
			if not ResourceLoader.exists(texture_path):
				_stop("missing or not imported: %s (run godot --headless --import)" % texture_path)
				return
			sprite_frames.add_frame(clip_name, load(texture_path), float(clip.ticks[i]))
		events[clip_name] = clip.get("events", []).map(
			func(e: Dictionary) -> Dictionary: return {"frame": int(e.frame), "name": e.name}
		)
	sprite_frames.set_meta("events", events)
	sprite_frames.set_meta("mirrors", mirrors)

	var resource_path := folder.path_join("%s.frames.tres" % file.name)
	var scene_path := folder.path_join("%s.tscn" % file.name)
	var directory := DirAccess.open(folder)
	for target: String in [resource_path, scene_path]:
		if directory.is_link(target.get_file()):
			_stop("refused: %s is a symlink" % target)
			return
	var saved := ResourceSaver.save(sprite_frames, resource_path)
	if saved != OK:
		_stop("could not save %s: %s" % [resource_path, error_string(saved)])
		return

	var sprite := AnimatedSprite2D.new()
	sprite.name = file.name
	sprite.sprite_frames = load(resource_path)
	sprite.centered = false
	sprite.offset = -Vector2(file.pivot.x, file.pivot.y)
	sprite.texture_filter = (
		CanvasItem.TEXTURE_FILTER_NEAREST if file.style == "pixel" else CanvasItem.TEXTURE_FILTER_LINEAR
	)
	sprite.animation = sprite.sprite_frames.get_animation_names()[0]
	var scene := PackedScene.new()
	scene.pack(sprite)
	saved = ResourceSaver.save(scene, scene_path)
	sprite.free()
	if saved != OK:
		_stop("could not save %s: %s" % [scene_path, error_string(saved)])
		return
	print(JSON.stringify({"frames": resource_path, "scene": scene_path}))
	quit()


# The same rule as isSafeName in anim-types.ts. Returns the first name that breaks it.
func _unsafe_name(file: Dictionary) -> String:
	var step := RegEx.create_from_string("^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\\z")
	var names: Array = [str(file.get("name", ""))]
	for clip_name: String in file.clips:
		names.append(clip_name)
		for frame: String in file.clips[clip_name].get("frames", []):
			var steps := frame.split("/")
			if steps.size() > 6:
				return frame
			names.append_array(steps)
	for candidate: String in names:
		if step.search(candidate) == null:
			return candidate
	return ""


func _stop(message: String) -> void:
	printerr(message)
	quit(1)
