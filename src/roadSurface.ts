import { clamp, spans, terrain } from "./city";
import { replacements, type Span } from "./structureTypes";

export { spans };
export const replaced = replacements(spans);
const cells = new Map<number, Span[]>(),
  junctions = new Map<number, Span[]>();
const cell = (x: number) => Math.floor(x / 48);
function append(map: Map<number, Span[]>, key: number, s: Span) {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(s);
}
const empty: Span[] = [];
for (const s of spans) {
  // Include both verges, even where the centreline is in another cell.
  const margin = s.w / 2 + 3;
  for (
    let i = cell(Math.min(s.x, s.u) - margin);
    i <= cell(Math.max(s.x, s.u) + margin);
    i++
  )
    for (
      let j = cell(Math.min(s.z, s.v) - margin);
      j <= cell(Math.max(s.z, s.v) + margin);
      j++
    )
      append(cells, i * 10000 + j, s);
  if (s.a) append(junctions, s.a, s);
  if (s.b) append(junctions, s.b, s);
}
const local = (x: number, z: number) =>
  cells.get(cell(x) * 10000 + cell(z)) ?? empty;
export function spansNear(x: number, z: number, r: number) {
  const result = new Set<Span>();
  for (let i = cell(x - r); i <= cell(x + r); i++)
    for (let j = cell(z - r); j <= cell(z + r); j++)
      for (const s of cells.get(i * 10000 + j) ?? empty) {
        if (
          Math.max(s.x, s.u) >= x - r &&
          Math.min(s.x, s.u) <= x + r &&
          Math.max(s.z, s.v) >= z - r &&
          Math.min(s.z, s.v) <= z + r
        )
          result.add(s);
      }
  return Array.from(result);
}

function fraction(s: Span, x: number, z: number) {
  const dx = s.u - s.x,
    dz = s.v - s.z;
  return ((x - s.x) * dx + (z - s.z) * dz) / (dx * dx + dz * dz);
}
function lateral(s: Span, x: number, z: number) {
  const dx = s.u - s.x,
    dz = s.v - s.z;
  return ((x - s.x) * dz - (z - s.z) * dx) / Math.hypot(dx, dz);
}
export function distanceToSpan(s: Span, x: number, z: number) {
  const t = clamp(fraction(s, x, z), 0, 1);
  return Math.hypot(x - s.x - (s.u - s.x) * t, z - s.z - (s.v - s.z) * t);
}

