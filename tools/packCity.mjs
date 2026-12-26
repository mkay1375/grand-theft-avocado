// node tools/packCity.mjs districts.overpass.json N35E051.hgt.gz
// Run tools/tehran.mjs first to prepare releases/extension.json.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { format } from "prettier";
import { address, page, span } from "../src/pages.ts";
import { cityGraph } from "../src/cityGraph.ts";
import { heightField, heightTileSize } from "../src/terrain.ts";
import { boundaries, contains, footprint } from "./boundaries.mjs";
import { packRoutes } from "./cityRouter.mjs";
import { heightTile } from "./heightTiles.mjs";

const regions = boundaries(process.argv[2]);
const hgt = gunzipSync(readFileSync(process.argv[3]));
const read = (path) => JSON.parse(readFileSync(path));
const extension = read("releases/extension.json");
const roads = read("public/roads.json").concat(read("public/north.json").roads);
const resident = roads.length;
const terrain = heightField(readFileSync("public/terrain.bin").buffer);
if (span !== heightTileSize) throw Error("Inconsistent height tile size");
const playable = footprint(regions);
const ids = [...playable].sort((a, b) => a - b);
const cells = new Map();
const extent = [Infinity, -Infinity, Infinity, -Infinity];

// Load the same padding around every playable page. The streaming worker
// can request neighbours up to 1,900 m away even at the city limits.
for (const k of ids) {
  const i = Math.round(k / 1000),
    j = k - 1000 * i;
  extent[0] = Math.min(extent[0], i * span);
  extent[1] = Math.max(extent[1], (i + 1) * span);
  extent[2] = Math.min(extent[2], j * span);
  extent[3] = Math.max(extent[3], (j + 1) * span);
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const key = address(a, b);
      if (cells.has(key)) continue;
      const raw = heightTile(hgt, a, b);
      terrain.install(a, b, raw.buffer);
      cells.set(key, {
        name: a + "_" + b + ".json",
        data: { roads: [], parks: [], elevation: raw.toString("base64") },
      });
    }
}

const keyAt = (x, z) => address(page(x), page(z));
const inside = (x, z) => playable.has(keyAt(x, z));
for (const road of extension.roads) {
  const [x, z, u, v] = road;
  const key = keyAt((x + u) / 2, (z + v) / 2);
  if (!playable.has(key) || !inside(x, z) || !inside(u, v)) continue;
  if (Math.hypot(x - u, z - v) > 300) throw Error("Oversized road segment");
  // Short links can cross one seam per axis. A diagonal could briefly
  // pass through a missing corner page even with its midpoint inside.
  if (page(x) !== page(u) && page(z) !== page(v)) {
    const tx = (Math.max(page(x), page(u)) * span - x) / (u - x);
    const tz = (Math.max(page(z), page(v)) * span - z) / (v - z);
    const t = (tx + tz) / 2;
    if (!inside(x + t * (u - x), z + t * (v - z))) continue;
  }
  cells.get(key).data.roads.push(road);
}
// Pack in manifest order so rebuilding solely from the shipped pages
// produces the same node IDs, compression and map edition.
for (const { data } of cells.values()) roads.push(...data.roads);

// Keep the full park ring wherever its interior or an edge meets a page,
// so point-in-polygon tests also work for trees right on a seam.
function touches(ring, i, j) {
  const left = i * span,
    top = j * span;
  if (contains([ring], left + span / 2, top + span / 2)) return true;
  for (let k = 1; k < ring.length; k++) {
    const [x, z] = ring[k - 1],
      [u, v] = ring[k];
    if (
      Math.max(x, u) < left ||
      Math.min(x, u) > left + span ||
      Math.max(z, v) < top ||
      Math.min(z, v) > top + span
    )
      continue;
    // With axis overlap established, the only remaining separating axis
    // is perpendicular to the edge.
    const dx = u - x,
      dz = v - z;
    if (
      Math.abs(dx * (top + span / 2 - z) - dz * (left + span / 2 - x)) <=
      ((Math.abs(dx) + Math.abs(dz)) * span) / 2
    )
      return true;
  }
  return false;
}
for (const ring of extension.parks) {
  const xs = ring.map((p) => p[0]),
    zs = ring.map((p) => p[1]);
  const right = page(Math.max(...xs)),
    bottom = page(Math.max(...zs));
  for (let i = page(Math.min(...xs)); i <= right; i++)
    for (let j = page(Math.min(...zs)); j <= bottom; j++) {
      const cell = cells.get(address(i, j));
      if (cell && touches(ring, i, j)) cell.data.parks.push(ring);
    }
}

