// A flat sprite that takes light and casts a shadow: alpha scissor, a plane
// that turns about the vertical axis only, a normal map (OpenGL, y up, as
// normals.ts writes it) and one frame of an atlas. For a QuadMesh.
// Contract: frame_uv is offset.xy and size.zw in UV units, origin top left.
// For HD art change both filter_nearest to filter_linear_mipmap.
// Checked in a window capture on Godot 4.8, Forward+ renderer.
shader_type spatial;
render_mode cull_disabled, specular_disabled;

uniform sampler2D albedo : source_color, filter_nearest;
uniform sampler2D normal_map : hint_normal, filter_nearest;
uniform vec4 frame_uv = vec4(0.0, 0.0, 1.0, 1.0);
uniform bool mirrored = false;
uniform float normal_depth = 1.0;
// Share of its own colour the figure keeps in shadow. Starting value.
uniform float self_light : hint_range(0.0, 1.0) = 0.1;

void vertex() {
	// The main camera, also in the shadow pass, so the shadow matches what is seen.
	vec3 right = MAIN_CAM_INV_VIEW_MATRIX[0].xyz;
	right = normalize(vec3(right.x, 0.0, right.z));
	vec3 up = vec3(0.0, 1.0, 0.0);
	mat4 turned = mat4(
		vec4(right * length(MODEL_MATRIX[0].xyz), 0.0),
		vec4(up * length(MODEL_MATRIX[1].xyz), 0.0),
		vec4(cross(right, up) * length(MODEL_MATRIX[2].xyz), 0.0),
		MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = VIEW_MATRIX * turned;
	MODELVIEW_NORMAL_MATRIX = mat3(MODELVIEW_MATRIX);
}

void fragment() {
	vec2 local = vec2(mirrored ? 1.0 - UV.x : UV.x, UV.y);
	vec2 uv = frame_uv.xy + local * frame_uv.zw;
	vec4 color = texture(albedo, uv);
	ALBEDO = color.rgb;
	ALPHA = color.a;
	ALPHA_SCISSOR_THRESHOLD = 0.5;
	ROUGHNESS = 1.0;
	EMISSION = color.rgb * self_light;
	vec3 bump = texture(normal_map, uv).rgb;
	if (mirrored) {
		bump.r = 1.0 - bump.r;
	}
	NORMAL_MAP = bump;
	NORMAL_MAP_DEPTH = normal_depth;
}
