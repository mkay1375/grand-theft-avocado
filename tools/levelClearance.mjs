// Sweep a full-size car through the shipped corridors. Use actual Rapier
// queries against the same streamed railings and piers as the game.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import R from "@dimforge/rapier3d-compat";
import { runnerImport } from "vite";

const base = new URL("../public/", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, base)));
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url, base)));
const {
  module: { structurePhysics, spans, spanHeight, followSpan, terrain },
} = await runnerImport("./src/structurePhysics.ts", {
  plugins: [
    {
      name: "clearance-fixture",
      transform(src, id) {
        if (id.endsWith("/src/structurePhysics.ts"))
          return (
            src +
            '\n export * from "./structures"; export {terrain} from "./city";'
          );
      },
    },
  ],
});
for (const file of read("tehran/index.json").pages) {
  const [i, j] = file.slice(0, -5).split("_").map(Number);
  const bytes = Buffer.from(read("tehran/" + file).elevation, "base64");
  terrain.install(i, j, Uint8Array.from(bytes).buffer);
}
await R.init();
const world = new R.World({ x: 0, y: 0, z: 0 });
const refresh = structurePhysics(world);
const shape = new R.Cuboid(1, 0.68, 2.25);
let samples = 0,
  joins = 0,
  cx = Infinity,
  cz = Infinity;
const starts = Map.groupBy(spans, (s) => s.a);
for (const s of spans) {
  if (
    !/Sadr Layered|Niayesh Tunnel|Sadr ramp|Tohid Tunnel|Resalat Tunnel/.test(
      s.name,
    )
  )
    continue;
  const dx = s.u - s.x,
    dz = s.v - s.z,
    length = Math.hypot(dx, dz);
  const halfYaw = Math.atan2(-dx, -dz) / 2;
  const rotation = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
  if (s.b)
    for (const p of starts.get(s.b) ?? []) {
      const next = followSpan(
        s,
        s.u + (p.u - p.x) * 0.01,
        s.v + (p.v - p.z) * 0.01,
        s.u - dx * 0.01,
        s.v - dz * 0.01,
      );
      assert.equal(next, p, "Lost connection at " + [s.u, s.v]);
      joins++;
    }
  for (let i = 0; i < length; i += 1.8) {
    const t = i / length,
      x = s.x + t * dx,
      z = s.z + t * dz,
      y = spanHeight(s, t);
    if (Math.hypot(x - cx, z - cz) > 105) {
      refresh(x, z);
      cx = x;
      cz = z;
      world.step();
    }
    const hit = world.intersectionWithShape(
      { x, y: y + 0.71, z },
      rotation,
      shape,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    assert(!hit, "Blocked " + s.name + " near " + [x, z]);
    samples++;
  }
}
refresh(-50000, -50000);
assert.equal(world.colliders.len(), 0, "Left stale crossing colliders behind");
world.free();
assert(samples > 16000 && joins > 1000);
console.log("Clear passage through Sadr, Niayesh, Tohid and Resalat", {
  samples,
  joins,
});
