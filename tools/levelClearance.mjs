// Sweep a full-size car through every drivable span. Use actual Rapier
// queries against the same streamed railings and piers as the game.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import R from "@dimforge/rapier3d-compat";
import { runnerImport } from "vite";
import { prepare, address } from "../src/pages.ts";

const base = new URL("../public/", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, base)));
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url, base)));
const {
  module: {
    structurePhysics,
    spans,
    spansNear,
    spanHeight,
    followSpan,
    terrain,
    roadsNear,
    streaming,
    replaced,
    cutGround,
    trenchAt,
    panelLimits,
    sameBore,
  },
} = await runnerImport("./src/structurePhysics.ts", {
  plugins: [
    {
      name: "clearance-fixture",
      transform(src, id) {
        if (id.endsWith("/src/structurePhysics.ts"))
          return (
            src +
            '\n export * from "./structures"; export {streaming,roadsNear} from "./world"; export {terrain} from "./city";'
          );
      },
    },
  ],
});
for (const file of read("tehran/index.json").pages) {
  const [i, j] = file.slice(0, -5).split("_").map(Number);
  const tile = prepare(i, j, read("tehran/" + file));
  streaming.pages.set(address(i, j), tile);
  terrain.install(i, j, tile.heights);
}
// Hemmat crosses the open approach about eight metres above it.
assert(trenchAt(-8825, 6012));
assert(!cutGround(-8825, 6012), "Hemmat crossing lost its pavement");
assert(cutGround(-8822, 6005), "The approach beside Hemmat is covered");
// The wall beneath the crossing stays solid. Its rail must stop
// before it can stick up through either lane on the upper road.
const ramp = trenchAt(-8825, 6012);
for (const side of [-1, 1]) {
  const { low, high, covered } = panelLimits(ramp, 1 / 3, side);
  assert(
    covered &&
      low <= 0 &&
      high > 1 &&
      high < terrain.height(-8825, 6012) - spanHeight(ramp, 1 / 3),
  );
}
// Short consecutive links through the same bore have different depths
// relative to the ground above them. Keep them on one continuous level.
const bore = spans.find((s) => s.a === 1735 && s.b === 1736);
const ahead = spans.find((s) => s.a === 1737 && s.b === 1738);
assert(bore && ahead && sameBore(bore, ahead));
assert(
  !sameBore(
    bore,
    spans.find((s) => s.name === "Tohid Tunnel"),
  ),
);
await R.init();
const world = new R.World({ x: 0, y: 0, z: 0 });
const refresh = structurePhysics(world);
const car = new R.Cuboid(1, 0.68, 2.25),
  person = new R.Capsule(0.57, 0.3);
const counts = { driving: 0, walking: 0, surface: 0, joins: 0 };
const cells = new Set();
const starts = Map.groupBy(spans, (s) => s.a);
for (const s of spans) {
  const dx = s.u - s.x,
    dz = s.v - s.z;
  // Cover each span plus the adjacent ground streets. The farthest
  // corner of a 200 m square is within the physics streaming radius.
  const steps = Math.ceil(Math.hypot(dx, dz) / 25);
  for (let i = 0; i <= steps; i++) {
    const x = s.x + (dx * i) / steps,
      z = s.z + (dz * i) / steps;
    for (
      let a = Math.floor((x - 25) / 200);
      a <= Math.floor((x + 25) / 200);
      a++
    )
      for (
        let b = Math.floor((z - 25) / 200);
        b <= Math.floor((z + 25) / 200);
        b++
      )
        cells.add(a * 10000 + b);
  }
  if (s.kind !== "foot" && s.b)
    for (const p of starts.get(s.b) ?? []) {
      const next = followSpan(
        s,
        s.u + (p.u - p.x) * 0.01,
        s.v + (p.v - p.z) * 0.01,
        s.u - dx * 0.01,
        s.v - dz * 0.01,
      );
      assert.equal(next, p, "Lost connection at " + [s.u, s.v]);
      counts.joins++;
    }
}
for (const k of [...cells].sort((a, b) => a - b)) {
  const i = Math.round(k / 10000),
    j = k - i * 10000,
    cx = i * 200 + 100,
    cz = j * 200 + 100;
  refresh(cx, cz);
  world.step();
  function sweep(a, b, u, v, name, span) {
    const dx = u - a,
      dz = v - b,
      length = Math.hypot(dx, dz);
    const halfYaw = Math.atan2(-dx, -dz) / 2;
    const rotation = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
    const walk = span?.kind === "foot";
    for (let d = 0; d < length; d += walk ? 0.25 : 1.8) {
      const t = d / length,
        x = a + dx * t,
        z = b + dz * t;
      if (x < cx - 100 || x >= cx + 100 || z < cz - 100 || z >= cz + 100)
        continue;
      const y = span ? spanHeight(span, t) : terrain.height(x, z);
      const hit = world.intersectionWithShape(
        { x, y: y + (walk ? 0.87 : 0.71), z },
        rotation,
        walk ? person : car,
        R.QueryFilterFlags.EXCLUDE_SENSORS,
      );
      assert(
        !hit,
        "Blocked " + (span?.kind ?? "street") + " " + name + " near " + [x, z],
      );
      counts[walk ? "walking" : span ? "driving" : "surface"]++;
    }
  }
  for (const s of spansNear(cx, cz, 100)) sweep(s.x, s.z, s.u, s.v, s.name, s);
  for (const r of roadsNear(cx, cz, 100))
    if (!replaced(r)) sweep(r[0], r[1], r[2], r[3], r[5]);
}
refresh(-50000, -50000);
assert.equal(world.colliders.len(), 0, "Left stale crossing colliders behind");
world.free();
assert(
  counts.driving > 190000 &&
    counts.joins > 9000 &&
    counts.walking > 300000 &&
    counts.surface > 1500000,
);
console.log("Clear passage on Tehran structures and nearby streets", counts);
