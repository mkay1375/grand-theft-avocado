import { readFileSync } from "node:fs";

// Keep this footprint stable. Saved scenery and road indices use it even
// when the runtime map covers a larger area.
export const northBounds = [-4750, 6000, -3200, 3350];

// out geom returns whole ways in each strip. Import once, in OSM ID order,
// independent of the order in which the strips were downloaded.
export function readWays(files) {
  if (!files.length) throw Error("Expected at least one Overpass JSON file");
  const ways = new Map();
  for (const file of files.toSorted()) {
    const data = JSON.parse(readFileSync(file));
    if (data.remark || !data.elements?.length)
      throw Error(data.remark || "Empty Overpass result " + file);
    for (const way of data.elements) {
      if (
        way.type !== "way" ||
        !way.geometry?.length ||
        way.geometry.length !== way.nodes?.length
      )
        throw Error("Expected out geom for way " + way.id);
      ways.set(way.id, way);
    }
  }
  return [...ways.values()].sort((a, b) => a.id - b.id);
}

export const project = ({ lon, lat }) => [
  Math.round((lon - 51.434) * 90200),
  Math.round((35.805 - lat) * 111000),
];
const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// Retain a short verge past the playable boundary. Overpass returns full
// ways, some of which would otherwise run kilometres outside the district.
function clip(points, limits, ring) {
  for (let i = 0; i < 4 && points.length; i++) {
    const axis = i >> 1;
    const limit = limits[i];
    const inside = (p) => (i % 2 ? p[axis] <= limit : p[axis] >= limit);
    const next = [];
    let prev = ring ? points.at(-1) : points[0];
    for (const point of points) {
      if (inside(prev) !== inside(point))
        next.push(
          mix(prev, point, (limit - prev[axis]) / (point[axis] - prev[axis])),
        );
      if (inside(point)) next.push(point);
      prev = point;
    }
    points = next;
  }
  return points
    .map((p) => p.map(Math.round))
    .filter((p, i, all) => i === 0 || !same(p, all[i - 1]));
}

const padded = (bounds) => bounds.map((v, i) => v + (i % 2 ? 30 : -30));

// End a crossing road at the same rounded point as the old map's clipped
// edge. Key-based deduplication alone would leave two overlapping segments.
function parts(points, outer, inner, ring = false) {
  const p = clip(points, outer, ring);
  if (!inner || !p.length) return [p];
  const [l, r, t, b] = inner;
  if (p.every(([x, z]) => x >= l && x <= r && z >= t && z <= b)) return [];
  if (
    p.every(([x]) => x < l) ||
    p.every(([x]) => x > r) ||
    p.every(([, z]) => z < t) ||
    p.every(([, z]) => z > b)
  )
    return [p];
  const overlap = clip(p, inner, ring);
  if (overlap.length < (ring ? 3 : 2)) return [p];
  if (!ring)
    return [
      [p[0], overlap[0]],
      [overlap[1], p[1]],
    ].filter(([a, b]) => !same(a, b));
  // Partition the area surrounding the old rectangle into four strips.
  const [west, east, north, south] = outer;
  return [
    [west, l, north, south],
    [r, east, north, south],
    [l, r, north, t],
    [l, r, b, south],
  ].map((rect) => clip(p, rect, true));
}

// The old extract determines the saved scenery order. Treat each pair
// of rounded endpoints as occupied, regardless of the OSM way direction.
function key([x, z], [u, v]) {
  return x < u || (x === u && z < v)
    ? [x, z, u, v].join()
    : [u, v, x, z].join();
}
export function extract(ways, legacy, bounds, exclude) {
  const outer = padded(bounds),
    inner = exclude && padded(exclude);
  const roads = [],
    parks = [];
  function park(tags, points) {
    if (
      tags.access === "private" ||
      tags["garden:type"] === "residential" ||
      tags.highway === "construction" ||
      !same(points[0], points.at(-1))
    )
      return;
    for (const ring of parts(points.slice(0, -1), outer, inner, true)) {
      if (ring.length < 3) continue;
      if (!same(ring[0], ring.at(-1))) ring.push(ring[0]);
      let area = 0;
      for (let i = 1; i < ring.length; i++) {
        const [x, z] = ring[i - 1],
          [u, v] = ring[i];
        area += (x * v - z * u) / 2;
      }
      // Omit small planting beds, courtyards and private plots.
      if (Math.abs(area) >= (tags.leisure === "park" ? 2500 : 20000))
        parks.push(ring);
    }
  }

  const seen = new Set(legacy.map(([x, z, u, v]) => key([x, z], [u, v])));

  // The upper deck would overlap Sadr's ground-level carriageways. Follow
  // its ramps only up to their first junction with a surviving street.
  const deckName = "بزرگراه طبقاتی صدر";
  const deck = new Set();
  const neighbors = new Map();
  for (const { tags, nodes } of ways) {
    if (tags.name === deckName) {
      for (const n of nodes) deck.add(n);
    } else if (tags.highway) {
      for (let i = 1; i < nodes.length; i++)
        for (const [a, b] of [
          [nodes[i - 1], nodes[i]],
          [nodes[i], nodes[i - 1]],
        ]) {
          if (!neighbors.has(a)) neighbors.set(a, new Map());
          neighbors.get(a).set(b, tags.highway);
        }
    }
  }
  const removed = new Set();
  for (const n of deck) {
    const edges = neighbors.get(n);
    if (edges?.size !== 1) continue;
    const [[next, type]] = edges;
    if (type !== "trunk_link") continue;
    removed.add(n);
    neighbors.get(next).delete(n);
    deck.add(next);
  }

  for (const { tags, nodes, geometry } of ways) {
    const points = geometry.map(project);
    if (tags.leisure === "park" || tags.leisure === "garden") {
      park(tags, points);
      continue;
    }
    const type = tags.highway;
    if (
      !type ||
      tags.tunnel === "yes" ||
      tags["name:en"] === "Niayesh Tunnel" ||
      tags.name === deckName
    )
      continue;

    const width = ["motorway", "trunk", "primary"].includes(type)
      ? 12
      : ["secondary", "tertiary"].includes(type)
        ? 10
        : 7;
    const name = tags["name:en"] || tags.name || "";
    const oneWay =
      tags.oneway === undefined
        ? type === "motorway" || tags.junction === "roundabout"
        : ["yes", "1", "true", "-1"].includes(tags.oneway);
    for (let i = 1; i < points.length; i++) {
      if (removed.has(nodes[i - 1]) || removed.has(nodes[i])) continue;
      for (const [a, b] of parts([points[i - 1], points[i]], outer, inner)) {
        if (!b || seen.has(key(a, b))) continue;
        // Keep the whole segment visible from its midpoint's tile. Allow
        // two metres for roundoff at the new endpoints (300 m maximum).
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 298);
        let start = a;
        for (let j = 1; j <= steps; j++) {
          const end = mix(a, b, j / steps).map(Math.round);
          const id = key(start, end);
          if (!seen.has(id)) {
            seen.add(id);
            const [from, to] =
              tags.oneway === "-1" ? [end, start] : [start, end];
            roads.push([...from, ...to, width, name, Number(oneWay)]);
          }
          start = end;
        }
      }
    }
  }

  return { roads, parks };
}