const distance = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
function destination({ district, center, rings }, nodes) {
  let best,
    nearest = Infinity;
  for (const node of nodes) {
    const d = distance(node, center);
    if (d < nearest && contains(rings, node.x, node.z)) {
      best = node;
      nearest = d;
    }
  }
  if (!best) throw Error("No connected main road in district " + district);
  const { x, z } = best;
  const street = roads.find(
    ([a, b, u, v, w, name]) =>
      w >= 10 &&
      ((a === x && b === z) || (u === x && v === z)) &&
      /[a-z]/i.test(name) &&
      /^[ -~]+$/.test(name),
  );
  const name = street
    ? "D" + district + " · " + street[5]
    : "District " + district;
  return { district, name, x, z, height: terrain.height(x, z) };
}

const parkway = { x: -1634, z: 1556 };
const destinations = [];
const routes = packRoutes(roads, read("public/structures.json"), (nodes) => {
  const main = nodes.filter((n) => n.main && !n.layer);
  const remaining = regions.map((r) => destination(r, main));
  while (remaining.length) {
    const from = destinations.at(-1) ?? parkway;
    remaining.sort((a, b) => distance(a, from) - distance(b, from));
    destinations.push(remaining.shift());
  }
  console.log(nodes.length, "connected road nodes");
});

// Walk the packed graph through every new checkpoint and back to Tajrish.
const path = cityGraph(gunzipSync(routes).buffer);
let from = parkway;
// The original map snaps Tajrish Square to this connected node.
const tajrish = { x: -443, z: -196 };
for (const to of [...destinations, tajrish]) {
  const line = path(from.x, from.z, to.x, to.z);
  if (
    line[0] !== from.x ||
    line[1] !== from.z ||
    line.at(-3) !== to.x ||
    line.at(-2) !== to.z
  )
    throw Error("Disconnected checkpoint " + [to.x, to.z]);
  for (let i = 0; i < line.length; i += 3)
    if (!inside(line[i], line[i + 1])) throw Error("Route outside Tehran");
  from = to;
}

const directory = "public/tehran/";
mkdirSync(directory, { recursive: true });
const hash = createHash("sha256");
function save(name, bytes) {
  writeFileSync(directory + name, bytes);
  hash.update(name).update(bytes);
}
const pages = [];
for (const { name, data } of cells.values()) {
  pages.push(name);
  save(name, JSON.stringify(data));
}
save("districts.json", JSON.stringify(regions));
save("routes.bin", routes);
const edition = hash
  .update(JSON.stringify([ids, destinations]))
  .digest("hex")
  .slice(0, 16);
const manifest = {
  edition,
  extent,
  pages,
  districts: "districts.json",
  routes: "routes.bin",
  attribution: {
    map: "© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright",
    elevation:
      "Mapzen Terrain Tiles, Skadi N35E051. SRTM data courtesy of the U.S. Geological Survey. https://registry.opendata.aws/terrain-tiles/",
  },
};
writeFileSync(
  directory + "index.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
const atlas = `// Generated by tools/packCity.mjs. Heights are local metres above the game datum.
export const edition: string = ${JSON.stringify(edition)};
export const extent = ${JSON.stringify(extent)};
export const playable = new Set<number>(${JSON.stringify(ids)});
export const destinations: {district:number;name:string;x:number;z:number;height:number}[] = ${JSON.stringify(destinations)};
`;
writeFileSync("src/atlas.ts", await format(atlas, { parser: "typescript" }));
console.log({
  edition,
  extent,
  playable: playable.size,
  pages: pages.length,
  roads: roads.length,
  additional: roads.length - resident,
  checkpoints: destinations.length,
});
