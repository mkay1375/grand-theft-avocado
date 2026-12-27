import { clamp, spans, terrain } from "./city";
import {
  deckLift,
  maxRoadSkew,
  replacements,
  type Span,
} from "./structureTypes";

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
  const lift = deckLift(s, t);
  if (!fade || s.kind === "foot") return y + lift;
  const x = s.x + t * dx + (side * dz) / length,
    z = s.z + t * dz - (side * dx) / length;
  const reference = terrain.height(x, z) + s.y0 + (s.y1 - s.y0) * t;
  return y + fade * fade * (reference - y) + lift;
}
// Invert the rendered mitre. At the inside of a bend the wheels can
// reach the next cross-section before the centreline's normal plane.
function deckFraction(s: Span, x: number, z: number) {
  if (s.kind === "foot" || s.y0 + s.y1 <= 0) return fraction(s, x, z);
  const { dx, dz, length, start, end } = spanFrame(s);
  const u = x - s.x,
    v = z - s.z;
  const side = u * dz - v * dx;
  return (
    (u * dx + v * dz - side * start.skew) /
    Math.max(0.1, length + side * (end.skew - start.skew))
  );
}
export function heightAt(s: Span, x: number, z: number) {
  return spanHeight(s, clamp(deckFraction(s, x, z), 0, 1), lateral(s, x, z));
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
function makeFrame(s: Span) {
  const length = Math.hypot(s.u - s.x, s.v - s.z);
  const dx = (s.u - s.x) / length,
    dz = (s.v - s.z) / length;
  const r = s.w / 2;
  // The ends of two adjoining decks share the bisector of their tangents.
  // A simple lateral offset would leave triangular holes on outside bends.
  function join(end: boolean) {
    const key = end ? s.b : s.a;
    const others = (junctions.get(key) ?? empty).filter((o) => o !== s);
    let skew = 0,
      best = s.kind === "foot" ? -0.48 : 0,
      scale = 1;
    for (const o of others) {
      const n = Math.hypot(o.u - o.x, o.v - o.z);
      const k = (end === (o.a === key) ? 1 : -1) / n;
      const x = (o.u - o.x) * k,
        z = (o.v - o.z) * k;
      const dot = x * dx + z * dz;
      if (dot <= best) continue;
      best = dot;
      const limit = Math.min(
        s.kind === "foot" ? 1.62 : maxRoadSkew,
        (0.8 * Math.min(n, length)) / Math.max(s.w, o.w),
      );
      skew = clamp((z * dx - x * dz) / (1 + dot), -limit, limit);
      scale = others.length === 1 ? (o.w + s.w) / (2 * s.w) : 1;
    }
    return { skew, scale, portal: !others.some((o) => o.kind === "tunnel") };
  }
  const start = join(false),
    end = join(true);
  function p(d: number, offset: number, h = 0): [number, number, number] {
    const t = d / length;
    const j = offset * ((1 - t) * start.scale + t * end.scale);
    const i = d + j * ((1 - t) * start.skew + t * end.skew);
    return [
      s.x + dx * i + dz * j,
      spanHeight(s, t, offset) + h,
      s.z + dz * i - dx * j,
    ];
  }
  return { p, length, dx, dz, start, end, r };
}
const frames = new WeakMap<Span, ReturnType<typeof makeFrame>>();
export function spanFrame(s: Span) {
  let f = frames.get(s);
  if (!f) {
    f = makeFrame(s);
    frames.set(s, f);
  }
  return f;
}

export function joinsSpan(s: Span, t: number, side: number) {
  const dx = s.u - s.x,
    dz = s.v - s.z;
  const length = Math.hypot(dx, dz);
  const frame = spanFrame(s);
  const [x, y, z] = frame.p(length * t, side * (s.w / 2 - 0.1));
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
    const ax = p.u - p.x,
      az = p.v - p.z,
      run = Math.hypot(ax, az);
    const skew = Math.abs(dx * az - dz * ax) / (length * run);
    // The two ends of a continuous verge were already mitered onto the
    // same line. A slight bend does not create a merge.
    const key =
      s.a && (s.a === p.a || s.a === p.b)
        ? s.a
        : s.b && (s.b === p.a || s.b === p.b)
          ? s.b
          : 0;
    if (
      key &&
      s.w === p.w &&
      junctions.get(key)?.length === 2 &&
      s.kind !== "tunnel" &&
      !trench(s) &&
      skew < 0.19
    )
      continue;
    // A four-metre panel can catch a bumper even when its midpoint is
    // just beyond a ramp mouth. Project the half panel onto the other
    // road, and allow for the car width and the overhang at either end.
    const u = fraction(p, x, z);
    const across = Math.abs(lateral(p, x, z));
    // A median on two overlapping one-way roads can be several metres
    // inside a marked lane. Reserve the full lane envelope on both
    // carriageways even when the traffic directions oppose each other.
    const half = Math.min(2.1, length / 2 + 0.1);
    const reach = Math.max(1.5, p.w / 2 - 0.5) + half * skew;
    if (across < reach && Math.min(u, 1 - u) * run > -half - 2.6) {
      const level = heightAt(p, x, z);
      const { low, high } = wallLimits(s, y, terrain.height(x, z));
      if (level > y + low - 2.95 && level < y + high + 1.4) return true;
    }
    if (u < 0 || u > 1 || across > p.w / 2 + 0.45) continue;
    if (Math.abs(heightAt(p, x, z) - y) < 2.45) return true;
  }
  return false;
}

