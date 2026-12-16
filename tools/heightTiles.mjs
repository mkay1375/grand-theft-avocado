// Run directly with a path to N35E051.hgt.gz to check the packer and sampler.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  grid,
  heightCrop,
  heightField,
  heightTileSize,
} from "../src/terrain.ts";

// Uncompressed Skadi input and output. No header or byte-order conversion.
export function heightTile(hgt, i, j) {
  if (hgt.length !== 3601 ** 2 * 2)
    throw Error("Expected one arc-second Skadi N35E051 tile");
  const { col, row, width, height } = heightCrop(i, j);
  const bytes = Buffer.alloc(width * height * 2);
  for (let y = 0; y < height; y++) {
    const start = ((row + y) * 3601 + col) * 2;
    hgt.copy(bytes, 2 * y * width, start, start + 2 * width);
  }
  return bytes;
}

if (import.meta.main) {
  const hgt = gunzipSync(readFileSync(process.argv[2]));
  const core = readFileSync("public/terrain.bin");
  const field = heightField(core.buffer);
  const sample = (c, r) => hgt.readInt16BE((r * 3601 + c) * 2);
  // Independent reference in metres. Integrate the linear change in
  // grade from the point where the parabola leaves the incoming ramp.
  function curve(a, b, c, d, spacing) {
    const start = (b - a) / spacing,
      end = (c - b) / spacing;
    const change = end - start;
    const half = 3 + (3 * change ** 2) / (change ** 2 + 0.09 ** 2);
    if (d <= -half) return b + start * d;
    if (d >= half) return b + end * d;
    return b + start * d + (change * (d + half) ** 2) / (4 * half);
  }
  // Independent inverse projection into the full source raster.
  function expected(x, z) {
    const u = (51.434 + x / 90200 - 51) * 3600;
    const v = (36 - 35.805 + z / 111000) * 3600;
    const c = Math.round(u),
      r = Math.round(v);
    const line = (j) =>
      curve(
        sample(c - 1, j),
        sample(c, j),
        sample(c + 1, j),
        (u - c) * grid.dx,
        grid.dx,
      );
    return curve(line(r - 1), line(r), line(r + 1), (v - r) * grid.dz, grid.dz);
  }
  let checks = 0;
  function check(x, z) {
    assert(
      Math.abs(field.height(x, z) + grid.datum - expected(x, z)) < 1e-8,
      "Height at " + [x, z],
    );
    for (const [a, b] of [
      [1, 0],
      [0, 1],
      [-0.6, 0.8],
    ]) {
      const grade = (expected(x + a, z + b) - expected(x - a, z - b)) / 2;
      assert(
        Math.abs(field.grade(x, z, a, b) - grade) < 1e-8,
        "Grade at " + [x, z, a, b],
      );
    }
    checks++;
  }
  assert.equal(heightTileSize, 2000);
  for (const [i, j] of [
    [-14, -3],
    [-9, 13],
    [6, -2],
    [10, 12],
    [3, 2],
    [-4, -3],
  ]) {
    const x = i * 2000,
      z = j * 2000;
    const fallback = field.height(x + 500, z + 500);
    const bytes = heightTile(hgt, i, j);
    field.install(i, j, bytes.buffer);
    const { col, row, width, height } = heightCrop(i, j);
    for (let v = 0; v < height; v++) {
      for (let u = 0; u < width; u++) {
        const raw = sample(col + u, row + v);
        assert.equal(bytes.readInt16BE(2 * (v * width + u)), raw);
        const a = (51 + (col + u) / 3600 - 51.434) * 90200;
        const b = (35.805 - (36 - (row + v) / 3600)) * 111000;
        if (a >= x && a < x + 2000 && b >= z && b < z + 2000) check(a, b);
      }
    }
    // Isolated tile, then a shared edge, then remove the first owner.
    for (let d = 0; d <= 2000; d += 25) {
      check(x + d, z);
      check(x + d, z + 2000);
      check(x, z + d);
      check(x + 2000, z + d);
    }
    field.install(i + 1, j, heightTile(hgt, i + 1, j).buffer);
    check(x + 2000, z + 1000);
    field.remove(i, j);
    check(x + 2000, z + 1000);
    assert.equal(field.height(x + 500, z + 500), fallback);
    assert(Number.isFinite(field.incline(x + 500, z + 500, 0.57).roll));
    field.remove(i + 1, j);
  }
  // Replacing a sampled tile invalidates its cache. A corrupt replacement
  // must leave the last successful install intact.
  const replacement = heightTile(hgt, -9, 5);
  field.install(-9, 5, Buffer.alloc(replacement.length).buffer);
  assert.equal(field.height(-17000, 11000), -grid.datum);
  field.install(-9, 5, replacement.buffer);
  check(-17000, 11000);
  replacement.writeInt16BE(-32768);
  assert.throws(() => field.install(-9, 5, replacement.buffer), /Missing/);
  check(-17000, 11000);
  const start = field.height(-22, 523);
  field.install(-1, 0, heightTile(hgt, -1, 0).fill(0).buffer);
  assert.equal(field.height(-22, 523), start);
  assert.throws(() => field.install(0, 0, new ArrayBuffer(2)), /Invalid/);
  assert.throws(() => heightTile(hgt, -40, 0), /outside/);
  console.log(
    "Verified",
    checks,
    "heights and three gradients each, tile seams, overlap and eviction",
  );
}
