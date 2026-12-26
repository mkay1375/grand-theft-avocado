import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { runnerImport } from "vite";
import { blocked } from "../src/footprintClearance.ts";
const {
  module: { inPhysicsRange, sceneryCollider },
} = await runnerImport("./src/sceneryPhysics.ts");

await R.init();
const {
  module: { sidewalks },
} = await runnerImport("./src/sidewalks.ts");

// An L-shaped building with an enclosed courtyard in its longer wing.
// Coordinates are absolute, even when the bounding box is rotated.
const rings = [
  [
    [-30, -20],
    [30, -20],
    [30, 0],
    [-6, 0],
    [-6, 20],
    [-30, 20],
  ],
  [
    [-24, -14],
    [-24, 14],
    [-12, 14],
    [-12, -14],
  ],
];
const base = {
  x: 0,
  y: -194,
  z: 0,
  a: 0,
  w: 60,
  d: 40,
  h: 16,
  hp: 280,
  kind: "building",
  mapId: 0,
  footprint: rings,
};
assert(blocked(-27, 0, base, 0));
assert(blocked(-30.75, 0, base, 0.8)); // implicit closing edge
assert(!blocked(-18, 0, base, 3));
assert(blocked(-12.5, 0, base, 0.8));
assert(!blocked(10, 7, base, 3));
assert(blocked(10, 2, base, 3) && !blocked(10, 2, base, 0.8));
assert(!blocked(30.6, 0.6, base, 0.8));
assert(blocked(30.5, 0.5, base, 0.8));
assert(!blocked(-27, 0, { ...base, hp: 0 }, 3));

const road = [[-28, 5, 28, 5, 6, "", 0]];
const paths = sidewalks(road, 0.335, [base], base, 100);
assert.equal(paths.length, 4);
assert.equal(paths.filter((p) => p.x < -20 && p.x + p.length < -12).length, 2);
assert.equal(paths.filter((p) => p.x > -6 && p.length > 30).length, 2);
const cleared = sidewalks(road, 0.335, [{ ...base, hp: 0 }], base, 100);
assert(cleared.length === 2 && cleared.every((p) => p.length === 56));

// A long, narrow mapped rectangle reaches the physics window even when
// its centre is well beyond it. Ordinary scenery keeps the old window.
const box = {
  ...base,
  footprint: undefined,
  x: 310,
  a: Math.PI / 2,
  w: 12,
  d: 340,
};
assert(inPhysicsRange(box, 0, 0));
assert(!inPhysicsRange(box, -10, 0));
assert(!inPhysicsRange({ ...box, mapId: undefined }, 0, 0));
assert(blocked(145, 0, box, 0));
assert(!blocked(145, 7, box, 0.8));
assert.equal(sceneryCollider(box, 10).shape.type, R.ShapeType.Cuboid);

const close = (value, expected) =>
  assert(Math.abs(value - expected) < 0.01, value + " != " + expected);
for (const [x, z, a] of [
  [0, 0, 0],
  [-20954.5, 17611.25, 0.61],
]) {
  const c = Math.cos(a),
    s = Math.sin(a);
  const dir = (u, v, y = 0) => ({ x: c * u + s * v, y, z: c * v - s * u });
  const pos = (u, v, y = 1) => ({
    x: x + c * u + s * v,
    y: base.y + y,
    z: z + c * v - s * u,
  });
  const footprint = rings.map((ring) =>
    ring.map(([u, v]) => {
      const p = pos(u, v);
      return [p.x, p.z];
    }),
  );
  const lot = { ...base, x, z, a, footprint };
  const world = new R.World(dir(0, 0));
  // The downhill footing would normally reach 14 m beneath the floor.
  // A tunnel ceiling limits the same polygon to 2 m at both orientations.
  for (const [foundation, depth] of [
    [undefined, 14],
    [2, 2],
  ]) {
    const test = world.createCollider(
      sceneryCollider({ ...lot, footing: 14, foundation }, 10),
    );
    world.step();
    const hit = world.castRay(
      new R.Ray(pos(10, -5, -20), dir(0, 0, 1)),
      30,
      true,
    );
    assert.equal(hit?.collider, test);
    close(hit.timeOfImpact, 20 - depth);
    world.removeCollider(test, true);
  }
  const wall = world.createCollider(sceneryCollider(lot, 10));
  assert.equal(world.colliders.len(), 1);
  assert.equal(wall.shapeType(), R.ShapeType.Compound);
  world.step();
  for (let u = -35; u <= 35; u += 2)
    for (let v = -25; v <= 25; v += 2) {
      const p = pos(u, v);
      assert.equal(
        wall.containsPoint(p),
        blocked(p.x, p.z, lot, 0),
        [u, v].join(","),
      );
    }
  function trace(origin, direction) {
    const hit = world.castRayAndGetNormal(
      new R.Ray(origin, direction),
      100,
      true,
    );
    assert.equal(hit?.collider, wall);
    return hit.timeOfImpact;
  }
  close(trace(pos(-18, 0), dir(1, 0)), 6);
  close(trace(pos(10, 10), dir(0, -1)), 10);
  close(trace(pos(10, -5, 30), dir(0, 0, -1)), 14);
  close(trace(pos(10, -5, -20), dir(0, 0, 1)), 10);
  assert(!world.castRay(new R.Ray(pos(-18, 0), dir(0, 0, 1)), 100, true));
  assert(!world.castRay(new R.Ray(pos(10, 10), dir(1, 0)), 100, true));

  // Test the actual car and walking shapes against the courtyard wall.
  const rotation = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
  for (const [shape, halfWidth] of [
    [new R.Cuboid(1, 0.68, 2.25), 1],
    [new R.Capsule(0.57, 0.3), 0.3],
  ]) {
    const hit = world.castShape(
      pos(-18, 0),
      rotation,
      dir(1, 0),
      shape,
      0,
      10,
      true,
    );
    assert.equal(hit?.collider, wall);
    close(hit.time_of_impact, 6 - halfWidth);
  }
  // Drive into the courtyard corner. Simultaneous contact with different
  // faces must still yield a single damage event for the entire building.
  const events = new R.EventQueue(true);
  const start = pos(-18, 0);
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setRotation(rotation)
      .lockRotations()
      .setCcdEnabled(true),
  );
  const car = world.createCollider(
    R.ColliderDesc.cuboid(1, 0.68, 2.25).setActiveEvents(
      R.ActiveEvents.COLLISION_EVENTS,
    ),
    body,
  );
  body.setLinvel(dir(20, 47), true);
  let collisions = 0;
  for (let i = 0; i < 25; i++) {
    world.step(events);
    events.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      assert([a, b].includes(wall.handle) && [a, b].includes(car.handle));
      collisions++;
    });
  }
  assert.equal(collisions, 1);
  const p = body.translation();
  // Friction can stop one side slightly short when the other hits first.
  const u = (p.x - x) * c - (p.z - z) * s;
  const v = (p.x - x) * s + (p.z - z) * c;
  assert(u >= -13.1 && u <= -12.99);
  assert(v >= 11.65 && v <= 11.76);
  world.removeRigidBody(body);
  events.free();
  world.removeCollider(wall, true);
  world.step();
  assert.equal(world.colliders.len(), 0);
  assert(!world.castRay(new R.Ray(pos(10, 10), dir(0, -1)), 100, true));
  world.free();
}
console.log(
  "Mapped lot clearance, sidewalks, Rapier sweeps, ray hits and removal passed",
);
