// Run with no arguments on the packaged game, or pass N35E051.hgt.gz
// to compare every shipped height (including interpolation margins).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { destinations, edition, extent, playable } from "../src/atlas.ts";
import { cityGraph, routeArrays } from "../src/cityGraph.ts";
import { address, page, span } from "../src/pages.ts";
import { grid, heightCrop, heightField } from "../src/terrain.ts";
import { footprint } from "./boundaries.mjs";
import { connectedNodes, packNodes } from "./cityRouter.mjs";

const root = new URL("../public/", import.meta.url);
const read = (file) => readFileSync(new URL(file, root));
const manifest = JSON.parse(read("tehran/index.json"));
const regions = JSON.parse(read("tehran/" + manifest.districts));
const numbers = Array.from({ length: 22 }, (_, i) => i + 1);
for (const items of [regions, destinations])
  assert.deepEqual(
    items.map((d) => d.district).sort((a, b) => a - b),
    numbers,
  );
assert.equal(manifest.edition, edition);
assert.deepEqual(manifest.extent, extent);
assert.deepEqual(footprint(regions), playable);

// Each playable page can request all eight neighbours, including corners.
const halo = new Map();
const xs = [],
  zs = [];
for (const key of playable) {
  const i = Math.round(key / 1000),
    j = key - i * 1000;
  xs.push(i * span, (i + 1) * span);
  zs.push(j * span, (j + 1) * span);
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++)
      halo.set(a + "_" + b + ".json", [a, b]);
}
assert.deepEqual(extent, [
  Math.min(...xs),
  Math.max(...xs),
  Math.min(...zs),
  Math.max(...zs),
]);
const expected = [...halo.keys()].sort();
assert.deepEqual([...manifest.pages].sort(), expected);
assert.deepEqual(
  readdirSync(new URL("tehran/", root))
    .filter((s) => /^-?\d+_-?\d+\.json$/.test(s))
    .sort(),
  expected,
);

// node tools/cityData.mjs --rebuild-routes regenerates just the graph and
// cache edition from shipped assets. Validate the new graph before writing.
const rebuild = process.argv[2] === "--rebuild-routes";
const source =
  !rebuild && process.argv[2] && gunzipSync(readFileSync(process.argv[2]));
if (source) assert.equal(source.length, 3601 ** 2 * 2);
const overlap = source ? null : new Int16Array(3601 ** 2).fill(-32768);
let samples = 0;
function checkHeights(bytes, { width, height, col, row }) {
  assert.equal(bytes.length, width * height * 2);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = (row + j) * 3601 + col + i;
      const actual = bytes.readInt16BE(2 * (j * width + i));
      assert.notEqual(actual, -32768);
      if (overlap && overlap[k] === -32768) overlap[k] = actual;
      else
        assert.equal(actual, source ? source.readInt16BE(k * 2) : overlap[k]);
      samples++;
    }
}
const core = read("terrain.bin");
checkHeights(core, grid);
const terrain = heightField(Uint8Array.from(core).buffer);
const roads = JSON.parse(read("roads.json")).concat(
  JSON.parse(read("north.json")).roads,
);
const resident = roads.length;
const inside = (x, z) => playable.has(address(page(x), page(z)));
const hash = createHash("sha256");
for (const file of manifest.pages) {
  const [i, j] = halo.get(file);
  const bytes = read("tehran/" + file);
  hash.update(file).update(bytes);
  const tile = JSON.parse(bytes);
  const heights = Buffer.from(tile.elevation, "base64");
  checkHeights(heights, heightCrop(i, j));
  terrain.install(i, j, Uint8Array.from(heights).buffer);
  for (const r of tile.roads) {
    const [x, z, u, v] = r;
    assert.equal(page((x + u) / 2), i);
    assert.equal(page((z + v) / 2), j);
    assert(Math.hypot(x - u, z - v) <= 300 && inside(x, z) && inside(u, v));
    // A short diagonal can cross two page boundaries. Check every interval.
    const cuts = [0, 1];
    for (const [a, b] of [
      [x, u],
      [z, v],
    ])
      if (page(a) !== page(b))
        cuts.push((Math.max(page(a), page(b)) * span - a) / (b - a));
    cuts.sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      const t = (cuts[k - 1] + cuts[k]) / 2;
      assert(
        inside(x + t * (u - x), z + t * (v - z)),
        "Road leaves playable area in " + file,
      );
    }
    roads.push(r);
  }
}
// Include resident roads in the duplicate check at the original boundary.
function edge(x, z, u, v, a = 0, b = 0) {
  return x < u || (x === u && z < v)
    ? [x, z, a, u, v, b].join()
    : [u, v, b, x, z, a].join();
}
const edges = new Set();
for (const [x, z, u, v, width, , oneWay] of roads) {
  assert([7, 10, 12].includes(width) && [0, 1].includes(oneWay));
  const key = edge(x, z, u, v);
  assert(x !== u || z !== v);
  assert(!edges.has(key), "Duplicate road " + key);
  edges.add(key);
}

