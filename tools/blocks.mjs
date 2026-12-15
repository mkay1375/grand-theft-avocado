import assert from "node:assert/strict";
import { runnerImport } from "vite";

const {
  module: { generateBlock },
} = await runnerImport("./src/blocks.ts");
const roads = [
  [760, 100, 1260, 100, 12, "Sadr Expressway", 1],
  [945, -10, 1090, 200, 7, "", 1],
  [1110, -40, 1110, 250, 10, "Valiasr Street", 0],
];
const original = { x: 907, z: 80, w: 19, d: 20, a: 0.12, hp: 280 };
const height = (x, z) => 0.03 * x - 0.06 * z;
const park = (x, z) => x >= 1120 && z >= 145;
const make = (i) => generateBlock(i, 0, roads, [original], height, park);

// Compare the projections of both footprints along all four edge normals.
function corners({ x, z, a, w, d }) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([u, v]) => [
    x + (u * w * c + v * d * s) / 2,
    z + (v * d * c - u * w * s) / 2,
  ]);
}
function separate(a, b) {
  return [a.a, b.a, a.a + Math.PI / 2, b.a + Math.PI / 2].some((axis) => {
    const project = ([x, z]) => x * Math.cos(axis) - z * Math.sin(axis);
    const p = corners(a).map(project),
      q = corners(b).map(project);
    return Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p);
  });
}

const occupied = [
  original,
  ...roads.map(([x, z, u, v, w]) => {
    const margin = w === 10 ? 1 : 3;
    return {
      x: (x + u) / 2,
      z: (z + v) / 2,
      a: Math.atan2(u - x, v - z),
      w: w + 2 * margin,
      d: Math.hypot(u - x, v - z) + 0.67 * w + 2 * margin,
    };
  }),
];
const kinds = new Set();
for (const i of [4, 5]) {
  const items = make(i);
  assert.deepEqual(
    items,
    generateBlock(
      i,
      0,
      roads.toReversed(),
      [{ ...original, hp: 0 }],
      height,
      park,
    ),
  );
  for (const o of items) {
    kinds.add(o.kind);
    assert.equal(o.y, height(o.x, o.z));
    for (const [x, z] of corners(o)) {
      assert(x > 900 && x >= i * 200 && x < (i + 1) * 200 && z >= 0 && z < 200);
      if (o.kind === "building") assert(!park(x, z));
    }
    for (const other of occupied)
      assert(separate(o, other), "Scenery overlaps a road or adjacent lot");
    occupied.push(o);
  }
}
assert.deepEqual(kinds, new Set(["building", "tree", "lamp"]));
assert.deepEqual(
  generateBlock(0, 0, [], [], height, () => true),
  [],
);
const grove = generateBlock(5, 0, [], [], height, () => true);
assert(grove.length > 40 && grove.every((o) => o.kind === "tree"));
const cliff = generateBlock(
  5,
  0,
  roads,
  [],
  (x, z) => 0.55 * z,
  () => false,
);
assert(!cliff.some((o) => o.kind === "building"));
console.log("Scenery clearance, stable order, parks and steep terrain passed");
