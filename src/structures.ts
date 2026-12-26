import { near, terrain } from "./city";
import type { Span } from "./structureTypes";
import { distanceToSpan, replaced, spanHeight, spansNear } from "./roadSurface";
import { roadsNear } from "./world";

export * from "./roadSurface";

type Pier = { x: number; z: number; top: number; bottom: number; r: number };
export function piers(s: Span) {
  const result: Pier[] = [];
  if ((s.kind !== "bridge" && s.kind !== "foot") || s.name === "Steps")
    return result;
  const dx = s.u - s.x,
    dz = s.v - s.z,
    length = Math.hypot(dx, dz);
  const foot = s.kind === "foot",
    tabiat = s.name === "Tabiat Bridge",
    r = tabiat ? 1.3 : foot ? 0.34 : 0.65;
  // Tabiat's long deck is split into many short OSM links. Place the
  // four branching piers along the whole crossing, independent of splits.
  const count = Math.round(length / 29);
  const positions = tabiat
    ? [-1350, -1290, -1230, -1170]
        .map((x) => (x - s.x) / dx)
        .filter((t) => t >= 0 && t < 1)
    : foot
      ? [0.04, 0.96]
      : Array.from({ length: count }, (_, i) => (i + 0.5) / count);
  for (const t of positions) {
    const cx = s.x + t * dx,
      cz = s.z + t * dz,
      top = spanHeight(s, t);
    const streets = roadsNear(cx, cz, 16).filter((road) => !replaced(road));
    const crossing = spansNear(cx, cz, 16).filter(
      (p) =>
        p !== s &&
        p.kind !== "tunnel" &&
        !(foot && s.a && (p.a === s.a || p.b === s.a)) &&
        !(foot && s.b && (p.a === s.b || p.b === s.b)),
    );
    // Look for clear space in the median or on a shoulder. Never drop a
    // pillar onto an active lane, including on an intermediate flyover.
    for (const offset of foot
      ? [0]
      : [0, s.w * 0.38, -s.w * 0.38, s.w * 0.65, -s.w * 0.65]) {
      const x = cx + (offset * dz) / length,
        z = cz - (offset * dx) / length;
      const bottom = terrain.height(x, z) - 0.6;
      if (
        top - bottom < 3 ||
        streets.some((p) => near(x, z, p) < p[4] / 2 + r + 0.25) ||
        crossing.some((p) => distanceToSpan(p, x, z) < p.w / 2 + r)
      )
        continue;
      result.push({ x, z, top, bottom, r });
      break;
    }
  }
  return result;
}
