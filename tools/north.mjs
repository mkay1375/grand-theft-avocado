// Run with the JSON result of this Overpass query, saved as the first argument.
// [out:json][timeout:90];
// (way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(residential|unclassified|living_street)$"](35.773,51.38,35.836,51.502);
//  way["leisure"~"park|garden"](35.773,51.38,35.836,51.502););
// out geom;
import { readFileSync, writeFileSync } from "node:fs";
import { bounds } from "../src/region.ts";

const source = JSON.parse(readFileSync(process.argv[2]));
if (source.remark || !source.elements?.length)
  throw Error(source.remark || "Expected an Overpass result with geometry");
const legacy = JSON.parse(readFileSync("public/roads.json"));
const roads = [],
  parks = [];
const project = ({ lon, lat }) => [
  Math.round((lon - 51.434) * 90200),
  Math.round((35.805 - lat) * 111000),
];
const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// Retain a short verge past the playable boundary. Overpass returns full
// ways, some of which would otherwise run kilometres outside the district.
function clip(points, ring = false) {
  for (let i = 0; i < 4 && points.length; i++) {
    const axis = i >> 1;
    const limit = bounds[i] + (i % 2 ? 30 : -30);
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

function park(tags, points) {
  if (
    tags.access === "private" ||
    tags["garden:type"] === "residential" ||
    tags.highway === "construction" ||
    !same(points[0], points.at(-1))
  )
    return;
  const ring = clip(points.slice(0, -1), true);
  if (ring.length < 3) return;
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

// The old extract determines the saved scenery order. Treat each pair
// of rounded endpoints as occupied, regardless of the OSM way direction.
function key([x, z], [u, v]) {
  return x < u || (x === u && z < v)
    ? [x, z, u, v].join()
    : [u, v, x, z].join();
}
const seen = new Set(legacy.map(([x, z, u, v]) => key([x, z], [u, v])));

// The upper deck would overlap Sadr's ground-level carriageways. Follow
// its ramps only up to their first junction with a surviving street.
const deckName = "بزرگراه طبقاتی صدر";
const deck = new Set();
const neighbors = new Map();
for (const { tags, nodes } of source.elements) {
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

for (const { tags, nodes, geometry } of source.elements) {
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
    const [a, b] = clip([points[i - 1], points[i]]);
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
        const [from, to] = tags.oneway === "-1" ? [end, start] : [start, end];
        roads.push([...from, ...to, width, name, Number(oneWay)]);
      }
      start = end;
    }
  }
}
writeFileSync("public/north.json", JSON.stringify({ roads, parks }));
console.log(
  roads.length,
  "new road segments,",
  parks.length,
  "parks and gardens",
);
