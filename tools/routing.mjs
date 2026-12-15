import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roadGraph } from "../src/roadGraph.ts";

// All original checkpoint locations must remain reachable within the old map.
const legacy = roadGraph(
  JSON.parse(readFileSync(new URL("../public/roads.json", import.meta.url))),
  [-1680, 875, -969, 1520],
);
const spawn = legacy.closest(-22, 523);
for (const [x, z] of [
  [-450, -201],
  [-969, -113],
  [-40, -368],
  [-22, 523],
]) {
  const goal = legacy.closestConnected(x, z, true);
  assert(Math.hypot(goal.x - x, goal.z - z) < 40);
  const path = legacy.route(spawn, goal);
  assert.equal(path[0], spawn);
  assert.equal(path.at(-1), goal);
}

const g = roadGraph(
  [
    [0, 0, 100, 0, 7, "", 1],
    [100, 0, 200, 0, 7, "", 0],
    [0, 0, 100, 50, 10, "", 0],
    [100, 50, 200, 0, 10, "", 0],
    [200, 0, 300, 0, 7, "", -1],
    [295, 20, 296, 20, 12, "", 0],
    // These roads connect the two components only outside the playable area.
    [300, 0, 390, 0, 12, "", 0],
    [390, 0, 295, 20, 12, "", 0],
  ],
  [0, 300, 0, 100],
);
const start = g.closest(0, 0);
const alley = g.closest(100, 0);
const avenue = g.closest(100, 0, true);
const junction = g.closest(200, 0);
const end = g.closest(300, 0);
const island = g.closest(295, 20);
assert.equal(g.network.length, 7);
assert.equal(avenue.z, 50);
assert(start.traffic.includes(alley) && !alley.traffic.includes(start));
assert(end.traffic.includes(junction) && !junction.traffic.includes(end));
assert.equal(g.route(alley, start)[1], start);
assert.deepEqual(g.route(start, island), []);
assert.equal(g.closestConnected(295, 20), end);
assert.equal(g.closestConnected(295, 20, true), junction);

// Main-road preference makes this longer path cheaper than the straight alley.
const path = g.route(start, end);
assert.deepEqual(path, [start, avenue, junction, end]);
path.length = 0;
assert.deepEqual(g.route(avenue, end), [avenue, junction, end]);
assert.deepEqual(g.route(end, end), [end]);

// These endpoints would collide with a fixed x * 10000 + z key.
const split = roadGraph(
  [
    [0, 5000, 1, 5000, 7, "", 0],
    [1, -5000, 2, -5000, 7, "", 0],
  ],
  [0, 2, -5000, 5000],
);
assert.deepEqual(
  split.route(split.closest(0, 5000), split.closest(1, -5000)),
  [],
);

// Exercise the expanded district at city scale, including negative positions
// and queries that cross spatial index cells or start outside the district.
const roads = [];
for (let i = 0; i < 200; i++)
  for (let j = 0; j < 150; j++) {
    const x = i * 55 - 4800,
      z = j * 47 - 3500;
    roads.push([x, z, x + 55, z, 10, "", 0], [x, z, x, z + 47, 10, "", 0]);
  }
const city = roadGraph(roads, [-4900, 6200, -3500, 3650]);
for (const [x, z, radius] of [
  [-4800, -3500, 55],
  [-131, 513, 118],
  [6200, 3650, 120],
  [7650, -3700, 1800],
]) {
  const distance = (n) => Math.hypot(x - n.x, z - n.z);
  const nearest = city.network.reduce((a, b) =>
    distance(a) <= distance(b) ? a : b,
  );
  assert.equal(city.closest(x, z), nearest);
  assert.deepEqual(
    new Set(city.nearbyNodes(x, z, radius)),
    new Set(city.network.filter((n) => distance(n) <= radius)),
  );
}
const cross = city.route(city.closest(-4800, -3500), city.closest(6145, 3503));
assert.equal(cross.length, 349);
for (let i = 1; i < cross.length; i++)
  assert(cross[i - 1].next.includes(cross[i]));
console.log("Routing passed on", roads.length, "segments");
