import assert from "node:assert/strict";
import { RideCamera } from "../src/rideCamera.ts";

const ride = new RideCamera();
const d = 6.96;
const plane = (x, z) => 0.13 * x - 0.07 * z;
for (const [x, z, a] of [
  [-22, 523, -0.05],
  [1230, -816, Math.PI],
  [-22, 523, 1.53],
]) {
  const dx = Math.sin(a) * d,
    dz = Math.cos(a) * d;
  ride.sample(plane, x, plane(x, z), z, dx, dz);
  assert(Math.abs(ride.eye - plane(x + dx, z + dz)) < 1e-10);
  assert(Math.abs(ride.target - plane(x, z)) < 1e-10);
}

// On a jump keep the car framed without lifting the eye by the entire gap.
ride.sample(plane, 0, 2, 0, d, 0);
assert.equal(ride.target, 2);
assert(ride.eye > plane(d, 0) && ride.eye < plane(d, 0) + 2);
ride.sample(plane, 0, 0, 0, d, 0);
assert(Math.abs(ride.eye - plane(d, 0)) < 1e-10);

// Cross a 10 m vertical curve at 90 km/h with and without camera smoothing.
function peaks(filter, grade) {
  const height = (x) => grade * (x < -5 ? 0 : x > 5 ? x : (x + 5) ** 2 / 20);
  let angle = 0,
    eye = 0,
    speed = 0,
    pitchRate = 0,
    acceleration = 0;
  for (let x = -20; x < 30; x += 25 / 60) {
    ride.sample(height, x, height(x), 0, -d, 0);
    const y = filter ? ride.eye : height(x - d);
    const pitch = Math.atan2(y - (filter ? ride.target : height(x)), d);
    const v = (y - eye) * 60;
    pitchRate = Math.max(pitchRate, Math.abs(pitch - angle) * 60);
    acceleration = Math.max(acceleration, Math.abs(v - speed) * 60);
    angle = pitch;
    eye = y;
    speed = v;
  }
  return { pitchRate, acceleration };
}
for (const grade of [0.13, -0.13]) {
  const raw = peaks(false, grade);
  const smooth = peaks(true, grade);
  assert(smooth.pitchRate < raw.pitchRate * 0.8);
  assert(smooth.acceleration < raw.acceleration * 0.9);
}
ride.sample((x) => -10 * Math.abs(x), 0, 0, 0, d, 0);
assert(Math.abs(ride.target) <= 0.3);
console.log("Chase camera grade, relocation, crest and dip checks passed");
