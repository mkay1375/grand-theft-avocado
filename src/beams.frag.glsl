// The existing road PBR pass supplies both the draped surface and its normals.
float streetLamp(vec4 lamp, vec3 point, vec3 normal) {
    vec3 incoming = lamp.xyz - point;
    float r2 = max(dot(incoming, incoming), 1.0);
    vec3 dir = incoming * inversesqrt(r2);
    float cone = smoothstep(0.52, 0.99, dir.y);
    return lamp.w * cone * max(dot(dir, normal), 0.0) * (80.0 / r2);
}

vec3 roadLighting(vec3 point, vec3 normal) {
    float warm = streetLamp(lampA, point, normal) + streetLamp(lampB, point, normal);
    vec3 light = vec3(1.7, 0.95, 0.38) * warm;
    vec3 delta = point - beamSource.xyz;
    float forward = dot(delta.xz, beamAim.xy);
    if (beamAim.w > 0.0 && forward > 0.0 && forward < 36.0) {
        // Two dipped beams spread from opposite bumper corners.
        float side = dot(delta.xz, vec2(-beamAim.y, beamAim.x));
        vec2 lateral = (side + vec2(-0.64, 0.64)) / (0.32 + 0.31 * forward);
        vec2 cones = max(1.0 - lateral * lateral, 0.0);
        float rise = delta.y - beamAim.z * forward;
        float height = rise / (0.55 + 0.14 * forward);
        float vertical = max(1.0 - height * height, 0.0);
        float range = 1.0 - smoothstep(4.0, 36.0, forward);
        float incidence = clamp(0.78 - dot(normal.xz, beamAim.xy), 0.0, 1.0);
        light += vec3(1.35, 1.43, 1.52) * dot(cones, cones) * vertical * range * incidence;
    }
    return light;
}
