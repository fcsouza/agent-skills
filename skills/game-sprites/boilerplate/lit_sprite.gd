## One lit, shadow-casting sprite actor. Put lit_sprite.gdshader beside it.
## The node's position is the foot contact point. `pivot` and frame rectangles
## are atlas pixels, origin top left, as in anim-types.ts. The scene needs a
## light with shadows on and a floor. Checked on Godot 4.8.
class_name LitSprite
extends MeshInstance3D

@export var albedo: Texture2D
@export var normal_map: Texture2D
@export var frame_size := Vector2i(96, 128)
@export var pivot := Vector2(48, 127)
@export var units_per_pixel := 1.0 / 64.0
## Downward camera angle in radians: the plane is stretched by 1/cos so the art keeps its height.
@export var camera_pitch := 0.0


func _ready() -> void:
	var quad := QuadMesh.new()
	quad.size = Vector2(frame_size) * units_per_pixel
	var material := ShaderMaterial.new()
	material.shader = load(get_script().resource_path.get_base_dir().path_join("lit_sprite.gdshader"))
	material.set_shader_parameter("albedo", albedo)
	material.set_shader_parameter("normal_map", normal_map)
	quad.material = material
	mesh = quad
	scale.y = 1.0 / cos(camera_pitch)
	set_frame(Vector2i.ZERO)


## `at` is the frame's top left corner in the atlas.
func set_frame(at: Vector2i, mirrored := false) -> void:
	var atlas := albedo.get_size()
	var material := (mesh as QuadMesh).material as ShaderMaterial
	material.set_shader_parameter("frame_uv", Vector4(at.x / atlas.x, at.y / atlas.y, frame_size.x / atlas.x, frame_size.y / atlas.y))
	material.set_shader_parameter("mirrored", mirrored)
	# Keep the pivot at the node's origin, also when flipped.
	var pivot_x := frame_size.x - pivot.x if mirrored else pivot.x
	(mesh as QuadMesh).center_offset = Vector3(frame_size.x / 2.0 - pivot_x, pivot.y - frame_size.y / 2.0, 0.0) * units_per_pixel
	# The shader turns the plane, so the flat mesh box would cull it, and its shadow, at a screen edge.
	var reach := (frame_size.x / 2.0 + absf(frame_size.x / 2.0 - pivot_x)) * units_per_pixel
	custom_aabb = AABB(Vector3(-reach, (pivot.y - frame_size.y) * units_per_pixel, -reach), Vector3(2.0 * reach, frame_size.y * units_per_pixel, 2.0 * reach))
