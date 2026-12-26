import { footprintFixture } from "./footprintFixture.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { prepare } from "../src/pages.ts";
import { destinations } from "../src/atlas.ts";

// Load the shipped road network and actual storefronts, including outer lots.
const base = new URL("../public/", import.meta.url);
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url, base)));
globalThis.Worker = class {
  postMessage({ i, j, url }) {
    queueMicrotask(() =>
      this.onmessage({
        data: {
          ...prepare(i, j, JSON.parse(readFileSync(new URL(url)))),
          footprints: footprintFixture(i, j),
        },
      }),
    );
  }
};
const {
  module: { thingsNear, roadsNear, streaming },
} = await runnerImport("./src/world.ts");
const {
  module: { servicePoints, nearbyService, repairBay },
} = await runnerImport("./src/servicePoints.ts");
const signal = new AbortController().signal;
const spawn = { x: -22, z: 523 };
for (const { x, z, district } of [spawn, ...destinations]) {
  await streaming.preload(x, z, 850, signal);
  const points = servicePoints(thingsNear(x, z, 350), roadsNear(x, z, 350));
  for (const kind of ["juice", "pharmacy", "garage"]) {
    const p = points.find(
      (p) =>
        p.kind === kind &&
        (!district || p.lot.district === district) &&
        Math.hypot(p.x - x, p.z - z) < (district ? 350 : 80),
    );
    assert(p, "Missing " + kind + " near " + (district ?? "spawn"));
    const at = (metres) => ({
      x: p.x + p.nx * metres,
      z: p.z + p.nz * metres,
    });
    const driving = kind === "garage";
    const inside = at(driving ? 11 : 4);
    assert.equal(nearbyService([p], inside, driving), p);
    assert.equal(nearbyService([p], inside, !driving), undefined);
    assert.equal(nearbyService([p], at(-1), driving), undefined);
    assert.equal(nearbyService([p], at(driving ? 16 : 9), driving), undefined);
  }
}

// Destruction takes effect even between updates. Withdraw the physical
// wrench sign when its garage no longer offers service.
const lots = thingsNear(spawn.x, spawn.z, 180);
const roads = roadsNear(spawn.x, spawn.z, 180);
const garages = servicePoints(lots, roads).filter((p) => p.kind === "garage");
const bay = garages.find(({ lot }) => repairBay(lot, 1) || repairBay(lot, -1));
assert(bay);
bay.lot.hp = 0;
assert.equal(nearbyService([bay], bay, true), undefined);
assert.deepEqual(servicePoints([bay.lot], roads), []);
assert(!repairBay(bay.lot, 1) && !repairBay(bay.lot, -1));
assert.deepEqual(servicePoints(lots, []), []);
console.log(
  "Verified street services near spawn and in all 22 districts, access, destruction and signage",
);