// Use the same road profile for the pavement, car, wheel contacts and camera.
// Across a ramp mouth the original ground can slope sideways. Fade that
// crossfall out along the approach so the raised deck is level side to side.
export function spanHeight(s: Span, t: number, side = 0) {
  const h0 = terrain.height(s.x, s.z) + s.y0,
    h1 = terrain.height(s.u, s.v) + s.y1;
  const dx = s.u - s.x,
    dz = s.v - s.z,
    length = Math.hypot(dx, dz);
  const y = h0 + (h1 - h0) * t;
  const fade = !s.a ? 1 - t : !s.b ? t : 0;
  if (!fade || s.kind === "foot") return y;
  const x = s.x + t * dx + (side * dz) / length,
    z = s.z + t * dz - (side * dx) / length;
  const reference = terrain.height(x, z) + s.y0 + (s.y1 - s.y0) * t;
  return y + fade * fade * (reference - y);
}
export function heightAt(s: Span, x: number, z: number) {
  return spanHeight(s, clamp(fraction(s, x, z), 0, 1), lateral(s, x, z));
}
export const trench = (s: Span) => s.kind === "ramp" && (s.y0 < 0 || s.y1 < 0);
// Follow below-grade joins until the bore resurfaces. Using its name
// would conflate separate directions or tunnels with no name.
const bores = new Map<Span, Span>();
for (const root of spans) {
  if (root.kind !== "tunnel" || bores.has(root)) continue;
  const connected = new Set([root]);
  for (const s of connected) {
    bores.set(s, root);
    for (const id of [s.a, s.b])
      for (const p of junctions.get(id) ?? empty)
        if (p.kind === "tunnel" || trench(p)) connected.add(p);
  }
}
export function sameBore(a: Span, b: Span) {
  return bores.has(a) && bores.get(a) === bores.get(b);
}
export function trenchAt(x: number, z: number) {
  for (const s of local(x, z)) {
    if (!trench(s)) continue;
    const t = fraction(s, x, z);
    if (t >= 0 && t <= 1 && Math.abs(lateral(s, x, z)) <= s.w / 2) return s;
  }
}
// A retaining wall continues up to the trench lip. At a low embankment
// the parapet extends down to the terrain. Share the vertical extent with
// the physics boxes so the openings match across sharply sloping ground.
export function wallLimits(s: Span, y: number, floor: number) {
  const cut = trench(s),
    tunnel = s.kind === "tunnel";
  const low =
    !cut && !tunnel && y - floor < 3.2
      ? Math.min(-0.3, floor - y - 0.2)
      : -0.25;
  const high = cut ? Math.max(1, floor - y + 0.8) : tunnel ? 5.4 : 1.08;
  return { low, high };
}
export function joinsSpan(s: Span, t: number, side: number) {
  const dx = s.u - s.x,
    dz = s.v - s.z;
  const length = Math.hypot(dx, dz);
  const offset = (side * (s.w / 2 - 0.1)) / length;
  const x = s.x + dx * t + dz * offset,
    z = s.z + dz * t - dx * offset;
  const y = spanHeight(s, t, (side * s.w) / 2);
  for (const p of local(x, z)) {
    if (p === s) continue;
    if (s.kind === "foot") {
      // The next landing can be shorter than one railing panel.
      if (
        p.kind === "foot" &&
        distanceToSpan(p, x, z) < 1.35 &&
        Math.abs(heightAt(p, x, z) - y) < 2.2
      )
        return true;
      if (
        p.kind === "foot" &&
        ((s.a && (p.a === s.a || p.b === s.a)) ||
          (s.b && (p.a === s.b || p.b === s.b))) &&
        distanceToSpan(p, x, z) < p.w / 2 + 0.2 &&
        fraction(p, x, z) > 0 &&
        fraction(p, x, z) < 1
      )
        return true;
      continue;
    }
    if (p.kind === "foot") {
      if (p.name === "Steps" && distanceToSpan(p, x, z) < 2.6) {
        const center = spanHeight(s, t);
        const { low, high } = wallLimits(
          s,
          center,
          terrain.height(s.x + dx * t, s.z + dz * t),
        );
        const walk = heightAt(p, x, z) - center;
        if (walk > low - 2 && walk < high + 0.6) return true;
      }
      continue;
    }
    // A four-metre panel can catch a bumper even when its midpoint is
    // just beyond a ramp mouth. Project the half panel onto the other
    // road, and allow for the car width and the overhang at either end.
    const ax = p.u - p.x,
      az = p.v - p.z,
      run = Math.hypot(ax, az);
    const u = fraction(p, x, z);
    const across = Math.abs(lateral(p, x, z));
    const skew = Math.abs(dx * az - dz * ax) / (length * run);
    if (across < 1.5 + 2.1 * skew && Math.min(u, 1 - u) * run > -4.6) {
      const level = spanHeight(p, clamp(u, 0, 1));
      const center = spanHeight(s, t);
      const { low, high } = wallLimits(
        s,
        center,
        terrain.height(s.x + dx * t, s.z + dz * t),
      );
      if (level > center + low - 2 && level < center + high + 0.8) return true;
    }
    // Opposing carriageways sometimes overlap after OSM coordinates
    // round to metres. Keep the median separating the two directions.
    if (s.oneWay && p.oneWay) {
      if (
        dx * ax + dz * az < -0.8 * length * run &&
        across > Math.min(3, p.w / 2 - 0.75)
      )
        continue;
    }
    if (u < 0 || u > 1 || across > p.w / 2 + 0.45) continue;
    if (Math.abs(heightAt(p, x, z) - y) < 2.45) return true;
  }
  return false;
}