// Ordinary bends have a shared cross-section. At a fork an outside
// lane can be closer to a slip road, so also use the direction of travel.
function adjacent(s: Span, x: number, z: number, dx = 0, dz = 0) {
  const t = deckFraction(s, x, z);
  const id = t < 0.5 ? s.a : s.b;
  const branches = junctions.get(id) ?? empty;
  const raised = s.kind !== "foot" && s.y0 + s.y1 > 0;
  if (t >= 0 && t <= 1) {
    // Stairs and very sharp turns can double back without ever crossing
    // the end plane. Only switch early in the centre of a raised junction.
    if (
      s.kind !== "foot" &&
      Math.min(t, 1 - t) * Math.hypot(s.u - s.x, s.v - s.z) > 1
    )
      return s;
    const d = distanceToSpan(s, x, z);
    for (const p of branches)
      if (
        p !== s &&
        distanceToSpan(p, x, z) + 0.01 < (raised ? Math.min(d, 0.5) : d)
      )
        return p;
    return s;
  }
  if (!id) return undefined;
  if (raised && branches.length === 2)
    return branches[0] === s ? branches[1] : branches[0];
  let next = s,
    best = distanceToSpan(s, x, z);
  const speed = raised && branches.length > 2 ? Math.hypot(dx, dz) : 0;
  if (speed) best = Infinity;
  for (const p of branches) {
    if (p === s) continue;
    const d = distanceToSpan(p, x, z);
    let score = d;
    if (speed && d > 0.25) {
      if (d > p.w / 2 + 0.4) continue;
      const u = p.u - p.x,
        v = p.v - p.z;
      const along =
        ((p.a === id ? 1 : -1) * (u * dx + v * dz)) /
        (speed * Math.hypot(u, v));
      score += 20 * (1 - along);
      if (s.name && s.name !== p.name && p.w < s.w) score += 2;
    }
    if (score < best) {
      best = score;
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
    const next = adjacent(current, x, z, x - oldX, z - oldZ);
    // Two approaches can meet at grade with no intervening street.
    if (!next) return followSpan(undefined, x, z, oldX, oldZ, walking);
    if (distanceToSpan(next, x, z) <= next.w / 2 + 0.4) return next;
    // A merged carriageway can share several metres of pavement with
    // another branch before their centre lines meet.
    const y = heightAt(next, x, z);
    const { dx, dz } = spanFrame(next);
    for (const p of local(x, z)) {
      if (
        (p.kind !== "foot" || walking) &&
        (walking ||
          Math.abs(dx * spanFrame(p).dx + dz * spanFrame(p).dz) > 0.65) &&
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
    if (d > s.w / 2) continue;
    const prev = fraction(s, oldX, oldZ);
    if ((!s.a && prev <= 0 && t > prev) || (!s.b && prev >= 1 && t < prev)) {
      // Cross traffic that merely clips a ramp mouth stays at grade.
      // Two opposing carriageways can share part of the same mouth.
      const along = (t - prev) * Math.hypot(s.u - s.x, s.v - s.z);
      const travel = Math.hypot(x - oldX, z - oldZ);
      if (!walking && Math.abs(along) < 0.5 * travel) continue;
      const score = d + (!walking && s.oneWay && along < 0 ? s.w / 2 : 0);
      if (score >= best) continue;
      best = score;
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
