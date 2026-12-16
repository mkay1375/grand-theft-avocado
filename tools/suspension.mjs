import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Matrix,
  Quaternion,
  Vector3,
} from "@babylonjs/core/Maths/math.vector.js";
import { suspension } from "../src/suspension.ts";
import { heightField } from "../src/terrain.ts";

const terrain = heightField(readFileSync("public/terrain.bin").buffer);
const node = () => ({ position: Vector3.Zero(), rotation: Vector3.Zero() });
const body = node(),
  chassis = node();
// Two detail levels with unequal front and rear tyre radii and tracks.
const wheels = Array.from({ length: 8 }, (_, i) => {
  const corner = i % 4,
    front = corner < 2;
  const radius = front ? 0.335 : 0.35;
  const pivot = node();
  pivot.position.set(
    (corner % 2 ? 1 : -1) * (front ? 0.772 : 0.785),
    radius,
    front ? -1.24 : 1.22,
  );
  return { pivot, radius, corner, level: Math.floor(i / 4) };
});
let samples = 0;
const ride = suspension(body, chassis, wheels, (x, z) => {
  samples++;
  return terrain.height(x, z);
});
function place(x, z, yaw) {
  const { pitch, roll } = terrain.incline(x, z, yaw);
  body.position.set(x, terrain.height(x, z), z);
  body.rotation.set(pitch, yaw, roll);
}

function contacts(level) {
  const transform = Matrix.Compose(
    Vector3.One(),
    Quaternion.FromEulerVector(body.rotation),
    body.position,
  );
  for (const w of wheels) {
    if (w.level !== level) continue;
    const bottom = w.pivot.position.clone();
    bottom.y -= w.radius;
    const { x, y, z } = Vector3.TransformCoordinates(bottom, transform);
    assert(Math.abs(y - terrain.height(x, z)) < 0.002, "Tyre missed asphalt");
  }
}

const pose = () => [
  chassis.position.y,
  chassis.rotation.x,
  chassis.rotation.z,
  ...wheels.map((w) => w.pivot.position.y),
];
place(-22, 523, -0.05);
ride.reset();
const parked = pose();
contacts(0);
assert(
  Math.abs(parked[3] - parked[4]) > 0.001 &&
    Math.abs(parked[5] - parked[6]) > 0.001,
  "Suspension locked an axle",
);

// Traverse the Shariati grade break at 90 km/h. Only four height reads
// per physics tick regardless of LOD count or interpolated draw calls.
let maxPitchLag = 0,
  maxCompression = 0;
for (let tick = 0; tick < 90; tick++) {
  const z = 174 - (tick * 25) / 60;
  place(-10 + (169 - z) / 18, z, -Math.atan(1 / 18));
  if (!tick) ride.reset();
  samples = 0;
  ride.update(1 / 60, 0, 0, tick % 2);
  contacts(tick % 2);
  const fixed = pose();
  maxPitchLag = Math.max(maxPitchLag, -chassis.rotation.x);
  maxCompression = Math.max(maxCompression, -chassis.position.y);
  ride.present(0.75);
  ride.present(0.25);
  ride.present(0);
  assert.deepEqual(pose(), fixed);
  assert.equal(samples, 4);
}
assert(maxPitchLag > 0.005 && maxPitchLag < 0.06);
assert(maxCompression > 0.002 && maxCompression < 0.065);

// Teleporting resets both interpolation endpoints and damper velocity.
place(-22, 523, -0.05);
ride.reset();
ride.present(0.5);
contacts(1);
for (let i = 0; i < 18; i++) ride.update(1 / 60, 8, -0.02, 0);
assert(
  chassis.position.y < 0 &&
    chassis.rotation.x > 0.01 &&
    chassis.rotation.z < -0.01,
);
for (let i = 0; i < 120; i++) ride.update(1 / 60, 0, 0, 0);
for (const [i, v] of pose().slice(0, 7).entries())
  assert(Math.abs(v - parked[i]) < 1e-8, "Springs failed to settle");
// Constant climb should not leave the cabin pitched back or squatting.
const hill = suspension(body, chassis, wheels, (_, z) => -0.15 * z);
body.rotation.set(Math.atan(0.15), 0, 0);
for (let i = 0; i < 180; i++) {
  body.position.set(0, (0.15 * i) / 2, -i / 2);
  hill.update(1 / 60, 0, 0, 0);
}
assert(
  Math.abs(chassis.rotation.x) < 1e-8 && Math.abs(chassis.position.y) < 1e-8,
);
for (const w of wheels.filter((w) => w.level === 0))
  assert(Math.abs(w.pivot.position.y - w.radius) < 1e-8);
console.log("Wheel contact, suspension travel, interpolation and reset passed");
