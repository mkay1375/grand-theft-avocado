import * as T from "three";

// Use the same coverage for every layer of an actor, including its shadow
// pass. Ordinary alpha blending would show the tires through the bodywork.
export function actorFade(body: T.Group) {
  const coverage = new T.Uniform(1);
  const depth = new T.MeshDepthMaterial();
  const parts: {
    mesh: T.Mesh;
    original: T.Material;
    fading: T.Material;
    shadow?: T.Material;
  }[] = [];
  const dither: T.Material["onBeforeCompile"] = (shader) => {
    shader.uniforms.spawnCoverage = coverage;
    shader.fragmentShader =
      "uniform float spawnCoverage;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
         float noise = fract(52.982 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
         if (noise >= spawnCoverage) discard;`,
      );
  };
  depth.onBeforeCompile = dither;
  // Bounded by the actor pool. Recycle the variants across respawns and
  // restore the shared, unmodified model materials when fully visible.
  const variants = new Map<T.Material, T.Material>();
  body.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const original: T.Material = mesh.material;
    let fading = variants.get(original);
    if (!fading) {
      fading = original.clone();
      fading.onBeforeCompile = dither;
      variants.set(original, fading);
    }
    parts.push({ mesh, original, fading, shadow: mesh.customDepthMaterial });
  });
  return (amount: number) => {
    const wasFading = coverage.value < 1;
    const isFading = amount < 1;
    coverage.value = amount;
    if (wasFading === isFading) return;
    for (const { mesh, original, fading, shadow } of parts) {
      mesh.material = isFading ? fading : original;
      mesh.customDepthMaterial = isFading ? depth : shadow;
    }
  };
}
