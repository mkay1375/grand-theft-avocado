import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { roadGraph } from "../src/roadGraph.ts";

const {
  module: { makeTraffic },
} = await runnerImport("./src/localTraffic.ts");
const read = (name) =>
  JSON.parse(readFileSync(new URL("../public/" + name, import.meta.url)));
const bounds = [-4750, 6000, -3200, 3350];
const core = roadGraph(
  read("roads.json").concat(read("north.json").roads),
  bounds,
);
const roads = [];
for (let x = 5400; x < 7200; x += 100) roads.push([x, 0, x + 100, 0, 7, "", 1]);
roads.push([6200, 30, 6300, 30, 7, "", 0], [7400, 50, 7400, 50, 10, "", 0]);
let builds = 0;
const traffic = makeTraffic(
  (x, z, r) => {
    builds++;
    return roads.filter(
      ([a, b, u, v]) =>
        Math.max(a, u) >= x - r &&
        Math.min(a, u) <= x + r &&
        Math.max(b, v) >= z - r &&
        Math.min(b, v) <= z + r,
    );
  },
  core,
  bounds,
);

const spawn = core.closest(-22, 523);
assert.equal(traffic.update(-22, 523), false);
assert.equal(traffic.closest(-22, 523), spawn);
assert.equal(builds, 0);
assert.equal(traffic.update(5890, 0), true);
const anchor = traffic.closest(6000, 0);
assert.equal(traffic.update(6050, 0), false);
assert.equal(builds, 1);
assert.equal(traffic.update(6100, 0), true);
const start = traffic.closest(6000, 0),
  end = traffic.closest(6200, 0);
assert.notEqual(start, anchor);
assert.equal(traffic.closest(6200, 0, true), end);
assert.equal(start.traffic.length, 1);
assert.equal(start.traffic[0].x, 6100);
assert.deepEqual(traffic.route(anchor, end), [start, start.traffic[0], end]);
assert.deepEqual(traffic.route(start, traffic.closest(6200, 30)), []);
assert.deepEqual(traffic.route(spawn, end), []);

// Empty or degenerate streets give no spawn candidates. Return to the
// original graph immediately on recovery, with the same node identities.
assert(traffic.update(7800, 50));
assert.deepEqual(traffic.nearbyNodes(7800, 50, 480), []);
assert.equal(traffic.closest(7800, 50).next.length, 0);
assert.deepEqual(traffic.route(start, end), []);
assert.equal(traffic.update(7800, 50), false);
roads.push([7790, 50, 7800, 50, 12, "", 0]);
assert(traffic.update(7800, 50));
assert.equal(traffic.closest(7800, 50).x, 7800);
assert(traffic.update(-22, 523));
assert.equal(traffic.closest(-22, 523), spawn);
assert.deepEqual(traffic.route(start, end), []);
// Rebuilding an overlapping window must preserve the exact deck at an
// intersection, including a window containing only structures.
const flyover = [
  {
    x: 7000,
    z: -90,
    u: 7000,
    v: 0,
    a: 0,
    b: 9,
    kind: "ramp",
    w: 12,
    oneWay: 1,
  },
  { x: 7000, z: 0, u: 7000, v: 90, a: 9, b: 0, kind: "ramp", w: 12, oneWay: 1 },
];
const surface = [[6900, 0, 7000, 0, 10, "", 0]];
const layered = makeTraffic(
  () => surface,
  core,
  bounds,
  () => flyover,
);
assert(layered.update(7000, 0));
const above = layered.closest(7000, 0, false, false, flyover[0]);
const below = layered.closest(7000, 0);
assert.equal(above.layer, 9);
assert.equal(below.layer, undefined);
assert(layered.update(7200, 0));
assert.equal(layered.current(above).layer, 9);
assert.notEqual(layered.current(above), layered.current(below));
assert.deepEqual(layered.route(above, below), []);
surface.length = 0;
assert(layered.update(7000, 0));
assert.equal(layered.current(above).span, flyover[0]);
assert.equal(layered.current(below), undefined);
console.log("Local traffic, seam crossing and recovery passed");
