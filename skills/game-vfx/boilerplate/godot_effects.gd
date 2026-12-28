## Seeded, seekable particle bursts for Godot 4 (checked on 4.8).
##
## Contract: `burst_2d()` builds a node that does not run on its own clock.
## Add it to the tree, then call `seek(node, age_seconds)` with the age from the
## server event. Seeking twice to one age gives the same picture on one machine;
## do not expect the same pixels across GPUs. A GPU burst that played to t can
## differ from seek(t) by up to one 1/60 s step. Units: seconds, pixels, y down.
##
## Web exports use the Compatibility renderer: GPU particles work, but trails,
## sub-emitters and emit_particle() do not. This burst uses none of them.
## `GPUParticles3D` has the same use_fixed_seed, seed, speed_scale and
## request_particles_process (not captured here).
class_name VfxBurst
extends RefCounted

const EROSION := preload("erosion.gdshader")


static func is_compatibility() -> bool:
	return RenderingServer.get_current_rendering_method() == "gl_compatibility"


## A soft ellipse; taller than wide makes a spark that align_y points along
## its motion.
static func soft_dot(width := 32, height := 32) -> GradientTexture2D:
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.55, 1.0])
	gradient.colors = PackedColorArray([Color.WHITE, Color.WHITE, Color(1, 1, 1, 0)])
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	texture.width = width
	texture.height = height
	return texture


## Sparks in all directions. `colors` run from young to old.
## `additive` near 1 for light on dark ground, near 0 to read on snow.
static func burst_2d(
	effect_seed: int,
	amount := 40,
	lifetime := 0.6,
	colors := PackedColorArray([Color.WHITE, Color("ffe27a"), Color("ff8a2a"), Color("c0341c")]),
	additive := 0.8,
) -> GPUParticles2D:
	var process := ParticleProcessMaterial.new()
	process.particle_flag_disable_z = true
	process.particle_flag_align_y = true
	process.spread = 180.0
	process.initial_velocity_min = 60.0
	process.initial_velocity_max = 260.0
	process.damping_min = 250.0
	process.damping_max = 350.0
	process.gravity = Vector3(0, 260, 0)
	process.scale_min = 0.5
	process.scale_max = 1.0
	process.lifetime_randomness = 0.5
	var shrink := Curve.new()
	shrink.add_point(Vector2(0, 1))
	shrink.add_point(Vector2(1, 0.25))
	var shrink_texture := CurveTexture.new()
	shrink_texture.curve = shrink
	process.scale_curve = shrink_texture
	var ramp := Gradient.new()
	var offsets := PackedFloat32Array()
	for i in colors.size():
		offsets.append(float(i) / maxi(1, colors.size() - 1))
	ramp.offsets = offsets
	ramp.colors = colors
	var ramp_texture := GradientTexture1D.new()
	ramp_texture.gradient = ramp
	process.color_ramp = ramp_texture

	var material := ShaderMaterial.new()
	material.shader = EROSION
	material.set_shader_parameter("additive", additive)

	var node := GPUParticles2D.new()
	node.amount = amount
	node.lifetime = lifetime
	node.one_shot = true
	node.explosiveness = 1.0
	node.use_fixed_seed = true
	node.seed = effect_seed
	# Fixed steps, driven only by seek(): the frame rate cannot change it.
	node.speed_scale = 0.0
	node.fixed_fps = 60
	node.interpolate = false
	node.fract_delta = false
	node.process_material = process
	node.material = material
	node.texture = soft_dot(10, 28)
	node.visibility_rect = Rect2(-400, -400, 800, 800)
	return node


## Draws the burst at `age` seconds. Restarts with the same seed and simulates
## forward, so it also goes backwards. The cost grows with the age.
static func seek(node: Node2D, age: float) -> void:
	node.visible = age >= 0.0 and age < node.get("lifetime")
	if not node.visible:
		return
	node.call("restart", true)
	node.call("request_particles_process", age)


## The CPU copy, for a device where GPU particles misbehave. It takes the same
## `seek()`. Its random draws differ
## from the GPU's: same look, not the same particles.
static func cpu_fallback(node: GPUParticles2D) -> CPUParticles2D:
	var cpu := CPUParticles2D.new()
	cpu.convert_from_particles(node)
	cpu.use_fixed_seed = true
	cpu.seed = node.seed
	cpu.speed_scale = 0.0
	cpu.material = node.material
	return cpu
