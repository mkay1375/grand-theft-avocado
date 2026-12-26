import earcut, { flatten } from "earcut";
import type { Thing } from "./city";
import { storey } from "./art";

type XZ = [number, number];
export type Span = {
  x: number;
  y: number;
  z: number;
  a: number;
  width: number;
  module: number;
  panels: Panel[];
};
type RoofTriangle = [XZ, XZ, XZ];

// Test against the full oriented lot even if its centre is across the street
// or inside a courtyard. Keep the old centre cutoffs on procedural lots.
export function lotDistance(o: Thing, x: number, z: number) {
  const dx = x - o.x,
    dz = z - o.z;
  if (o.mapId === undefined && !o.footprint) return Math.hypot(dx, dz);
  const c = Math.cos(o.a),
    s = Math.sin(o.a);
  return Math.hypot(
    Math.max(0, Math.abs(c * dx - s * dz) - o.w / 2),
    Math.max(0, Math.abs(s * dx + c * dz) - o.d / 2),
  );
}

function outline(o: Thing) {
  const rings = o.footprint!;
  const { vertices, holes } = flatten(rings);
  const indices = earcut(vertices, holes);
  const points = rings.flat();
  const roof: RoofTriangle[] = [];
  for (let i = 0; i < indices.length; i += 3)
    roof.push([
      points[indices[i]],
      points[indices[i + 1]],
      points[indices[i + 2]],
    ]);

  // Keep the shop fascia at street scale, even on very tall blocks.
  const ground = Math.min(o.h, storey);
  const upper = o.h - ground;
  const floors = upper < 2.2 ? 0 : Math.round(upper / storey);
  const rise = floors ? upper / floors : 0;

  const sheets = new Map<number, Panel[]>();
  const spans: Span[] = [];
  let perimeter = 0;
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    // The outer ring is positive. Earcut accepts either winding on holes,
    // but the facade normals must always face into the courtyard.
    let reverse = false;
    if (i > 0) {
      let area = 0;
      for (let j = 0; j < ring.length; j++) {
        const [x, z] = ring[j],
          [u, v] = ring[(j + 1) % ring.length];
        area += x * v - u * z;
      }
      reverse = area > 0;
    }
    let [x, z] = ring[ring.length - 1];
    for (const [u, v] of ring) {
      const dx = x - u,
        dz = z - v;
      const length = Math.hypot(dx, dz);
      if (length > 0) {
        const a = Math.atan2(-dz, dx) + (reverse ? Math.PI : 0);
        const n = Math.max(1, Math.round(length / 15));
        const module = frontageWidth(o.style, length / n);
        let panels = sheets.get(module);
        if (!panels) {
          panels = project(o, { ground, floors, rise }, module);
          sheets.set(module, panels);
        }
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n;
          spans.push({
            x: u + dx * t,
            y: o.y,
            z: v + dz * t,
            a,
            width: length / n,
            module,
            panels,
          });
        }
        perimeter += length;
      }
      x = u;
      z = v;
    }
  }
  return {
    spans,
    roof,
    perimeter,
    ground,
    floors,
    rise,
    equipment: equipment(o, roof),
  };
}
type Outline = ReturnType<typeof outline>;
const cached = new WeakMap<Thing, Outline>();
export function plan(o: Thing) {
  let p = cached.get(o);
  if (!p) cached.set(o, (p = outline(o)));
  return p;
}

// The OBB centre may be outside the building. Choose an inscribed disc
// instead. Testing the inradius of each triangle is linear and conservative
// even on a very narrow wing or the far side of a light well.
type Pad = { x: number; z: number; radius: number };
function equipment(o: Thing, roof: RoofTriangle[]) {
  const pads: Pad[] = [];
  let area = 0;
  for (const [[ax, az], [bx, bz], [cx, cz]] of roof) {
    const a = Math.hypot(bx - cx, bz - cz),
      b = Math.hypot(cx - ax, cz - az),
      c = Math.hypot(ax - bx, az - bz),
      perimeter = a + b + c;
    const twiceArea = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    area += twiceArea / 2;
    const radius = twiceArea / perimeter;
    if (radius <= 1.37) continue;
    const x = (a * ax + b * bx + c * cx) / perimeter,
      z = (a * az + b * bz + c * cz) / perimeter;
    const i = pads.findIndex((p) => p.radius < radius);
    pads.splice(i < 0 ? pads.length : i, 0, { x, z, radius });
    if (pads.length > 3) pads.pop();
  }
  // Disc centres in different triangles guarantee independent clearance.
  const top = o.y + o.h;
  const stairs = pads[0]?.radius > 3.05;
  return pads
    .slice(0, Math.min(3, Math.ceil(area / 240)))
    .flatMap(({ x, z }, i) => {
      const fan = { x, z, a: o.a, y: top, room: false };
      if (i || !stairs) return [fan];
      return [
        { ...fan, room: true },
        { ...fan, y: top + 2.675 },
      ];
    });
}

// Reuse seven rows of the existing facade sheet. Crop at a pier on narrow
// returns so the last opening never wraps onto an adjacent wall.
export const atlasFloors = 7;
function frontageWidth(style: number, width: number) {
  if (width < 2.8) return 0;
  if (width >= 10) return 16;
  return style === 0 ? 5.25 : 8;
}

type Panel = {
  base: number;
  height: number;
  u: number;
  v: number;
  du: number;
  dv: number;
};

function project(
  o: Thing,
  p: { ground: number; floors: number; rise: number },
  width: number,
) {
  const rows = atlasFloors + 2;
  const panels: Panel[] = [];
  const blank = (base: number, height: number) =>
    panels.push({ base, height, u: 0.013, v: 0.011, du: 0, dv: 0 });
  if (!width) blank(0, o.h);
  else {
    // Residential entry behind a separately streamed shop or plaque.
    const full = width === 16;
    panels.push({
      base: 0,
      height: p.ground,
      u: full ? 0 : 0.33,
      v: (rows - 1) / rows,
      du: full ? 1 : 0.34,
      dv: 1 / rows,
    });
    if (!p.floors && o.h > p.ground) blank(p.ground, o.h - p.ground);
    for (let i = 0; i < p.floors; i += atlasFloors) {
      const n = Math.min(atlasFloors, p.floors - i);
      // Offset neighbouring blocks within the atlas for different lights.
      const start = Math.abs(o.mapId ?? 0) % (atlasFloors - n + 1);
      panels.push({
        base: p.ground + i * p.rise,
        height: n * p.rise,
        u: 0,
        v: start / rows,
        du: width / 16,
        dv: n / rows,
      });
    }
  }
  return panels;
}