// Rebuild from shipped streets independently of node ordering in routes.bin.
// Compare every main-road flag, every neighbour and both edge directions.
const spans = JSON.parse(read("structures.json"));
for (const { x, z, u, v, a, b, kind } of spans) {
  if (kind === "foot") continue;
  edges.delete(edge(x, z, u, v));
  edges.add(edge(x, z, u, v, a, b));
}
const network = connectedNodes(roads, spans);
const routes = rebuild ? packNodes(network) : read("tehran/" + manifest.routes);
hash.update(manifest.districts).update(read("tehran/" + manifest.districts));
hash.update(manifest.routes).update(routes);
hash.update(
  JSON.stringify([[...playable].sort((a, b) => a - b), destinations]),
);
const revision = hash.digest("hex").slice(0, 16);
if (!rebuild) assert.equal(revision, edition);
const keyFor = (node) => [node.x, node.z, node.layer ?? 0].join();
const index = new Map();
for (const node of network) index.set(keyFor(node), node);
for (const { x, z, district } of destinations)
  assert(
    index.get([x, z, 0].join())?.main,
    "Missing connected street for district " + district,
  );
const bytes = Uint8Array.from(gunzipSync(routes)).buffer;
const { n, left, top, xy, links, layers, flags } = routeArrays(bytes);
const position = (i) =>
  [left + xy[2 * i], top + xy[2 * i + 1], layers[i]].join();
assert.equal(n, network.length);
let k = 0;
for (let i = 0; i < n; i++) {
  const key = position(i);
  const node = index.get(key);
  assert(node, "Unknown or repeated route node " + key);
  index.delete(key);
  assert.equal(flags[i], node.next.length + (node.main ? 128 : 0));
  const neighbors = new Set(node.next.map(keyFor));
  for (let j = 0; j < node.next.length; j++)
    assert(
      neighbors.delete(position(i + links[k++])),
      "Unknown or repeated link at " + key,
    );
}
assert.equal(k, links.length);
assert.equal(index.size, 0);

const path = cityGraph(bytes);
let start = { x: -1634, z: 1556 }; // Parkway, immediately before the new checkpoints.
for (const goal of [...destinations, { x: -443, z: -196 }]) {
  const { district, x, z } = goal;
  if (district) {
    // Independent even-odd test for the checkpoint, including inner rings.
    const { rings } = regions.find((r) => r.district === district);
    let contained = false;
    for (const ring of rings) {
      assert(ring.length >= 4);
      assert.deepEqual(ring[0], ring.at(-1));
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1],
          [u, v] = ring[i];
        assert(inside(a, b));
        if (b > z !== v > z && x < a + ((z - b) * (u - a)) / (v - b))
          contained = !contained;
      }
    }
    assert(contained, "Checkpoint outside district " + district);
    assert.equal(goal.height, terrain.height(x, z));
  }
  const points = path(start.x, start.z, x, z);
  assert.deepEqual([...points.slice(0, 3)], [start.x, start.z, 0]);
  assert.deepEqual([...points.slice(-3)], [x, z, 0]);
  for (let i = 3; i < points.length; i += 3) {
    const [x, z, a, u, v, b] = points.subarray(i - 3, i + 3);
    assert(
      edges.has(edge(x, z, u, v, a, b)),
      "Route changes levels without a ramp",
    );
  }
  start = goal;
}
// Drive both carriageways from the entry ramp to the exit. The lower
// Sadr road runs just metres away. No intermediate hop may switch to it.
for (const [x, z, u, v] of [
  [-507, 3025, 5261, 1962],
  [5154, 1958, -240, 2764],
]) {
  const points = path(x, z, u, v);
  assert.deepEqual([...points.slice(0, 3)], [x, z, 0]);
  assert.deepEqual([...points.slice(-3)], [u, v, 0]);
  assert(points.length > 6);
  for (let i = 5; i < points.length - 3; i += 3)
    assert(points[i], "Dropped off upper Sadr");
}
for (const name of ["Niayesh Tunnel", "Tohid Tunnel", "Resalat Tunnel"]) {
  const s = spans.find((s) => s.kind === "tunnel" && s.name === name);
  const points = path(s.x, s.z, -443, -196, s);
  assert.deepEqual([...points.slice(0, 3)], [s.x, s.z, s.a], name);
  assert.deepEqual([...points.slice(-3)], [-443, -196, 0]);
}
if (rebuild) {
  const atlas = new URL("../src/atlas.ts", import.meta.url);
  manifest.edition = revision;
  writeFileSync(new URL("tehran/" + manifest.routes, root), routes);
  writeFileSync(
    new URL("tehran/index.json", root),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  writeFileSync(atlas, readFileSync(atlas, "utf8").replace(edition, revision));
}
console.log("Verified 22 districts", {
  playable: playable.size,
  pages: halo.size,
  roads: roads.length,
  streamed: roads.length - resident,
  connected: n,
  samples,
  native: !!source,
});
