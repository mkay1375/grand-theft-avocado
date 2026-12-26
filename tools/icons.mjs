// Validate both the site registry and actual generated geometry without WebGL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { prepare, address } from "../src/pages.ts";
import { mappedIcons, iconBase } from "../src/mappedIcons.ts";
import { project } from "./osm.mjs";
import { footprintFixture } from "./footprintFixture.mjs";
import { iconShape } from "../src/iconShapes.ts";
import { contains } from "./boundaries.mjs";

const {
  module: { iconLots, iconAt, iconHeight },
} = await runnerImport("./src/iconLots.ts");
const data = (file) =>
  readFileSync(new URL("../public/" + file, import.meta.url));
globalThis.fetch = async (url) => new Response(data(url));
globalThis.document = { getElementById: () => null };
const {
  module: { thingsNear, roadsNear, unloadDistant, streaming },
} = await runnerImport("./src/world.ts");
const districts = JSON.parse(data("tehran/districts.json"));
// Provide real terrain + roads in memory in place of the browser page worker.
for (const file of JSON.parse(data("tehran/index.json")).pages) {
  const [i, j] = file.slice(0, -5).split("_").map(Number);
  const page = prepare(i, j, JSON.parse(data("tehran/" + file)));
  page.footprints = footprintFixture(i, j);
  streaming.terrain.install(i, j, page.heights);
  streaming.pages.set(address(i, j), page);
}
assert.equal(iconLots.length, 48);
assert.equal(new Set(iconLots.map((lot) => lot[6])).size, 22);
assert.equal(new Set(iconLots.map((lot) => lot[2])).size, 48);
assert.equal(mappedIcons.length, 50);
assert.equal(new Set(mappedIcons.map((o) => o.mapId)).size, 50);
// Centres of Azadi, Milad, the Saleh dome and the old market hall.
for (const [id, lon, lat, height] of [
  [19, 51.3380604, 35.6997384, 45],
  [4, 51.3752738, 35.7447018, 435],
  [49, 51.4298668, 35.8051428, 40],
  [50, 51.4296345, 35.8056281, 11],
]) {
  const { x, z, h } = mappedIcons.find((o) => o.mapId === iconBase + id);
  assert.deepEqual([x, z], project({ lon, lat }));
  assert.equal(h, height);
}

// Project both rectangles along their edge normals. Include the extra
// asphalt at each road end in addition to its full drivable width.
function clears(o, [x, z, u, v, w]) {
  const a = Math.atan2(u - x, v - z);
  const d = Math.hypot(u - x, v - z) + 0.67 * w;
  const span = (angle, width, depth) =>
    Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * depth;
  return [a, o.a, a + Math.PI / 2, o.a + Math.PI / 2].some((axis) => {
    const offset =
      (x + u - 2 * o.x) * Math.cos(axis) - (z + v - 2 * o.z) * Math.sin(axis);
    return Math.abs(offset) > span(o.a - axis, o.w, o.d) + span(a - axis, w, d);
  });
}
for (const site of mappedIcons) {
  const { x, z, mapId, placeName } = site;
  assert(mapId > iconBase && mapId < iconBase + 1000);
  const radius = Math.hypot(site.w, site.d) / 2;
  assert(radius <= 175, placeName);
  for (const road of roadsNear(x, z, radius + 12))
    assert(clears(site, road), placeName + " overlaps " + road);
  const matches = () => thingsNear(x, z, 2).filter((o) => o.mapId === mapId);
  const sites = matches();
  assert.equal(sites.length, 1, "Missing or ambiguous lot " + placeName);
  const [building] = sites;
  for (const field of [
    "x",
    "z",
    "w",
    "d",
    "a",
    "h",
    "placeName",
    "landmark",
    "kind",
  ])
    assert.equal(building[field], site[field], placeName + " " + field);
  assert.equal(building.variant, undefined);
  assert.equal(iconAt({ ...building, mapId: undefined }), undefined);
  assert.equal(iconAt({ ...building, kind: "lamp" }), undefined);
  const district = building.district;
  assert(contains(districts[district - 1].rings, x, z), placeName);
  if (site.landmark) {
    assert.equal(iconAt(building), undefined);
    assert.equal(district, 1);
  } else {
    const lot = iconLots.find((l) => l[2] === placeName);
    assert(lot);
    assert.equal(iconAt(building), lot, placeName);
    assert.equal(iconHeight(building), site.h, placeName);
    assert.equal(district, lot[6], placeName);
  }
  unloadDistant(x + 3000, z + 3000);
  assert.equal(matches().length, 1, placeName);
}
let maxQuads = 0;
for (const lot of iconLots) {
  const [, , name, , height] = lot;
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
}
console.log(
  "Verified",
  mappedIcons.length,
  "landmark lots in 22 districts, maximum",
  maxQuads,
  "quads",
);
