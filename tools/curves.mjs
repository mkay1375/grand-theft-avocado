import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grid, heightField } from "../src/terrain.ts";

const { width, height, dx, dz } = grid;
const close = (a, b, eps = 1e-8) =>
  assert(Math.abs(a - b) < eps, a + " vs " + b);

// Two independent breaks. East goes from flat to uphill, south from
// uphill to downhill. The resulting arcs cross at one source sample.
const bytes = Buffer.alloc(width * height * 2);
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const y = 4 * Math.max(0, i - 100) - 2 * Math.abs(j - 100);
    bytes.writeInt16BE(grid.datum + y, (j * width + i) * 2);
  }
const test = heightField(bytes.buffer);
const x = grid.x + 100 * dx,
  z = grid.z + 100 * dz;
let last = 0;
const gradient = { dx: 0, dz: 0 };
for (let i = -400; i <= 400; i++) {
  const d = i / 20;
  const y = test.height(x + d, z + d, gradient);
  assert(gradient.dx >= last - 1e-9 && gradient.dx <= 4 / dx + 1e-9);
  assert(gradient.dx - last < 0.001);
  assert(Math.abs(gradient.dz) <= 2 / dz + 1e-9);
  if (Math.abs(d) > 6) {
    close(y, (4 * Math.max(0, d)) / dx - (2 * Math.abs(d)) / dz);
    close(gradient.dx, d < 0 ? 0 : 4 / dx);
    close(gradient.dz, d < 0 ? 2 / dz : -2 / dz);
  }
  last = gradient.dx;
}
close(test.grade(x, z, 1, 0), 2 / dx);
close(test.grade(x, z, 0, 1), 0);

const field = heightField(readFileSync("public/terrain.bin").buffer);
const load = (i, j) => {
  const page = JSON.parse(
    readFileSync("public/tehran/" + i + "_" + j + ".json"),
  );
  field.install(
    i,
    j,
    Uint8Array.from(Buffer.from(page.elevation, "base64")).buffer,
  );
};
// Check the analytical normals against both height derivatives, including
// the varying-width term where the curves overlap on uneven terrain.
function check(a, b) {
  const h = 0.0001;
  const y = field.height(a, b, gradient);
  close(
    gradient.dx,
    (field.height(a + h, b) - field.height(a - h, b)) / (2 * h),
    1e-5,
  );
  close(
    gradient.dz,
    (field.height(a, b + h) - field.height(a, b - h)) / (2 * h),
    1e-5,
  );
  return [y, gradient.dx, gradient.dz];
}
for (let i = 0; i < 4000; i++)
  check(-4000 + ((i * 421) % 8000), -2500 + ((i * 167) % 5000));
// The resident crop ends inside page -4/0. Travel between it and the
// streamed west neighbour, then verify both owners agree in the padding.
load(-4, 0);
for (const a of [grid.x, grid.x + dx / 2, -8000])
  for (let b = 0; b <= 2000; b += 10) check(a, b);
const edge = () => Array.from({ length: 101 }, (_, i) => check(-8000, 20 * i));
const old = edge();
load(-5, 0);
field.remove(-4, 0);
edge().forEach((row, i) => row.forEach((value, k) => close(value, old[i][k])));

// The old two-metre grade window snapped by 1.53 degrees per frame at
// this break on Shariati. Check the original ramps on both sides too.
let previous,
  peak = 0;
const yaw = Math.atan2(-1, 18);
for (let d = 0; d < 26; d += 25 / 60) {
  const { pitch, forward } = field.incline(
    -10 - Math.sin(yaw) * d,
    169 - Math.cos(yaw) * d,
    yaw,
  );
  if (previous !== undefined)
    peak = Math.max(peak, (Math.abs(pitch - previous) * 180) / Math.PI);
  if (!d) assert(Math.abs(forward) < 0.002);
  previous = pitch;
}
assert(peak < 0.35 && Math.tan(previous) > 0.124);
close(field.height(-450, -201) - field.height(-22, 523), 40.0211206328);
console.log(
  "Vertical curves, grades, normals and seams passed. Peak Shariati pitch step at 90 km/h and 60 Hz:",
  peak,
);
