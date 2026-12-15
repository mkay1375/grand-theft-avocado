import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
export function smoothstep(v: number, lo: number, hi: number) {
  const f = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return f * f * (3 - 2 * f);
}
// Per-mesh coverage keeps materials shared between actors. Babylon uses
// the same visibility for dithered soft shadows during the transition.
export function actorFade(body: TransformNode) {
  const meshes = body.getChildMeshes();
  let current = 1;
  return (amount: number) => {
    if (amount === current) return;
    for (const m of meshes) m.visibility = amount;
    current = amount;
  };
}
