// The view ray stays relative to the camera, including in the far districts.
vec3 ray = -viewDirectionW;
vec3 sun = skySun.xyz;
float day = skySun.w;
float twilight = skyBaked.w;
#ifdef ALBEDO
// Feather a different cloud bank over the sun baked into the southwest sky.
float cover = smoothstep(0.71, 0.94, dot(ray, skyBaked.xyz));
vec3 clouds = texture2D(albedoSampler, vAlbedoUV + vec2(0.72, 0.)).rgb;
surfaceAlbedo = mix(surfaceAlbedo, toLinearSpace(clouds) * vAlbedoInfos.y, cover);
#endif

float facing = dot(ray, sun);
float clearSky = 1. - smoothstep(0.35, 1.6, surfaceAlbedo.r);
vec3 midnight = vec3(0.009, 0.015, 0.032)
              + min(surfaceAlbedo, vec3(1.6)) * vec3(0.028, 0.034, 0.061);
vec3 sky = mix(midnight, surfaceAlbedo, day);

// Light the lower clouds amber on the sunward side, violet in the east at dusk.
float low = 1. - smoothstep(0., 0.63, ray.y);
float warm = low * smoothstep(-0.4, 1., facing);
vec3 sunset = sky * mix(vec3(0.72, 0.43, 0.8), vec3(1.4, 0.72, 0.34), warm)
            + vec3(0.76, 0.16, 0.05) * warm * smoothstep(-0.2, 0.05, sun.y);
sky = mix(sky, sunset, twilight);
sky = mix(skyHaze, sky, smoothstep(0., 0.14, ray.y));

// Stereographic projection avoids both a seam and a dense pole of stars.
// Scatter sub-cell points, fading them behind clouds and the northern ridges.
if (day < 1. && ray.y > 0.1) {
    vec2 grid = 95. * ray.xz / (1. + ray.y);
    vec3 hash = fract(floor(grid).xyx * vec3(0.1031, 0.11369, 0.13787));
    hash += dot(hash, hash.yzx + 19.19);
    vec3 star = fract((hash.xxy + hash.yzz) * hash.zyx);
    vec2 d = fract(grid) - (0.25 + 0.5 * star.xy);
    float spark = max(0., 1. - 38. * dot(d, d)) * smoothstep(0.96, 1., star.z);
    float high = smoothstep(0.1, 0.32, ray.y + 0.19 * min(0., ray.z));
    sky += vec3(0.7, 0.8, 1.) * spark * spark * high * clearSky * (1. - day);
}

// Squared chord distance gives the disc and halo without an inverse cosine.
float solarDistance = max(0., 2. - 2. * facing);
float lunarDistance = max(0., 2. + 2. * facing);
float sunlight = 8. * (1. - smoothstep(0.00012, 0.00021, solarDistance))
               + 0.012 / (0.002 + solarDistance);
float moonlight = 2.6 * (1. - smoothstep(0.00028, 0.00042, lunarDistance))
                + 0.00036 / (0.001 + lunarDistance);
vec3 sunColor = mix(vec3(1., 0.82, 0.58), vec3(1., 0.33, 0.09), twilight);
sky += smoothstep(0., 0.04, ray.y) * (0.36 + 0.64 * clearSky) * (
    sunColor * sunlight * smoothstep(-0.08, 0.04, sun.y)
    + vec3(0.67, 0.79, 1.) * moonlight * smoothstep(0., 0.12, -sun.y));
surfaceAlbedo = sky;
