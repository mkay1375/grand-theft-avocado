import type { Span } from "./structureTypes";
import { footingDepth } from "./footprintClearance";
import {
  centralCount,
  foundationDepth,
  near,
  parks,
  roads,
  terrain,
  things,
  type Thing,
} from "./city";
import { spansNear, distanceToSpan, spanHeight } from "./roadSurface";
import { design } from "./architecture";
import { startupFootprints } from "./footprintData";
import { maxLotRadius } from "./pages";
import { mappedBlock, placeBuilding } from "./lotLayout";
import { generateBlock } from "./blocks";
import { Streaming, inNorth } from "./streaming";
import type { Road } from "./region";
export const streaming = new Streaming(terrain, await startupFootprints());

const cell = (x: number) => Math.floor(x / 200);
const key = (i: number, j: number) => i * 1000 + j;
function bucket<T>(cells: Map<number, T[]>, k: number) {
  let items = cells.get(k);
  if (!items) cells.set(k, (items = []));
  return items;
}

// Index the entire bounding box. A long link may cross several cells
// without either endpoint being in the one containing the player.
const links = new Map<number, number[]>();
for (let n = 0; n < roads.length; n++) {
  const [x, z, u, v] = roads[n];
  for (let i = cell(Math.min(x, u)); i <= cell(Math.max(x, u)); i++)
    for (let j = cell(Math.min(z, v)); j <= cell(Math.max(z, v)); j++)
      bucket(links, key(i, j)).push(n);
}
function linksNear(x: number, z: number, r: number) {
  const ids = new Set<number>();
  for (let i = cell(x - r); i <= cell(x + r); i++)
    for (let j = cell(z - r); j <= cell(z + r); j++)
      for (const id of links.get(key(i, j)) ?? []) {
        const [a, b, u, v] = roads[id];
        if (
          Math.max(a, u) >= x - r &&
          Math.min(a, u) <= x + r &&
          Math.max(b, v) >= z - r &&
          Math.min(b, v) <= z + r
        )
          ids.add(id);
      }
  return ids;
}
export function roadsNear(x: number, z: number, r: number) {
  const result = Array.from(linksNear(x, z, r), (n) => roads[n]);
  addStreamed(result, x, z, r, true);
  return result;
}
// Each new section belongs to a single midpoint cell. Include adjacent
// cells for long streets that intersect the query only at one end.
function addStreamed(
  result: Road[],
  x: number,
  z: number,
  r: number,
  includeAlleys = false,
) {
  const core = inNorth(x, z, r + 150);
  if (core && !includeAlleys) return;
  for (let i = cell(x - r - 150); i <= cell(x + r + 150); i++)
    for (let j = cell(z - r - 150); j <= cell(z + r + 150); j++) {
      const extra = core ? undefined : streaming.cell(i, j);
      const alleys = includeAlleys ? streaming.alleys(i, j) : undefined;
      for (const local of [extra, alleys]) {
        if (!local) continue;
        for (const road of local) {
          const [a, b, u, v] = road;
          if (
            Math.max(a, u) >= x - r &&
            Math.min(a, u) <= x + r &&
            Math.max(b, v) >= z - r &&
            Math.min(b, v) <= z + r
          )
            result.push(road);
        }
      }
    }
}

