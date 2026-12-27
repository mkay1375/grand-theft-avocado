import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Matrix,
  Quaternion,
  Vector3,
} from "@babylonjs/core/Maths/math.vector.js";
import { suspension } from "../src/suspension.ts";
import { Airtime } from "../src/airtime.ts";
import { Rollover } from "../src/rollover.ts";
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
// A rounded crest and its mirror image. Use the same wheelbase and
// alternate LODs to catch tyres that keep tracking the ground in flight.
function traverse(speed, sign, grade = 0, bank = 0, distance = 110) {
  // Change only the landing zone so the launch is identical.
  const height = (x, z) =>
    sign * 0.1 * (Math.abs(z) > 5 ? -Math.abs(z) : -2.5 - (z * z) / 10) +
    grade * Math.max(0, -z - 12) +
    bank * x * Math.min(1, Math.max(0, (-z - 6) / 5));
  let reads = 0;
  const pivot = node();
  const roll = new Rollover(pivot, 0.945, 0.63);
  const meter = new Airtime();
  const rig = suspension(
    body,
    chassis,
    wheels,
    (x, z) => {
      reads++;
      return height(x, z);
    },
    undefined,
    roll,
  );
  const air = [],
    landings = [];
  let launches = 0,
    compression = 0,
    peak = 0;
  const response = [],
    impacts = [],
    payouts = [];
  let first;
  rig.setTyreImpact((x, y, z) => {
    impacts.push({ x, axle: Math.sign(z - body.position.z) });
  });
  for (let i = 0; (i * speed) / 60 < distance; i++) {
    const z = 20 - (i * speed) / 60;
    const floor = height(0, z);
    body.position.set(0, floor, z);
    body.rotation.set(
      Math.atan((height(0, z - 1) - height(0, z + 1)) / 2),
      0,
      Math.atan((height(1, z) - height(-1, z)) / 2),
    );
    if (!i) rig.reset();
    reads = 0;
    const wasAirborne = rig.airborne;
    rig.update(1 / 60, 0, 0, i % 2);
    assert.equal(reads, 4);
    assert(body.position.y >= floor);
    const payout = meter.step(1 / 60, rig.airborne);
    if (payout) payouts.push(payout);
    if (rig.landing) {
      assert(
        wasAirborne && !rig.airborne && rig.landing > 0 && rig.landing <= 1,
      );
      landings.push(rig.landing);
      assert(
        chassis.position.y < -0.002,
        "Delayed compression at first contact",
      );
      assert(
        (rig.traction > 0 || roll.active) && rig.traction <= impacts.length / 4,
      );
      assert.equal(rig.cameraOffset(0), chassis.position.y);
      first = {
        touches: impacts.length,
        roll: body.rotation.z + chassis.rotation.z,
        clearance: rig.clearance,
      };
    }
    if (rig.airborne) {
      assert.equal(rig.traction, 0);
      if (!wasAirborne) launches++;
      air.push(body.position.y);
      peak = Math.max(peak, rig.clearance);
      for (const w of wheels.filter((w) => w.level === i % 2))
        assert(Math.abs(w.pivot.position.y - w.radius + 0.055) < 1e-8);
    } else if (air.length) {
      compression = Math.max(compression, -chassis.position.y);
      if (!rig.clearance) response.push(chassis.position.y);
    }
  }
  assert.equal(rig.traction, roll.active ? 0 : 1);
  assert.equal(rig.cameraOffset(0), 0);
  assert.equal(rig.clearance, 0);
  assert(!rig.airborne);
  assert(
    Math.abs(chassis.position.y) < 0.001,
    "Springs failed to settle after landing",
  );
  for (let i = 2; i < air.length; i++) {
    const acceleration = (air[i] - 2 * air[i - 1] + air[i - 2]) * 60 ** 2;
    assert(Math.abs(acceleration + 9.81) < 1e-6, "Non-ballistic trajectory");
  }
  assert.equal(landings.length, launches, "Expected one thump per jump");
  assert.equal(
    impacts.length,
    4 * launches,
    "Repeated or missing tyre impacts",
  );
  return {
    launches,
    peak,
    compression,
    force: landings[0],
    response,
    first,
    impacts,
    payouts,
    air,
    roll,
  };
}
assert.equal(traverse(11, 1).launches, 0, "Slow car left the road");
assert.equal(traverse(42, -1).launches, 0, "Dip launched the car");
const fast = traverse(42, 1);
assert.equal(fast.launches, 1);
const short = traverse(28, 1);
assert(fast.peak > short.peak && fast.compression > 0.03);
assert(fast.force > short.force, "Larger jump needs a stronger landing");
assert(fast.compression > short.compression && fast.compression <= 0.075);
for (const { response, compression } of [short, fast]) {
  const bottom = response.indexOf(-compression);
  assert(bottom >= 2 && bottom <= 6, "Springs bottomed out abruptly");
  const rebound = Math.max(...response);
  assert(rebound < 0.001, "Uncontrolled rebound");
  assert(
    response.slice(36).every((y) => Math.abs(y) < 0.002),
    "Cabin kept bouncing",
  );
}
// A banked landing loads just one rear tyre first, before the body
// reaches the support plane. Mirroring the camber reverses the roll.
for (const side of [-1, 1]) {
  const { first, impacts } = traverse(28, 1, 0, side * 0.04);
  assert.equal(first.touches, 1);
  assert(first.clearance > 0.055 && first.roll * side > 0.003);
  assert.equal(Math.sign(impacts[0].x), side);
  assert.equal(impacts[0].axle, 1);
}
const uphill = traverse(28, 1, 0.16);
assert.equal(uphill.peak, short.peak);
assert.equal(uphill.impacts[0].axle, -1);
assert(uphill.force > short.force && uphill.compression > short.compression);
for (const speed of [42, 50, 60, 65]) {
  const hard = traverse(speed, 1, 0, 0, 265);
  assert.equal(hard.launches, 1, "Springs launched the car twice");
  assert.deepEqual(hard.payouts, [Math.floor(hard.air.length / 6) * 20_000]);
  assert(!hard.roll.active);
  assert(Math.max(...hard.response) < 0.002, "Cabin bounced above rest");
}
// A steep crossfall can trip one side on a hard landing. Mirroring the
// road reverses the moment while still producing one landing and payout.
for (const side of [-1, 1]) {
  const banked = traverse(50, 1, 0, side * 0.2, 320);
  assert.equal(banked.roll.angle, (side * Math.PI) / 2);
  assert(banked.roll.resting);
  assert.equal(banked.launches, 1);
  assert.equal(banked.payouts.length, 1);
}
console.log(
  "Tyre contact, landing loads, grip, settling, interpolation and reset passed",
);
