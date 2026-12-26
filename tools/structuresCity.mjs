// Rebuild profiles against the same heights and rounded street vertices the
// game uses. The elevation crop alone only covers the starting district.
import { readFileSync } from "node:fs";
import { playable } from "../src/atlas.ts";
import { page, address } from "../src/pages.ts";
import { heightField } from "../src/terrain.ts";

export const inside = (x, z) => playable.has(address(page(x), page(z)));
export const key = (x, z, u, v) =>
  x < u || (x === u && z < v) ? [x, z, u, v].join() : [u, v, x, z].join();

export function city() {
  const read = (file) => JSON.parse(readFileSync("public/" + file));
  const roads = read("roads.json").concat(read("north.json").roads);
  const terrain = heightField(readFileSync("public/terrain.bin").buffer);
  for (const file of read("tehran/index.json").pages) {
    const [i, j] = file.slice(0, -5).split("_").map(Number);
    const tile = read("tehran/" + file);
    const data = Buffer.from(tile.elevation, "base64");
    terrain.install(i, j, Uint8Array.from(data).buffer);
    roads.push(...tile.roads);
  }
  return { roads, height: terrain.height };
}
