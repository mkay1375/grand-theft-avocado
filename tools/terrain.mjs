// Extract a lossless window of the same N35E051 tile as the panorama.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { grid, heightField } from "../src/terrain.ts";

const tile = gunzipSync(readFileSync(process.argv[2]));
if (tile.length !== 3601 ** 2 * 2)
  throw Error("Expected one arc-second Skadi N35E051 tile");

const { col, row, width, height, datum } = grid;
const bytes = Buffer.alloc(width * height * 2);
for (let j = 0; j < height; j++) {
  const start = ((row + j) * 3601 + col) * 2;
  tile.copy(bytes, j * width * 2, start, start + width * 2);
}

// Compute world coordinates independently from HGT longitude/latitude and
// the same street origin as tools/roads.mjs. Check both heights and grades.
const field = heightField(bytes.buffer);
const dx = 90200 / 3600,
  dz = 111000 / 3600;
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const offset = ((row + j) * 3601 + col + i) * 2;
    const expected = tile.readInt16BE(offset);
    const x = (51 + (col + i) / 3600 - 51.434) * 90200;
    const z = (35.805 - (36 - (row + j) / 3600)) * 111000;
    if (
      expected === -32768 ||
      bytes.readInt16BE((j * width + i) * 2) !== expected
    )
      throw Error("Missing or altered height at " + [col + i, row + j]);
    // At cell centres, beyond both transition bands, the original
    // bilinear height and rise/run along both axes must be exact.
    if (i + 1 === width || j + 1 === height) continue;
    const east = tile.readInt16BE(offset + 2),
      south = tile.readInt16BE(offset + 3601 * 2),
      corner = tile.readInt16BE(offset + 3602 * 2);
    const a = x + dx / 2,
      b = z + dz / 2;
    if (
      Math.abs(
        field.height(a, b) + datum - (expected + east + south + corner) / 4,
      ) > 1e-8 ||
      Math.abs(
        field.grade(a, b, 1, 0) - (east + corner - expected - south) / (2 * dx),
      ) > 1e-8 ||
      Math.abs(
        field.grade(a, b, 0, 1) - (south + corner - expected - east) / (2 * dz),
      ) > 1e-8
    )
      throw Error("Incorrect cell height or grade at " + [col + i, row + j]);
  }
writeFileSync("public/terrain.bin", bytes);
console.log(
  "Verified",
  width * height,
  "native Skadi elevations and cell centre grades",
);
