// Validate the real district boundaries and all five compositions per district.
import assert from "node:assert/strict";
import { design, districtAt, profiles } from "../src/architecture.ts";
import { destinations, playable } from "../src/atlas.ts";
import regions from "../public/tehran/districts.json" with { type: "json" };
import { contains } from "./boundaries.mjs";

assert.equal(profiles.length, 22);
const variants = new Set();
const palettes = new Set();
for (const { district, x, z } of destinations) {
  assert.equal(districtAt(x, z), district);
  const { motif, body, accent, lots } = profiles[district - 1];
  palettes.add([motif, body, accent].join());
  assert(
    lots.some(([style]) => style === 0) && lots.some(([style]) => style !== 0),
  );
  for (let i = -120; i <= 120; i += 17)
    for (let j = -120; j <= 120; j += 17) {
      const o = Object.freeze({ x: x + i, z: z + j });
      const result = design(o);
      const { district, variant, style, height } = result;
      assert.deepEqual(
        design({ ...o, style, h: height }),
        result,
        "Restyling changed the lot",
      );
      const [baseStyle, nominal] = profiles[district - 1].lots[variant];
      assert.equal(style, baseStyle);
      assert(Math.abs(height - nominal) <= 1);
      const levels = (n) => (n < 17 ? 4 : n < 24 ? 6 : n < 32 ? 8 : 13);
      assert.equal(
        levels(height),
        levels(nominal),
        "Window rows and relief must align",
      );
      variants.add(district * 5 + variant);
    }
}
assert.equal(palettes.size, 22);
assert.equal(variants.size, 110);

// Match the independent OSM packer at block centres and exact shared vertices.
function check(x, z) {
  const match = regions.find(({ rings }) => contains(rings, x, z));
  const result = districtAt(x, z);
  if (match) assert.equal(result, match.district, `At ${x},${z}`);
  else assert(result >= 1 && result <= 22);
}
for (const key of playable) {
  const i = Math.round(key / 1000),
    j = key - i * 1000;
  for (let a = 100; a < 2000; a += 200)
    for (let b = 100; b < 2000; b += 200) check(i * 2000 + a, j * 2000 + b);
}
for (const { rings } of regions)
  for (const ring of rings) for (const [x, z] of ring) check(x, z);
assert.equal(districtAt(-32000, 5200), 22);
assert.equal(districtAt(-32000, 11000), 21);
assert.equal(districtAt(0, 27500), 20);
console.log(
  "Verified district profiles, boundaries, outskirts and all",
  variants.size,
  "street compositions",
);
