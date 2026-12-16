// Validate both the site registry and actual generated geometry without WebGL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { prepare, address } from "../src/pages.ts";
import { iconLots, iconAt, iconHeight } from "../src/iconLots.ts";
import { iconShape } from "../src/iconShapes.ts";
import { contains } from "./boundaries.mjs";

const data = (file) =>
  readFileSync(new URL("../public/" + file, import.meta.url));
globalThis.fetch = async (url) => new Response(data(url));
globalThis.document = { getElementById: () => null };
const {
  module: { thingsNear, unloadDistant, streaming },
} = await runnerImport("./src/world.ts");
const districts = JSON.parse(data("tehran/districts.json"));
// Provide real terrain + roads in memory in place of the browser page worker.
for (const file of JSON.parse(data("tehran/index.json")).pages) {
  const [i, j] = file.slice(0, -5).split("_").map(Number);
  const page = prepare(i, j, JSON.parse(data("tehran/" + file)));
  streaming.terrain.install(i, j, page.heights);
  streaming.pages.set(address(i, j), page);
}
assert.equal(iconLots.length, 48);
assert.equal(new Set(iconLots.map((lot) => lot[6])).size, 22);
assert.equal(new Set(iconLots.map((lot) => lot[2])).size, 48);
let maxQuads = 0;
for (const lot of iconLots) {
  const [x, z, name, , height, , district] = lot;
  const sites = thingsNear(x, z, 2).filter((o) => iconAt(o));
  assert.equal(sites.length, 1, "Missing or ambiguous lot " + name);
  const [building] = sites;
  assert(!building.landmark);
  assert.equal(building.h, height);
  assert.equal(building.district, district);
  assert.equal(iconAt(building), lot, name);
  assert.equal(iconHeight(building), height, name);
  assert(contains(districts[district - 1].rings, building.x, building.z), name);
  assert.equal(iconAt({ ...building, kind: "lamp" }), undefined);
  let quads = 0,
    top = 0;
  const bound = ([x, y, z]) => {
    assert(
      y >= -1e-6 &&
        y <= height + 0.001 &&
        Math.max(Math.abs(x), Math.abs(z)) < 8.25,
      [name, x, y, z].join(" "),
    );
    top = Math.max(top, y);
  };
  const mesh = {
    box(color, x, y, z, w, h, d) {
      assert(w > 0 && h > 0 && d > 0, name);
      bound([x - w / 2, y - h / 2, z - d / 2]);
      bound([x + w / 2, y + h / 2, z + d / 2]);
      quads += 6;
      return this;
    },
    quad(a, b, c, d) {
      for (const p of [a, b, c, d]) bound(p);
      quads++;
      return this;
    },
  };
  iconShape(mesh, lot);
  assert(Math.abs(top - height) < 0.001, name);
  assert(quads > 0 && quads <= 1100, name);
  maxQuads = Math.max(quads, maxQuads);
  unloadDistant(x + 3000, z + 3000);
  assert.equal(
    thingsNear(x, z, 2).filter((o) => iconAt(o) === lot).length,
    1,
    name,
  );
}
console.log(
  "Verified",
  iconLots.length,
  "landmark lots in 22 districts, maximum",
  maxQuads,
  "quads",
);
