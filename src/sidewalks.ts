import type { Road, Thing } from "./city";
import { touchesFootprint } from "./footprintClearance";

type Point = { x: number; z: number };
export type Sidewalk = Point & { dx: number; dz: number; length: number };

export function along(path: Sidewalk, p: Point) {
  const d = (p.x - path.x) * path.dx + (p.z - path.z) * path.dz;
  return Math.max(0, Math.min(d, path.length));
}

export function point(path: Sidewalk, distance: number) {
  return { x: path.x + distance * path.dx, z: path.z + distance * path.dz };
}

// Cut both pavements into unobstructed runs. A street junction can cover a
// sidewalk even where the road graph has no shared node (e.g. dual carriageways).
export function sidewalks(
  roads: Road[],
  overhang: number,
  scenery: Thing[],
  center: Point,
  radius: number,
) {
  type Obstacle = Point & {
    w: number;
    d: number;
    s: number;
    c: number;
    footprint?: Thing["footprint"];
  };
  const cells = new Map<number, Obstacle[]>();
  const cell = (x: number) => Math.floor(x / 20);
  const key = (i: number, j: number) => i * 10000 + j;
  // With samples at most 0.6 m apart, 0.8 m of clearance leaves at least
  // 0.5 m along the entire run for the 0.3 m capsule and collision drift.
  const clearance = 0.8;
  function block(
    x: number,
    z: number,
    w: number,
    d: number,
    a: number,
    footprint?: Thing["footprint"],
  ) {
    const s = Math.sin(a),
      c = Math.cos(a);
    w = w / 2 + clearance;
    d = d / 2 + clearance;
    const rx = Math.abs(c) * w + Math.abs(s) * d,
      rz = Math.abs(s) * w + Math.abs(c) * d,
      box = { x, z, w, d, s, c, footprint };
    for (let i = cell(x - rx); i <= cell(x + rx); i++)
      for (let j = cell(z - rz); j <= cell(z + rz); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k)!.push(box);
      }
  }
  for (const [x, z, u, v, w] of roads)
    block(
      (x + u) / 2,
      (z + v) / 2,
      w,
      Math.hypot(u - x, v - z) + 2 * w * overhang,
      Math.atan2(u - x, v - z),
    );
  for (const o of scenery)
    if (o.hp > 0) block(o.x, o.z, o.w, o.d, o.a, o.footprint);

  function clear(x: number, z: number) {
    // Long segments can extend beyond the local obstacle index.
    if (Math.abs(x - center.x) > radius || Math.abs(z - center.z) > radius)
      return false;
    const boxes = cells.get(key(cell(x), cell(z)));
    if (boxes)
      for (const b of boxes) {
        const dx = x - b.x,
          dz = z - b.z;
        if (
          Math.abs(dx * b.c - dz * b.s) < b.w &&
          Math.abs(dx * b.s + dz * b.c) < b.d &&
          (!b.footprint || touchesFootprint(b.footprint, x, z, clearance))
        )
          return false;
      }
    return true;
  }
  const paths: Sidewalk[] = [];
  for (const [x, z, u, v, w] of roads) {
    const length = Math.hypot(u - x, v - z);
    if (length < 9) continue;
    const dx = (u - x) / length,
      dz = (v - z) / length;
    const steps = Math.ceil(length / 0.6),
      stride = length / steps;
    for (const side of [-1, 1]) {
      const offset = side * (w / 2 + 1.1),
        X = x + dz * offset,
        Z = z - dx * offset;
      let start = 0;
      for (let i = 0; i <= steps + 1; i++) {
        if (i <= steps && clear(X + i * stride * dx, Z + i * stride * dz))
          continue;
        const span = (i - start - 1) * stride;
        if (span >= 9)
          paths.push({
            x: X + start * stride * dx,
            z: Z + start * stride * dz,
            dx,
            dz,
            length: span,
          });
        start = i + 1;
      }
    }
  }
  return paths;
}
