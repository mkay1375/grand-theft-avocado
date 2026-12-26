// Check the actual distribution, including ownership on negative tile seams.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { runnerImport } from "vite";
import { playable } from "../src/atlas.ts";
import hashes from "../src/footprintIndex.json" with { type: "json" };
import { footprintFixture } from "./footprintFixture.mjs";

const dir = new URL("../public/footprints/", import.meta.url);
const {
  module: { districtAt },
} = await runnerImport("./src/architecture.ts");
const seen = new Set(),
  districts = new Set();
const counts = {
  osm: 0,
  supplement: 0,
  sites: 0,
  polygons: 0,
  courtyards: 0,
  named: 0,
  heights: 0,
  alleys: 0,
};
assert.deepEqual(new Set(Object.keys(hashes).map(Number)), playable);
assert.equal(
  readdirSync(dir).filter((n) => n.endsWith(".bin")).length,
  playable.size,
);
for (const key of playable) {
  const i = Math.round(key / 1000),
    j = key - 1000 * i;
  const data = readFileSync(new URL(i + "_" + j + ".bin", dir));
  assert.equal(
    createHash("sha256").update(data).digest("hex").slice(0, 16),
    hashes[key],
  );
  const grid = footprintFixture(i, j);
  assert.equal(grid.open.length, 5000);
  for (let n = 0; n < 100; n++) {
    const checkCell = (x, z) => {
      assert.equal(Math.floor(x / 200), i * 10 + Math.floor(n / 10));
      assert.equal(Math.floor(z / 200), j * 10 + (n % 10));
    };
    for (const [x, z, u, v, w] of grid.alleys[n]) {
      checkCell((x + u) / 2, (z + v) / 2);
      assert(
        w >= 3 &&
          w <= 6 &&
          (u !== x || v !== z) &&
          Math.hypot(u - x, v - z) < 123,
      );
      counts.alleys++;
    }
    for (const lot of grid.buildings[n]) {
      const { mapId: id, x, z, h, a, w, d, footprint: rings } = lot;
      checkCell(x, z);
      assert(Number.isSafeInteger(id) && !seen.has(id));
      seen.add(id);
      assert(
        w > 0 &&
          d > 0 &&
          Math.hypot(w, d) <= 360 &&
          Number.isFinite(a) &&
          h >= 0 &&
          h <= 500,
      );
      if (id < 10_000_000_000) {
        counts.sites++;
        continue;
      }
      if (id >= 100_000_000_000_000) counts.supplement++;
      else counts.osm++;
      if (lot.placeName) counts.named++;
      if (h) counts.heights++;
      if (!n || districts.size < 22) districts.add(districtAt(x, z));
      if (!rings) continue;
      counts.polygons++;
      if (rings.length > 1) counts.courtyards++;
      const c = Math.cos(a),
        s = Math.sin(a);
      for (const [index, ring] of rings.entries()) {
        assert(ring.length >= 3);
        let area = 0;
        for (const [k, [u, v]] of ring.entries()) {
          const [p, q] = ring[(k + 1) % ring.length];
          assert(u !== p || v !== q);
          area += u * q - v * p;
          assert(
            Math.abs((u - x) * c - (v - z) * s) <= w / 2 + 0.12 &&
              Math.abs((u - x) * s + (v - z) * c) <= d / 2 + 0.12,
            "Bounds " + id,
          );
        }
        assert(index === 0 ? area > 0 : area < 0, "Winding " + id);
      }
    }
  }
}
assert.equal(districts.size, 22);
assert.equal(counts.sites, 50);
assert(
  counts.osm > 60000 &&
    counts.supplement > 240000 &&
    counts.polygons > 240000 &&
    counts.courtyards > 100,
);
assert(counts.heights > 9000 && counts.named > 10000 && counts.alleys > 48000);
const base = new URL("../public/", import.meta.url);
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (path) =>
  new Response(readFileSync(new URL(path, base)));
const {
  module: { thingsNear, destroy, broken, restoreDamage, unloadDistant },
} = await runnerImport("./src/world.ts");
const minarets = thingsNear(-390, -18, 40).filter(
  (o) => o.landmark === "minaret",
);
assert.equal(minarets.length, 2);
assert(
  minarets.every((o) => o.h === 40 && o.footprint && o.variant === undefined),
);
assert.equal(minarets.filter((o) => o.z < 0).length, 1);
// Arg shopping centre, OSM way 438495302. Keep the surveyed height and
// footprint through eviction and a fresh load of the saved damage list.
const id = 10_000_000_000 + 438495302 * 2048;
const arg = () => thingsNear(-654, -333, 5).find((o) => o.mapId === id);
const original = arg();
assert.equal(original.placeName, "مجتمع تجاری ارگ");
assert.equal(original.h, 45);
assert(
  original.footprint && Math.hypot(original.x + 654, original.z + 333) < 1,
);
for (const [x, z] of original.footprint[0])
  assert(thingsNear(x, z, 0).includes(original));
destroy(original);
const save = JSON.parse(JSON.stringify([...broken]));
assert.deepEqual(save, [id]);
unloadDistant(9000, 9000);
assert.notEqual(arg(), original);
assert.equal(arg().hp, 0);
broken.clear();
unloadDistant(9000, 9000);
assert(arg().hp > 0);
restoreDamage([...save, 794]);
assert.equal(arg().hp, 0);
assert(broken.has(794));
console.log("Verified mapped Tehran lots, alleys and save identity", counts);
