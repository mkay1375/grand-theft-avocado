import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runnerImport } from "vite";
import { address, prepare } from "../src/pages.ts";
import { heightCrop } from "../src/terrain.ts";

// Keep the real page decoder, street index, park queries and terrain field.
// A small atlas fixture allows this test to run before packing the city.
const baseURI = "https://example.github.io/grand-theft-avocado/";
globalThis.document = { baseURI, getElementById: () => null };
globalThis.fetch = async (path) =>
  new Response(readFileSync(new URL("../public/" + path, import.meta.url)));
const {
  module: { streaming, roadsNear, inPark, inside, terrain },
} = await runnerImport("./src/world.ts", {
  plugins: [
    {
      name: "streaming-fixture",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/atlas.ts"))
          return `export const edition="test", playable=new Set([${address(-6, 4)}]);`;
        if (id.endsWith("/src/world.ts"))
          return (
            source +
            '\nexport { inside } from "./streaming"; export { terrain } from "./city";'
          );
      },
    },
  ],
});

let now = 0,
  worker,
  workers = 0;
Object.defineProperty(performance, "now", { value: () => now });
const pending = new Map(),
  requested = new Map();
globalThis.Worker = class {
  constructor(url, options) {
    assert(url.pathname.endsWith("/pageWorker.ts"));
    assert.equal(options.type, "module");
    worker = this;
    workers++;
  }
  postMessage({ i, j, url, retry }) {
    const key = address(i, j);
    assert.equal(url, baseURI + `tehran/${i}_${j}.json?v=test`);
    assert(!pending.has(key), "Duplicate in-flight request");
    pending.set(key, { i, j, retry });
    requested.set(key, { i, j });
    assert(pending.size <= 3, "Too many concurrent page requests");
  }
  terminate() {
    pending.clear();
  }
};

// The road midpoint lies exactly on the boundary of two negative-X pages.
// Only the eastern page owns it. Both pages share the park polygon.
const road = [-10120, 9080, -9880, 9080, 10, "Boundary", 0];
const park = [
  [-10075, 9050],
  [-9925, 9050],
  [-9925, 9150],
  [-10075, 9150],
  [-10075, 9050],
];
function reply({ i, j }, failure) {
  assert(pending.delete(address(i, j)));
  const { width, height } = heightCrop(i, j);
  const elevation = Buffer.alloc(
    width * height * 2,
    Buffer.from([7, 8]),
  ).toString("base64"); // 1800 m
  const data =
    failure === "fetch"
      ? { i, j, error: true }
      : prepare(i, j, {
          roads: i === -5 && j === 4 ? [road] : [],
          parks: (i === -6 || i === -5) && j === 4 ? [park] : [],
          elevation: failure === "corrupt" ? "" : elevation,
        });
  worker.onmessage({ data });
}
function drain() {
  while (pending.size) reply(pending.values().next().value);
}

const home = () => streaming.update(-22, 523);
const west = () => streaming.update(-11000, 9000);
const seamReady = () => streaming.ready(-10000, 9000, 800);
const fallback = terrain.height(-11000, 9000);
home();
assert(inside(-22, 523) && inside(-11000, 9000) && !inside(-25000, 9000));
assert(streaming.ready(-22, 523, 800) && !seamReady());
streaming.update(600, 0);
assert.equal(workers, 0);
streaming.update(900, 900);
assert(streaming.ready(900, 900, 800));
assert.equal(pending.size, 3);

// A failed worker is replaced after the backoff, even when stationary.
worker.onerror();
assert.equal(pending.size, 0);
now += 2499;
streaming.update(900, 900);
assert.equal(workers, 1);
now++;
streaming.update(900, 900);
assert.equal(workers, 2);
const stale = [...pending.values()];
assert.equal(stale.length, 3);
west();
for (const request of stale) reply(request);
assert.equal(streaming.revision, 0);
assert.equal(pending.keys().next().value, address(-6, 4));

// A missing response and a malformed elevation tile must both retry.
while (pending.size) {
  const request = pending.values().next().value;
  const { i, j } = request;
  reply(
    request,
    j === 4 && (i === -5 ? "fetch" : i === -7 ? "corrupt" : undefined),
  );
}
assert.equal(streaming.revision, 7);
assert(streaming.ready(-11000, 9000, 800) && !seamReady());
assert.equal(streaming.cell(-70, 40), undefined);
now += 2499;
west();
assert.equal(pending.size, 0);
now++;
west();
assert.deepEqual(
  new Set(pending.keys()),
  new Set([address(-5, 4), address(-7, 4)]),
);
assert([...pending.values()].every((r) => r.retry));
drain();
assert.equal(streaming.revision, 9);
assert(seamReady());
assert.equal(terrain.height(-11000, 9000), 200);
assert.deepEqual(streaming.cell(-50, 45), [road]);
for (const x of [-10119, -10000, -9881])
  assert.deepEqual(roadsNear(x, 9080, 1), [road]);
assert(inPark(-10001, 9100) && inPark(-9999, 9100) && !inPark(-9900, 9100));

// Recovery evicts distant data and discards answers still in flight.
home();
assert.equal(streaming.revision, 18);
assert.equal(terrain.height(-11000, 9000), fallback);
west();
assert.equal(pending.size, 3);
home();
drain();
assert.equal(streaming.revision, 18);
assert(!seamReady() && !inPark(-10001, 9100));
assert.deepEqual(roadsNear(-10000, 9080, 100), []);

// Traverse the city twice. At most five 2 km pages on each axis can
// intersect the 3.2 km retention margin, regardless of distance driven.
let peak = 0;
for (const z of [12500, 14500]) {
  for (let x = -30000; x < 15000; x += 1000) {
    streaming.update(x, z);
    drain();
    assert(streaming.ready(x, z, 800));
    const live = [...requested.values()].filter(({ i, j }) =>
      streaming.cell(i * 10, j * 10),
    );
    for (const { i, j } of live)
      assert(
        Math.max(
          Math.abs(i * 2000 + 1000 - x),
          Math.abs(j * 2000 + 1000 - z),
        ) <= 4200,
      );
    peak = Math.max(peak, live.length);
  }
}
assert(peak <= 25 && requested.size > 80);
home();
for (const { i, j } of requested.values())
  assert.equal(streaming.cell(i * 10, j * 10), undefined);
console.log("Streaming retries, recovery and seams passed", {
  pages: requested.size,
  peak,
});
