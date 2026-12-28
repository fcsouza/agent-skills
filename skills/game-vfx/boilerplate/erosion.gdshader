// Premultiplied, eroding sprite for Godot 4 (checked on 4.8, Compatibility and
// Forward+). additive 1 only adds light, 0 covers, one material does both.
// On GPUParticles2D / CPUParticles2D the shape erodes over each particle's
// life; on any other CanvasItem set from_particle to false and tween progress.
shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;

uniform bool from_particle = true;
uniform float progress : hint_range(0.0, 1.0) = 0.0;
uniform float additive : hint_range(0.0, 1.0) = 0.8;
uniform float noise_scale = 3.0;

varying float life;
varying vec4 tint;
varying float offset;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void vertex() {
	// A particle's custom y is its age as a share of its lifetime.
	life = from_particle ? INSTANCE_CUSTOM.y : progress;
	offset = from_particle ? float(INSTANCE_ID) * 7.31 : 0.0;
	tint = COLOR;
}

void fragment() {
	vec4 c = texture(TEXTURE, UV) * tint;
	float t = max(0.0, life * 1.3 - 0.3);
	float n = noise(UV * noise_scale + vec2(offset));
	float a = c.a * smoothstep(t, t + 0.12, n * 0.88 + 0.12 * (1.0 - t));
	COLOR = vec4(c.rgb * a, a * (1.0 - additive));
}
