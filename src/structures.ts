import { near, terrain, type Road } from "./city";
import type { Span } from "./structureTypes";
import {
  distanceToSpan,
  replaced,
  spanHeight,
  spansNear,
  joinsSpan,
  wallLimits,
  trenchAt,
  trench,
  heightAt,
} from "./roadSurface";
import { roadsNear, streaming } from "./world";

export * from "./roadSurface";

// Street rendering and Rapier visit the panels of one span together.
// Keep only this span's neighbours and refresh when a new page arrives.
let last: Span | undefined,
  revision = -1,
  roads: Road[] = [];
function nearRoads(s: Span) {
  if (last !== s || revision !== streaming.revision) {
    last = s;
    revision = streaming.revision;
    roads = roadsNear(
      (s.x + s.u) / 2,
      (s.z + s.v) / 2,
      Math.max(Math.abs(s.u - s.x), Math.abs(s.v - s.z)) / 2 + 14,
    ).filter((r) => !replaced(r));
  }
  return roads;
}
// Leave a strip of pavement where a retained street crosses above a
// deep trench. At the ramp mouth, clip the surface street's overhang
// so the pavement cannot cover the entrance. The renderer, ray tests,
// dismounting and travel all use this same opening.
export function cutGround(x: number, z: number) {
  const s = trenchAt(x, z);
  if (!s) return false;
  if (terrain.height(x, z) - heightAt(s, x, z) < 3) return true;
  return !nearRoads(s).some((r) => near(x, z, r) <= r[4] * 0.5 + 0.5);
}
// A low approach may straddle a retained street. End the solid abutment
// above that street, keeping the guardrail on the upper carriageway.
export function panelLimits(s: Span, t: number, side: number) {
  const dx = s.u - s.x,
    dz = s.v - s.z,
    length = Math.hypot(dx, dz);
  const x = s.x + t * dx,
    z = s.z + t * dz;
  const y = spanHeight(s, t),
    floor = terrain.height(x, z);
  const { low, high } = wallLimits(s, y, floor);
  if (y + low > floor + 6 || y + high < floor - 5)
    return { low, high, covered: false };
  const u = x + (side * dz * s.w) / (2 * length),
    v = z - (side * dx * s.w) / (2 * length);
  // A crossing over a trench needs a continuous wall below the street
  // and no handrail protruding into any of the lanes above it.
  if (
    trench(s) &&
    floor - y > 2.4 &&
    nearRoads(s).some((r) => near(u, v, r) <= r[4] / 2 + 2.8)
  ) {
    const lip = terrain.height(u, v) - y;
    return { low, high: Math.max(1, Math.min(high, lip - 1.5)), covered: true };
  }
  // Include the extra horizontal reach of pitched stair rails. Allow
  // for the slope beneath the car's nose and tail at the crossing.
  const half = s.kind === "foot" ? 1.4 : 2.15;
  let base = low;
  for (const road of nearRoads(s)) {
    if (near(u, v, road) > half + 2.8) continue;
    const [a, b, c, d] = road;
    const ex = c - a,
      ez = d - b,
      run = Math.hypot(ex, ez);
    const skew = Math.abs(dx * ez - dz * ex) / (length * run);
    if (Math.abs((u - a) * ez - (v - b) * ex) / run > 1.55 + half * skew)
      continue;
    const q = Math.min(
      1,
      Math.max(0, ((u - a) * ex + (v - b) * ez) / (run * run)),
    );
    const level = terrain.height(a + q * ex, b + q * ez) - y;
    if (level < high + 1) base = Math.max(base, level + 2.85);
  }
  return { low: base, high, covered: false };
}
export function openSide(s: Span, t: number, side: number) {
  return joinsSpan(s, t, side) || panelLimits(s, t, side).low > 0;
}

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
        (p.name === "Steps" ||
          !(
            foot &&
            ((s.a && (p.a === s.a || p.b === s.a)) ||
              (s.b && (p.a === s.b || p.b === s.b)))
          )),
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
