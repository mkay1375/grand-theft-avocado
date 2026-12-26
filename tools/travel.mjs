import { footprintFixture } from "./footprintFixture.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { prepare } from "../src/pages.ts";

// Drive the real streamer one worker response at a time using shipped data.
const base = new URL("../public/", import.meta.url);
globalThis.document = { baseURI: base.href, getElementById: () => null };
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url, base)));
const pending = [];
globalThis.Worker = class {
  postMessage(request) {
    pending.push({ worker: this, ...request });
    assert(pending.length <= 3);
  }
};
function reply(fail = false) {
  const { worker, i, j, url } = pending.shift();
  const data = fail
    ? { i, j, error: true }
    : {
        ...prepare(i, j, JSON.parse(readFileSync(new URL(url)))),
        footprints: footprintFixture(i, j),
      };
  worker.onmessage({ data });
}
function drain() {
  while (pending.length) reply();
}

const {
  module: {
    prepareTravel,
    pharmacySpawn,
    servicePoints,
    nearbyService,
    onStreet,
    streaming,
    roadsNear,
    stops,
    near,
    terrain,
    thingsNear,
  },
} = await runnerImport("./src/travel.ts", {
  plugins: [
    {
      name: "travel-fixture",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/travel.ts"))
          return (
            source +
            `
            export { streaming, roadsNear, thingsNear, servicePoints, onStreet };
            export { nearbyService } from "./servicePoints";
            export { stops } from "./routes";
            export { near, terrain } from "./city";
          `
          );
      },
    },
  ],
});

const signal = new AbortController().signal;
streaming.update(-22, 523);
for (const { name, node } of stops) {
  // Even an active checkpoint must offer a nearby spot outside the reward zone.
  const distance = (x, z) => Math.hypot(node.x - x, node.z - z);
  const trip = prepareTravel(node, (x, z) => distance(x, z) < 25, signal);
  drain();
  const { x, z, a } = await trip;
  assert(distance(x, z) >= 25 && distance(x, z) <= 60, name);
  assert(streaming.ready(x, z, 800), name);
  assert(
    roadsNear(x, z, 1).some((road) => {
      const [u, v, p, q, , , oneWay] = road;
      if (near(x, z, road) > 1e-6) return false;
      const alignment = Math.cos(a - Math.atan2(u - p, v - q));
      return Math.abs(alignment) > 0.999 && oneWay * alignment >= 0;
    }),
    name,
  );
  streaming.update(x, z);
  drain();
  const spot = pharmacySpawn(node, node);
  assert(spot, "No pharmacy spawn near " + name);
  const roads = roadsNear(spot.x, spot.z, 205);
  const services = servicePoints(thingsNear(spot.x, spot.z, 180), roads);
  assert.equal(nearbyService(services, spot, false)?.kind, "pharmacy", name);
  assert(!onStreet(spot.x, spot.z, roads), name);
  assert(distance(spot.x, spot.z) >= 25, name);
  assert(streaming.ready(spot.x, spot.z, 800), name);
}

// Prefer the closest door even if another shop is nearer. A destroyed
// pharmacy must immediately stop being a respawn destination.
const home = { x: -22, z: 523 };
const services = servicePoints(
  thingsNear(home.x, home.z, 205),
  roadsNear(home.x, home.z, 205),
);
const distance = (p) => Math.hypot(p.x - home.x, p.z - home.z);
const nearest = services
  .filter((p) => p.kind === "pharmacy")
  .sort((a, b) => distance(a) - distance(b))[0];
const respawn = () => pharmacySpawn(home, stops[0].node);
assert.equal(nearbyService(services, respawn(), false), nearest);
const hp = nearest.lot.hp;
nearest.lot.hp = 0;
const alternate = respawn();
assert(
  alternate && Math.hypot(alternate.x - nearest.x, alternate.z - nearest.z) > 8,
);
nearest.lot.hp = hp;

// Start from a streamed district. Partial loads, failures, cancellation
// and late arrivals must leave the original position safe to resume.
const origin = stops.at(-1).node;
const destination = stops.at(-3).node;
const height = terrain.height(origin.x, origin.z);
const free = () => false;
for (const cancel of [true, false]) {
  const controller = new AbortController();
  const trip = prepareTravel(destination, free, controller.signal);
  reply();
  assert(streaming.ready(origin.x, origin.z, 800));
  if (cancel) controller.abort();
  else reply(true);
  await assert.rejects(
    trip,
    cancel ? { name: "AbortError" } : /Could not load/,
  );
  drain();
  assert(!streaming.ready(destination.x, destination.z, 800));
  assert(streaming.ready(origin.x, origin.z, 800));
  assert.equal(terrain.height(origin.x, origin.z), height);
}
const retry = prepareTravel(destination, free, signal);
drain();
const arrival = await retry;
assert.equal(arrival.x, destination.x);
assert.equal(arrival.z, destination.z);
streaming.update(arrival.x, arrival.z);
drain();
// Force a collision at the selected node. The next clear spot must be
// outside the building, even when no other actors are nearby.
const wall = thingsNear(arrival.x, arrival.z, 25).find(
  (o) => o.kind === "building",
);
wall.x = arrival.x;
wall.z = arrival.z;
const fallback = await prepareTravel(destination, free, signal);
assert(
  Math.hypot(fallback.x - wall.x, fallback.z - wall.z) >
    Math.min(wall.w, wall.d) / 2 + 2.5,
);
await assert.rejects(
  prepareTravel(destination, () => true, signal),
  /No clear road/,
);
await assert.rejects(
  prepareTravel({ x: 100000, z: 0 }, free, signal),
  /inside Tehran/,
);
console.log(
  "Fast travel, pharmacy spawns, clearance and interrupted trips passed",
  {
    stops: stops.length,
  },
);
