// node tools/overview.mjs <districts.json> <N35E051.hgt.gz>
// Run after packCity. This low-resolution layer is only used by the pause map.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { address, page } from "../src/pages.ts";
import { grid, heightField } from "../src/terrain.ts";
import { boundaries, footprint } from "./boundaries.mjs";
import { heightTile } from "./heightTiles.mjs";

const pages = footprint(boundaries(process.argv[2]));
const inMap = (x, z) => pages.has(address(page(x), page(z)));
const read = (file) => JSON.parse(readFileSync(file));
const north = read("public/north.json");
const { pages: files, extent } = read("public/tehran/index.json");

// Douglas-Peucker simplification in metres. Closed paths initially have
// a zero-length chord, so their first split is at the farthest vertex.
function simplify(points) {
  const kept = [points[0]];
  function visit(i, j) {
    const [x, z] = points[i],
      [u, v] = points[j];
    const dx = u - x,
      dz = v - z,
      length2 = dx * dx + dz * dz;
    let best = 15 ** 2,
      split;
    for (let k = i + 1; k < j; k++) {
      const a = points[k][0] - x,
        b = points[k][1] - z;
      const t = length2
        ? Math.min(1, Math.max(0, (a * dx + b * dz) / length2))
        : 0;
      const d = (a - t * dx) ** 2 + (b - t * dz) ** 2;
      if (d > best) {
        best = d;
        split = k;
      }
    }
    if (split === undefined) kept.push(points[j]);
    else {
      visit(i, split);
      visit(split, j);
    }
  }
  visit(0, points.length - 1);
  return kept;
}

// Build undirected chains only along real arterial edges. At an
// intersection continue straight when possible, leaving branches for later.
const nodes = new Map();
function node(x, z) {
  const key = x + "," + z;
  if (!nodes.has(key)) nodes.set(key, { point: [x, z], next: new Set() });
  return nodes.get(key);
}
function collect(list) {
  for (const [x, z, u, v, width] of list) {
    if (width < 10 || !inMap((x + u) / 2, (z + v) / 2)) continue;
    const a = node(x, z),
      b = node(u, v);
    a.next.add(b);
    b.next.add(a);
  }
}
// Use the packed edge set so every overview road observes the same
// clipping at tile seams and corners as the drivable geometry.
collect(read("public/roads.json"));
collect(north.roads);
for (const file of files) collect(read("public/tehran/" + file).roads);
const roads = [];
function trace(start) {
  const chain = [start.point];
  let prev = start,
    current = start.next.values().next().value;
  while (current) {
    chain.push(current.point);
    current.next.delete(prev);
    prev.next.delete(current);
    const [x, z] = current.point,
      dx = x - prev.point[0],
      dz = z - prev.point[1];
    let next,
      best = -Infinity;
    for (const candidate of current.next) {
      const u = candidate.point[0] - x,
        v = candidate.point[1] - z;
      const score = (dx * u + dz * v) / Math.hypot(u, v);
      if (score > best) {
        best = score;
        next = candidate;
      }
    }
    prev = current;
    current = next;
  }
  const line = simplify(chain);
  if (line.length > 2 || line[0] !== line[1]) roads.push(line);
}
// Start at dead ends and odd-degree junctions, then finish closed loops.
for (const n of nodes.values()) if (n.next.size === 1) trace(n);
for (const n of nodes.values()) if (n.next.size % 2) trace(n);
for (const n of nodes.values()) if (n.next.size) trace(n);

function area(ring) {
  let twice = 0;
  for (let i = 1; i < ring.length; i++) {
    const [x, z] = ring[i - 1],
      [u, v] = ring[i];
    twice += x * v - u * z;
  }
  return Math.abs(twice) / 2;
}
const parks = north.parks
  .concat(read("releases/extension.json").parks)
  .filter((r) => area(r) >= 40000 && r.some(([x, z]) => inMap(x, z)))
  .map(simplify)
  .filter((r) => r.length >= 4);

// Install all tiles, including unplayable margins. Each pixel is 100 m
// square, sampled at its centre with the same interpolation as in play.
const hgt = gunzipSync(readFileSync(process.argv[3]));
const field = heightField(readFileSync("public/terrain.bin").buffer);
const [west, east, top, bottom] = extent;
for (let i = page(west); i < page(east); i++)
  for (let j = page(top); j < page(bottom); j++)
    field.install(i, j, heightTile(hgt, i, j).buffer);
const width = (east - west) / 100,
  height = (bottom - top) / 100;
const relief = Buffer.alloc(width * height);
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const metres =
      field.height(west + (i + 0.5) * 100, top + (j + 0.5) * 100) + grid.datum;
    relief[j * width + i] = Math.max(
      0,
      Math.min(255, Math.round((metres - 800) / 6)),
    );
  }
const json = JSON.stringify({
  roads,
  parks,
  relief: relief.toString("base64"),
});
writeFileSync("public/tehran/overview.json", json);
console.log(
  roads.length,
  "arterial chains,",
  parks.length,
  "parks,",
  json.length,
  "bytes",
);
