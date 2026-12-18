precision highp float;
uniform sampler2D noiseMap;
uniform float age;
varying vec2 corner;
varying float kind, seed, opacity;

void main() {
    float r = dot(corner, corner);
    if (r >= 1.) discard;
    vec3 color;
    float alpha = opacity;
    if (kind < 0.5) {
        color = vec3(1., 0.52, 0.06);
        alpha *= (1. - r) * (1. - r);
    } else if (kind < 1.5) {
        // Advect several scales of noise through each expanding billow.
        vec2 p = (corner - vec2(0., age * 0.55)) * 0.032 + seed;
        float n = texture2D(noiseMap, p).r * 0.48
                + texture2D(noiseMap, p * 2.2 + age * 0.04).r * 0.28
                + texture2D(noiseMap, p * 5.1).r * 0.16
                + texture2D(noiseMap, p * 12.).r * 0.08;
        float density = n + 0.32 - r;
        alpha *= smoothstep(0., 0.55, density) * (1. - smoothstep(0.55, 1., r));
        float heat = density + (n - 0.5) * 0.95 + seed * 0.22 + 0.32 - age * 1.85;
        vec3 smoke = mix(vec3(0.09, 0.08, 0.08), vec3(0.53, 0.51, 0.49), n * n + 0.18 * corner.y);
        vec3 flame = mix(vec3(0.85, 0.09, 0.01), vec3(1., 0.58, 0.035), smoothstep(0.25, 0.76, heat));
        flame = mix(flame, vec3(1., 0.99, 0.84), smoothstep(0.78, 1.26, heat));
        color = mix(smoke, flame, smoothstep(0.08, 0.4, heat));
    } else if (kind < 2.5) {
        color = vec3(1., 0.86, 0.54);
        alpha *= (1. - r) * (1. - r);
    } else {
        color = vec3(1., 0.49 + 0.4 * opacity, 0.14);
        alpha *= (1. - r) * (0.68 + 0.65 * corner.y);
    }
#ifdef LINEAR_OUTPUT
    color = pow(color, vec3(2.2)) * (1. + 1.3 * smoothstep(0.6, 1., color.r));
#endif
    gl_FragColor = vec4(color, alpha);
}
