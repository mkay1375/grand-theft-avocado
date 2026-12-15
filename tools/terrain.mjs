// Extract a lossless window of the same N35E051 tile as the panorama.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { grid, heightField } from "../src/terrain.ts";

const tile = gunzipSync(readFileSync(process.argv[2]));
if (tile.length !== 3601 ** 2 * 2)
  throw Error("Expected one arc-second Skadi N35E051 tile");

const { col, row, width, height, dx, dz, x, z, datum } = grid;
const bytes = Buffer.alloc(width * height * 2);
for (let j = 0; j < height; j++) {
  const start = ((row + j) * 3601 + col) * 2;
  tile.copy(bytes, j * width * 2, start, start + width * 2);
}

// Check the in-game projection and decoder against every source sample.
const field = heightField(bytes.buffer);
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const expected = tile.readInt16BE(((row + j) * 3601 + col + i) * 2);
    const actual = field.height(x + i * dx, z + j * dz) + datum;
    if (expected === -32768 || Math.abs(actual - expected) > 1e-8)
      throw Error("Missing or altered height at " + [col + i, row + j]);
  }
writeFileSync("public/terrain.bin", bytes);
console.log("Verified", width * height, "native Skadi elevations");
