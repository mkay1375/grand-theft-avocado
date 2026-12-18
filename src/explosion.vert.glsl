precision highp float;
attribute vec3 position;
attribute vec2 uv, uv2;
uniform mat4 worldView, projection;
uniform vec2 slope;
uniform float age;
varying vec2 corner;
varying float kind, seed, opacity;

void main() {
    corner = uv;
    kind = uv2.x;
    seed = uv2.y;
    vec3 center = vec3(0., 1., 0.);
    vec2 offset = vec2(0.);
    float glow = 0.;
    if (kind < 0.5) {
        // Lay the light spill along the road's tangent plane.
        center.xz = uv * 6.;
        center.y = 0.06 + dot(center.xz, slope);
        opacity = 0.75 * exp(-6. * age);
    } else if (kind < 1.5) {
        // The initial impulse dies away while hot smoke continues to rise.
        float spread = 1. - exp(-10. * age);
        center += position * (0.25 + 2.05 * spread);
        center.y += age * (1.3 + seed);
        center.x += age * age * 0.28;
        offset = uv * (0.56 + spread * (1.05 + seed * 0.65) + age * 0.5);
        opacity = 1. - smoothstep(0.38, 1.5 + 0.9 * seed, age);
    } else if (kind < 2.5) {
        center.y = 1.65;
        offset = uv * vec2(4.4, 2.25);
        glow = 2.2;
        opacity = 0.64 * exp(-9. * age);
    } else {
        // Project velocity onto the screen so streaks follow their arcs.
        float drag = exp(-1.9 * age);
        center += position * ((1. - drag) / 1.9);
        center.y -= 5. * age * age;
        vec3 velocity = position * drag - vec3(0., 10. * age, 0.);
        vec2 trail = (mat3(worldView) * velocity).xy;
        vec2 across = vec2(-trail.y, trail.x) / max(0.01, length(trail));
        offset = uv.x * across * (0.012 + 0.012 * seed) + uv.y * trail * 0.032;
        opacity = 1. - smoothstep(0.18, 0.45 + seed * 0.65, age);
    }
    vec4 eye = worldView * vec4(center, 1.);
    eye.xy += offset * step(0.001, opacity);
    eye.z += min(glow, max(0., -eye.z * 0.4));
    gl_Position = projection * eye;
}