const green = new Map<number, typeof parks>();
for (const ring of parks) {
  const xs = ring.map((p) => p[0]),
    zs = ring.map((p) => p[1]);
  const right = cell(Math.max(...xs)),
    bottom = cell(Math.max(...zs));
  for (let i = cell(Math.min(...xs)); i <= right; i++)
    for (let j = cell(Math.min(...zs)); j <= bottom; j++)
      bucket(green, key(i, j)).push(ring);
}
export function inPark(x: number, z: number) {
  return (
    inRings(x, z, green.get(key(cell(x), cell(z)))) ||
    inRings(x, z, streaming.parks(x, z))
  );
}
function inRings(x: number, z: number, candidates: typeof parks | undefined) {
  if (!candidates) return false;
  for (const ring of candidates) {
    let inside = false;
    for (let n = 1; n < ring.length; n++) {
      const [a, b] = ring[n - 1],
        [u, v] = ring[n];
      if (b > z !== v > z && x < a + ((z - b) * (u - a)) / (v - b))
        inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

const original = new Map<number, Thing[]>();
const ids = new WeakMap<Thing, number>();
for (const [id, o] of things.entries()) {
  bucket(original, key(cell(o.x), cell(o.z))).push(o);
  ids.set(o, id);
}

const blocks = new Map<number, Thing[]>();
export const broken = new Set<number>();
export function destroy(o: Thing) {
  broken.add(ids.get(o)!);
}
export function restoreDamage(saved: number[]) {
  for (const id of saved) {
    if (!Number.isSafeInteger(id) || id < 0) continue;
    broken.add(id);
    if (things[id]) things[id].hp = 0;
  }
  for (const items of blocks.values())
    for (const o of items) if (broken.has(ids.get(o)!)) o.hp = 0;
}

// Apply the new skyline only after the generator has consumed the original
// random stream and reserved all footprints. Never change the save order.
function dress(o: Thing, extension: boolean) {
  if (o.kind !== "building" || o.landmark || o.district !== undefined) return;
  const { district, style, height, variant } = design(o);
  o.district = district;
  o.h = height;
  o.style = style;
  o.variant = variant;
  if (extension) {
    // The extended grid faces local Z towards the street, whereas the two
    // shop elevations face local X. Preserve the exact oriented rectangle.
    [o.w, o.d] = [o.d, o.w];
    o.a += Math.PI / 2;
  }
}

// Clip the crossing to the lot's rotated bounds. A circle alone would
// remove long, narrow buildings such as Mellat Cinema beside a ramp.
function crossingRange(o: Thing, s: Span, margin: number) {
  const c = Math.cos(o.a),
    sin = Math.sin(o.a);
  const x = s.x - o.x,
    z = s.z - o.z,
    dx = s.u - s.x,
    dz = s.v - s.z;
  let start = 0,
    end = 1;
  function clip(p: number, v: number, extent: number) {
    const limit = extent / 2 + margin;
    if (Math.abs(v) < 1e-8) return Math.abs(p) <= limit;
    const a = (-limit - p) / v,
      b = (limit - p) / v;
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
    return start <= end;
  }
  if (
    clip(x * c - z * sin, dx * c - dz * sin, o.w) &&
    clip(x * sin + z * c, dx * sin + dz * c, o.d)
  )
    return { start, end };
}

function block(i: number, j: number) {
  const k = key(i, j);
  const cached = blocks.get(k);
  if (cached) return cached;
  const x = i * 200 + 100,
    z = j * 200 + 100;
  if (!streaming.ready(x, z, 300)) return [];
  const mapped = mappedBlock(streaming, i, j);
  const neighbours: Thing[] = [];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++)
      for (const o of original.get(key(a, b)) ?? [])
        if (Math.abs(o.x - x) <= 140 && Math.abs(o.z - z) <= 140)
          neighbours.push(o);
  const links = Array.from(linksNear(x, z, 140));
  // Clear the old fringe where the additional roads meet the original
  // map, keeping the old indices (including hidden lots) intact.
  const added = links.filter((n) => n >= centralCount).map((n) => roads[n]);
  const items = (original.get(k) ?? []).filter(
    (o) =>
      mapped.clear(o) &&
      !added.some(
        (r) => near(o.x, o.z, r) < r[4] * 0.61 + Math.hypot(o.w, o.d) * 0.5 + 1,
      ),
  );
  for (const o of items) dress(o, false);
  const nearby = links.map((n) => roads[n]);
  addStreamed(nearby, x, z, 140);
  const extra = generateBlock(i, j, nearby, neighbours, terrain.height, inPark);
  // Reserve 10,000 slots per block, independent of loading order. The
  // existing saves reserve [-50,50) per axis. Allocate the wider grid
  // in a disjoint range to avoid collisions when going south or west.
  const base =
    i >= -50 && i < 50 && j >= -50 && j < 50
      ? 1000000 + ((i + 50) * 100 + j + 50) * 10000
      : 101000000 + ((i + 200) * 400 + j + 200) * 10000;
  for (const [index, o] of extra.entries()) {
    if (!mapped.clear(o)) continue;
    dress(o, true);
    ids.set(o, base + index);
    if (broken.has(base + index)) o.hp = 0;
    items.push(o);
  }
  for (const source of mapped.owned) {
    const o = placeBuilding(source, terrain.height);
    ids.set(o, o.mapId!);
    if (broken.has(o.mapId!)) o.hp = 0;
    items.push(o);
  }
  // Check the finished lots so hiding a tree on a new ramp never changes
  // another object's save ID. Let the city continue above the tunnels,
  // shortening only foundations that would break through the lining.
  // The centre of a mapped site can be a full lot radius from the crossing.
  const spans = spansNear(x, z, 100 + maxLotRadius + 10);
  const clear = spans.length
    ? items.filter((o) => {
        const radius = Math.hypot(o.w, o.d) / 2;
        for (const s of spans) {
          const margin = s.w / 2 + (o.kind === "building" ? 1.4 : 0.6);
          if (distanceToSpan(s, o.x, o.z) > radius + margin) continue;
          const range = crossingRange(o, s, margin);
          if (!range) continue;
          const y0 = spanHeight(s, range.start),
            y1 = spanHeight(s, range.end);
          if (s.kind === "tunnel") {
            if (o.kind === "building") {
              const clearance = o.y - Math.max(y0, y1) - 6.1;
              if (clearance < 0.2) return false;
              o.foundation = Math.min(
                footingDepth(o, foundationDepth),
                clearance,
              );
            }
          } else if (Math.min(y0, y1) < o.y + o.h + 2 || s.kind === "foot")
            return false;
        }
        return true;
      })
    : items;
  blocks.set(k, clear);
  return clear;
}

// Callers apply their own precise radius or rectangle within these cells.
export function thingsNear(x: number, z: number, r: number) {
  const items: Thing[] = [];
  const west = cell(x - r),
    east = cell(x + r),
    north = cell(z - r),
    south = cell(z + r);
  for (let i = cell(x - r - maxLotRadius); i <= cell(x + r + maxLotRadius); i++)
    for (
      let j = cell(z - r - maxLotRadius);
      j <= cell(z + r + maxLotRadius);
      j++
    ) {
      if (i >= west && i <= east && j >= north && j <= south)
        items.push(...block(i, j));
      else
        for (const o of block(i, j)) {
          if (o.mapId === undefined) continue;
          const reach = r + Math.hypot(o.w, o.d) / 2;
          if (Math.abs(x - o.x) <= reach && Math.abs(z - o.z) <= reach)
            items.push(o);
        }
    }
  return items;
}
export function unloadDistant(x: number, z: number) {
  for (const k of blocks.keys()) {
    const i = Math.round(k / 1000),
      j = k - i * 1000;
    if (
      Math.abs(i * 200 + 100 - x) > 1000 ||
      Math.abs(j * 200 + 100 - z) > 1000
    )
      blocks.delete(k);
  }
}
