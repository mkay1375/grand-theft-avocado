// Run standalone against shipped assets. Optionally pass the original
// Overpass result from tools/north.mjs to verify names and geometry.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bounds } from "../src/region.ts";
import { roadGraph } from "../src/roadGraph.ts";

const read = (file) =>
  JSON.parse(readFileSync(new URL("../public/" + file, import.meta.url)));
const legacy = read("roads.json");
const { roads: added, parks } = read("north.json");
const roads = legacy.concat(added);
const [west, east, north, south] = bounds;
const inside = (x, z) => x >= west && x <= east && z >= north && z <= south;
const key = (x, z, u, v) =>
  [
    [x, z],
    [u, v],
  ]
    .sort()
    .join();
const edges = new Map();
let playable = 0;
for (const [x, z, u, v, width, name, oneWay] of roads) {
  const id = key(x, z, u, v);
  assert(!edges.has(id), "Duplicate road " + id);
  assert(x !== u || z !== v);
  assert([7, 10, 12].includes(width));
  assert([0, 1].includes(oneWay));
  edges.set(id, name);
  if (inside(x, z) && inside(u, v)) playable++;
}
for (const [x, z, u, v] of added) assert(Math.hypot(u - x, v - z) <= 300);
for (const ring of parks) {
  assert(ring.length >= 4);
  assert.deepEqual(ring[0], ring.at(-1));
}
for (const corner of [
  [2848, -2136], // Jamshidieh
  [1437, 1543], // Qeytarieh
  [-311, -1785], // Golabdarreh
  [-1941, 3183], // Mellat
])
  assert(
    parks.some((ring) => ring.some((p) => p.join() === corner.join())),
    "Missing park at " + corner,
  );

const graph = roadGraph(roads, bounds);
const spawn = graph.closest(-22, 523);
const connected = graph.network.filter((n) => n.component === spawn.component);
assert(connected.length > 0.97 * graph.network.length);
assert.equal(
  graph.network.reduce((sum, n) => sum + n.next.length, 0),
  2 * playable,
);
function stop(x, z, name) {
  const n = graph.closest(x, z);
  assert.deepEqual([n.x, n.z], [x, z], name);
  assert.equal(n.component, spawn.component, name);
  assert(
    n.next.some((p) => edges.get(key(x, z, p.x, p.z)) === name),
    name,
  );
  return n;
}
function checkRoute(a, b) {
  const path = graph.route(a, b);
  assert(path[0] === a && path.at(-1) === b);
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1],
      q = path[i];
    assert(edges.has(key(p.x, p.z, q.x, q.z)), "Route crosses a missing road");
  }
}
const evin = stop(-4254, 1365, "Evin");
const babaee = stop(5888, 2071, "Babaee Expressway");
const jamshidieh = stop(2859, -2125, "Omidvar St.");
const shariati = stop(246, 3342, "Shariati Street");
assert(babaee.x - evin.x > 10000 && shariati.z - jamshidieh.z > 5400);
checkRoute(evin, babaee);
checkRoute(shariati, jamshidieh);
checkRoute(
  stop(1096, 2081, "Sadr Expressway"),
  stop(-729, -1697, "Darband Square"),
);
checkRoute(
  stop(-1749, 1535, "Chamran Expressway"),
  stop(5185, 1518, "Imam Ali Expressway"),
);
checkRoute(
  stop(-3200, -896, "Velenjak"),
  stop(1517, 1235, "Qeytariyeh Boulevard"),
);
checkRoute(spawn, stop(1596, 480, "Andarzgou Boulevard"));

// OSM way 31767835 is tagged oneway=-1. Traffic runs against node order.
const from = stop(1779, 2556, "Darab"),
  to = stop(1614, 2644, "Darab");
assert(from.traffic.includes(to) && !to.traffic.includes(from));

if (process.argv[2]) checkSource(process.argv[2], roads);
console.log(
  "Verified",
  roads.length,
  "segments,",
  parks.length,
  "parks and gardens,",
  connected.length,
  "connected nodes of",
  graph.network.length,
);

function checkSource(file, roads) {
  // Work in the original rounded grid. At the outer boundary or on a
  // split long segment, projected endpoints can move by a rounding step.
  const segments = new Map();
  for (const { tags, geometry } of JSON.parse(readFileSync(file)).elements) {
    if (!tags.highway) continue;
    const name = tags["name:en"] || tags.name || "";
    if (!segments.has(name)) segments.set(name, []);
    const points = geometry.map(({ lon, lat }) => [
      Math.round((lon - 51.434) * 90200),
      Math.round((35.805 - lat) * 111000),
    ]);
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [u, v] = points[i];
      segments.get(name).push([x, z, u - x, v - z]);
    }
  }
  for (const [x, z, u, v, , name] of roads) {
    const matches = segments.get(name)?.some(([a, b, dx, dz]) => {
      if (!dx && !dz) return false;
      function near(px, pz) {
        const t = Math.min(
          1,
          Math.max(0, ((px - a) * dx + (pz - b) * dz) / (dx * dx + dz * dz)),
        );
        return (px - a - t * dx) ** 2 + (pz - b - t * dz) ** 2 <= 1;
      }
      return near(x, z) && near(u, v);
    });
    assert(matches, "Road outside source geometry " + [x, z, u, v, name]);
  }
}
