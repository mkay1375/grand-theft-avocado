// Run against the shipped city without needing the source Overpass files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deckLift, replacements } from "../src/structureTypes.ts";
import { city, inside, key } from "./structuresCity.mjs";

const spans = JSON.parse(readFileSync("public/structures.json"));
const { roads, height } = city();
const original = new Map();
const grade = new Set();
const replaced = replacements(spans);
for (const r of roads) {
  const [x, z, u, v] = r;
  original.set(key(...r), r);
  grade.add([x, z].join());
  grade.add([u, v].join());
}
const nodes = new Map(),
  edges = new Set(),
  outgoing = new Map();
const counts = { bridge: 0, ramp: 0, tunnel: 0, foot: 0 };
let lifted = 0;
function link(a, b) {
  if (!outgoing.has(a)) outgoing.set(a, []);
  outgoing.get(a).push(b);
}
function endpoint(x, z, y, id, foot) {
  assert(Number.isInteger(x) && Number.isInteger(z) && inside(x, z));
  assert(Number.isFinite(y) && Number.isInteger(id) && id >= 0 && id <= 65535);
  assert.equal(id === 0, y === 0);
  const node = id || (foot ? "walk/" : "") + [x, z].join();
  const position = { x, z, y, foot };
  if (!nodes.has(node)) nodes.set(node, { position, degree: 0 });
  const item = nodes.get(node);
  assert.deepEqual(item.position, position, "Discontinuity at node " + node);
  item.degree++;
  return node;
}

for (const s of spans) {
  const { x, z, u, v, w, name, oneWay, y0, y1, kind, a, b } = s;
  const id = key(x, z, u, v);
  assert(!edges.has(id), "Repeated span " + id);
  edges.add(id);
  assert(Object.hasOwn(counts, kind));
  counts[kind]++;
  const foot = kind === "foot";
  if (s.lift) {
    assert(
      !foot &&
        y0 + y1 > 0 &&
        s.lift.length >= 2 &&
        s.lift.every(Number.isFinite),
    );
  }
  const p = endpoint(x, z, y0 + deckLift(s, 0), a, foot),
    q = endpoint(u, v, y1 + deckLift(s, 1), b, foot);
  link(p, q);
  if (!oneWay) link(q, p);
  assert([0, 1].includes(oneWay) && typeof name === "string");
  assert((a || b) && y0 * y1 >= 0);
  const d = Math.hypot(u - x, v - z);
  assert(d >= 1 && d <= 300);
  const start = height(x, z) + y0,
    end = height(u, v) + y1;
  const slope = Math.abs(end - start) / d;
  if (foot) {
    assert(w >= 2 && w <= 6 && !oneWay);
    if (name === "Steps") assert(a && !b && y0 > 0 && slope < 0.68);
    else assert(a && b && slope < 0.092);
    continue;
  }
  assert([7, 10, 12].includes(w));
  if (s.roadWidth) assert(s.roadWidth < w);
  if (name === "Sadr Layered Highway") assert.equal(w, 12);
  assert(slope < 0.34);
  if (/Layered Highway|Niayesh Tunnel|Tohid Tunnel|Resalat Tunnel/.test(name))
    assert(slope < 0.16);
  if (original.has(id)) {
    const road = original.get(id);
    assert.deepEqual(road, [x, z, u, v, s.roadWidth ?? w, name, oneWay]);
    assert(replaced(road) && replaced([u, v, x, z, w, name, oneWay]));
    lifted++;
  }
  if (kind === "bridge") assert(y0 >= 5.2 && y1 >= 5.2);
  if (kind === "tunnel") assert(y0 < 0 && y1 < 0);
  // Sample every metre, including both edges of a covered carriageway.
  const steps = Math.ceil(d);
  let previous = start + deckLift(s, 0);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x + (u - x) * t,
      cz = z + (v - z) * t;
    const h = height(cx, cz);
    const y = start + (end - start) * t;
    const fade = (!a ? 1 - t : !b ? t : 0) ** 2;
    const surface = y + fade * (h + y0 + (y1 - y0) * t - y) + deckLift(s, t);
    if (s.lift)
      assert(
        (Math.abs(surface - previous) * steps) / d < 0.34,
        "Steep correction " + id,
      );
    previous = surface;
    assert(
      (surface - h) * Math.sign(y0 || y1) > -0.05,
      "Terrain cuts road " + id,
    );
    if (kind === "tunnel")
      for (const side of [-w / 2, 0, w / 2])
        assert(
          height(cx + (side * (v - z)) / d, cz - (side * (u - x)) / d) - y >=
            6.5,
          "Exposed bore " + id,
        );
  }
}

for (const [id, { degree, position: p }] of nodes) {
  if (typeof id === "number")
    assert(degree >= 2, "Dangling raised endpoint " + id);
  else if (!p.foot && !grade.has(id))
    assert(degree >= 2, "Portal detached from street " + id);
}
assert.equal(roads.filter(replaced).length, lifted);
assert(
  lifted > 7500 &&
    counts.foot > 3000 &&
    counts.tunnel > 1500 &&
    counts.bridge > 4000,
);

// Traverse the actual one-way carriageways. At the western end of Sadr,
// both bores meet the deck directly via a grade-zero transition.
for (const [from, to] of [
  ["5097,2101", "-3084,3079"],
  ["-3083,3092", "5777,2102"],
  ["-507,3025", "2416,1321"],
  ["-4940,12701", "-5057,10170"],
  ["-5067,10167", "-4951,12705"],
  ["-2671,6772", "-1539,7202"],
  ["-1601,7151", "-2672,6758"],
  ["walk/-490,-503", "walk/-522,-496"],
]) {
  const reached = new Set([from]);
  for (const p of reached)
    for (const q of outgoing.get(p) ?? []) reached.add(q);
  assert(reached.has(to), "Disconnected route from " + from + " to " + to);
}
console.log("Verified Tehran structures", { ...counts, lifted });
