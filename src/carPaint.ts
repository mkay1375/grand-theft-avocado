import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { paint, random } from "./art";
import { surface, texture } from "./render";

// A single mipmapped roughness (G) and metalness (B) map for the fleet.
// Flakes catch the sun at close range and average out in the distance.
const flakes = texture(
  paint(128, 128, (ctx) => {
    const rng = random(53);
    const pixels = ctx.createImageData(128, 128);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const flake = rng() ** 3;
      pixels.data.set([255, 226 - 66 * flake, 135 + 90 * flake, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
  }),
);
flakes.gammaSpace = false;

export function carPaint(hex: string, older: boolean) {
  // Use the prefiltered HDR environment for broad paint highlights. The
  // street probe has sharp reflections better suited to glass and mirrors.
  const m = surface("body paint", hex);
  m.metallic = older ? 0.31 : 0.5;
  m.roughness = older ? 0.53 : 0.44;
  m.environmentIntensity = 0.82;
  m.metallicTexture = flakes;
  m.useRoughnessFromMetallicTextureAlpha = false;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.clearCoat.isEnabled = true;
  m.clearCoat.roughness = older ? 0.3 : 0.19;
  m.clearCoat.intensity = older ? 0.45 : 0.64;
  return m;
}

// The untextured GLBs share geometry across instances. Project diagonally in
// body space once per mesh so flakes stay fixed on the roof, ends and doors.
export function paintUVs(mesh: Mesh) {
  if (mesh.isVerticesDataPresent("uv")) return;
  const p = mesh.getVerticesData("position")!;
  const uv = new Float32Array(mesh.getTotalVertices() * 2);
  for (let i = 0, j = 0; i < p.length; i += 3) {
    uv[j++] = (p[i] - p[i + 2]) * 3.5;
    uv[j++] = (p[i] + p[i + 2] - 2 * p[i + 1]) * 2;
  }
  mesh.setVerticesData("uv", uv);
}
