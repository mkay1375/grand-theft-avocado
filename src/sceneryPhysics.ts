import { footingDepth } from "./footprintClearance";
import R from "@dimforge/rapier3d-compat";
import earcut, { flatten } from "earcut";
import type { Thing } from "./city";

// A mapped lot may extend into the simulation from a neighbouring block.
// Keep the original centre-based window for the small generated lots.
export function inPhysicsRange(lot: Thing, x: number, z: number) {
  const dx = Math.abs(lot.x - x) - 148,
    dz = Math.abs(lot.z - z) - 148;
  if (dx <= 0 && dz <= 0) return true;
  if (lot.mapId === undefined && !lot.footprint) return false;
  const c = Math.abs(Math.cos(lot.a)),
    s = Math.abs(Math.sin(lot.a));
  return 2 * dx <= lot.w * c + lot.d * s && 2 * dz <= lot.w * s + lot.d * c;
}

// Earcut's positive X/Z triangles face down in 3D. The first three
// vertices are the base, followed by the same three on the roof.
// prettier-ignore
const prismFaces = new Uint32Array([
  0, 1, 2, 3, 5, 4,
  0, 3, 1, 1, 3, 4,
  1, 4, 2, 2, 4, 5,
  2, 5, 0, 0, 5, 3,
]);

export function sceneryCollider(lot: Thing, foundationDepth: number) {
  const depth =
    lot.kind === "building" ? footingDepth(lot, foundationDepth) : 0;
  const h = (lot.h + depth) / 2,
    y = lot.y + (lot.h - depth) / 2;
  if (lot.footprint) {
    const { vertices, holes } = flatten(lot.footprint);
    const triangles = earcut(vertices, holes);
    const prisms: R.ConvexPolyhedron[] = [];
    for (let i = 0; i < triangles.length; i += 3) {
      // Keep coordinates local to retain precision far from the origin.
      const p = new Float32Array(18);
      for (let j = 0; j < 3; j++) {
        const k = 2 * triangles[i + j];
        p[j * 3] = p[j * 3 + 9] = vertices[k] - lot.x;
        p[j * 3 + 1] = -h;
        p[j * 3 + 10] = h;
        p[j * 3 + 2] = p[j * 3 + 11] = vertices[k + 1] - lot.z;
      }
      // Collinear points can collapse to a line after conversion to f32.
      if ((p[3] - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (p[5] - p[2]) <= 1e-6)
        continue;
      prisms.push(new R.ConvexPolyhedron(p, prismFaces));
    }
    // One handle means one collision event, damage target and removal,
    // including when a bumper straddles several neighbouring prisms.
    if (prisms.length)
      return R.ColliderDesc.compound(
        prisms,
        prisms.map(() => ({ x: 0, y: 0, z: 0 })),
        prisms.map(() => ({ x: 0, y: 0, z: 0, w: 1 })),
        R.CompoundFlags.FIX_INTERNAL_EDGES,
      ).setTranslation(lot.x, y, lot.z);
  }
  return R.ColliderDesc.cuboid(lot.w / 2, h, lot.d / 2)
    .setTranslation(lot.x, y, lot.z)
    .setRotation({
      x: 0,
      y: Math.sin(lot.a / 2),
      z: 0,
      w: Math.cos(lot.a / 2),
    });
}