// Follow connected surfaces only. At a split, the nearest outgoing centreline
// wins. A perpendicular street under a viaduct never enters the candidate set.
function adjacent(s: Span, x: number, z: number) {
  const t = fraction(s, x, z);
  const id = t < 0 ? s.a : s.b;
  if (t >= 0 && t <= 1) {
    // Stairs and sharp turns onto a roundabout can double back at
    // the join without ever crossing the previous link's end plane.
    // Stay on long parallel approaches until reaching the junction.
    if (
      s.kind !== "foot" &&
      Math.min(t, 1 - t) * Math.hypot(s.u - s.x, s.v - s.z) > 1
    )
      return s;
    const d = distanceToSpan(s, x, z);
    for (const p of junctions.get(t < 0.5 ? s.a : s.b) ?? empty)
      if (p !== s && distanceToSpan(p, x, z) + 0.01 < d) return p;
    return s;
  }
  if (!id) return undefined;
  let next = s,
    best = distanceToSpan(s, x, z);
  for (const p of junctions.get(id) ?? empty) {
    if (p === s) continue;
    const d = distanceToSpan(p, x, z);
    if (d < best) {
      best = d;
      next = p;
    }
  }
  return next;
}
export function followSpan(
  current: Span | undefined,
  x: number,
  z: number,
  oldX: number,
  oldZ: number,
  walking = false,
): Span | undefined {
  if (current) {
    const next = adjacent(current, x, z);
    // Two approaches can meet at grade with no intervening street.
    if (!next) return followSpan(undefined, x, z, oldX, oldZ, walking);
    if (distanceToSpan(next, x, z) <= next.w / 2 + 0.4) return next;
    // A merged carriageway can share several metres of pavement with
    // another branch before their centre lines meet.
    const y = heightAt(next, x, z);
    for (const p of local(x, z)) {
      if (
        (p.kind !== "foot" || walking) &&
        distanceToSpan(p, x, z) <= p.w / 2 &&
        Math.abs(heightAt(p, x, z) - y) < 1
      )
        return p;
    }
    return undefined;
  }
  let best = Infinity,
    found: Span | undefined;
  for (const s of local(x, z)) {
    if ((!walking && s.kind === "foot") || (s.a && s.b)) continue;
    const t = fraction(s, x, z);
    if (t < 0 || t > 1) continue;
    const d = Math.abs(lateral(s, x, z));
    if (d >= best || d > s.w / 2) continue;
    const prev = fraction(s, oldX, oldZ);
    if ((!s.a && prev <= 0 && t > prev) || (!s.b && prev >= 1 && t < prev)) {
      best = d;
      found = s;
    }
  }
  return found;
}

// Each actor owns its support. A wheel near an abutment may already be on
// the following span even though the centre of mass is still on the ramp.
export class RoadSurface {
  span?: Span;
  height = (x: number, z: number): number => {
    let s = this.span;
    for (let i = 0; s && i < 5; i++) {
      const next = adjacent(s, x, z);
      if (s === next) return heightAt(s, x, z);
      s = next;
    }
    return s ? heightAt(s, x, z) : terrain.height(x, z);
  };
  grade(x: number, z: number, dx: number, dz: number) {
    return (this.height(x + dx, z + dz) - this.height(x - dx, z - dz)) / 2;
  }
  incline(x: number, z: number, yaw: number) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const forward = this.grade(x, z, -s, -c);
    const right = this.grade(x, z, c, -s);
    const pitch = Math.atan(forward);
    return { forward, right, pitch, roll: Math.atan(right * Math.cos(pitch)) };
  }
}
