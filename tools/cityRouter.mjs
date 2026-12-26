import { gzipSync } from "node:zlib";
import { roadGraph } from "../src/roadGraph.ts";
import { replacements } from "../src/structureTypes.ts";
import { routeArrays } from "../src/cityGraph.ts";

function extent(roads, spans = []) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  function include(x, z, u, v) {
    if (![x, z, u, v].every(Number.isInteger))
      throw Error("Expected whole-metre road coordinates");
    left = Math.min(left, x, u);
    right = Math.max(right, x, u);
    top = Math.min(top, z, v);
    bottom = Math.max(bottom, z, v);
  }
  for (const [x, z, u, v] of roads) include(x, z, u, v);
  for (const { x, z, u, v, a, b, kind } of spans) {
    if (kind === "foot") continue;
    include(x, z, u, v);
    if (![a, b].every((id) => Number.isInteger(id) && id >= 0 && id <= 65535))
      throw Error("Invalid route layer key");
  }
  if (right - left > 65535 || bottom - top > 65535)
    throw Error("Road coordinates exceed the Tehran routing grid");
  return [left, right, top, bottom];
}

export function connectedNodes(roads, spans = []) {
  const replaced = replacements(spans);
  const { network, closestConnected } = roadGraph(
    roads.filter((r) => !replaced(r)),
    extent(roads, spans),
    spans,
  );
  const { component } = closestConnected(0, 0);
  return network.filter((n) => n.component === component);
}

// Reuse the original street graph offline. Keep only the largest connected
// component so even a destination on an isolated access road is reachable.
export function packRoutes(roads, spans = [], onConnected) {
  const nodes = connectedNodes(roads, spans);
  onConnected?.(nodes);
  return packNodes(nodes);
}
export function packNodes(nodes) {
  const ids = new Uint32Array(nodes.at(-1).id + 1);
  let edges = 0,
    left = Infinity,
    top = Infinity;
  for (const [i, node] of nodes.entries()) {
    ids[node.id] = i;
    edges += node.next.length;
    left = Math.min(left, node.x);
    top = Math.min(top, node.z);
  }

  const count = nodes.length;
  const bytes = new ArrayBuffer(20 + count * 7 + 4 * edges);
  new Int32Array(bytes, 0, 5).set([2, count, edges, left, top]);
  const { xy, links, layers, flags } = routeArrays(bytes);
  let k = 0;
  for (const [i, node] of nodes.entries()) {
    if (node.next.length > 127)
      throw Error("Too many roads at " + [node.x, node.z]);
    xy[2 * i] = node.x - left;
    xy[2 * i + 1] = node.z - top;
    layers[i] = node.layer ?? 0;
    flags[i] = node.next.length | (node.main ? 128 : 0);
    for (const neighbor of node.next) links[k++] = ids[neighbor.id] - i;
  }
  return gzipSync(bytes);
}

if (import.meta.main) {
  const { default: assert } = await import("node:assert/strict");
  const { readFileSync } = await import("node:fs");
  const { cityGraph } = await import("../src/cityGraph.ts");
  const read = (name) =>
    JSON.parse(readFileSync(new URL("../public/" + name, import.meta.url)));
  const roads = read("roads.json").concat(read("north.json").roads);
  const reference = roadGraph(roads, extent(roads));
  const data = packRoutes(roads);

  async function unpack(data) {
    const stream = new Response(data).body.pipeThrough(
      new DecompressionStream("gzip"),
    );
    return cityGraph(await new Response(stream).arrayBuffer());
  }
  const path = await unpack(data);
  const weight = (points) =>
    points
      .slice(1)
      .reduce(
        (sum, p, i) =>
          sum +
          Math.hypot(p.x - points[i].x, p.z - points[i].z) *
            (p.main ? 1 : 1.75),
        0,
      );

  // Repeat, deviate and change goal. All hops must follow real edges with
  // the same total forward cost as the local A* even if paths tie.
  const trips = [
    [-22, 523, 5888, 2071],
    [-4254, 1365, 5888, 2071],
    [1096, 2081, 5888, 2071],
    [2859, -2125, -4254, 1365],
    [-4254, 1365, -4254, 1365],
    [9000, -3500, -6200, 1000],
    [5888, 2071, -22, 523],
  ];
  for (const [x, z, u, v] of trips) {
    const start = reference.closestConnected(x, z),
      end = reference.closestConnected(u, v);
    const points = path(x, z, u, v);
    const actual = [];
    for (let i = 0; i < points.length; i += 3) {
      assert.equal(points[i + 2], 0);
      const node = reference.closestConnected(points[i], points[i + 1]);
      assert.equal(node.x, points[i]);
      assert.equal(node.z, points[i + 1]);
      if (actual.length) assert(actual.at(-1).next.includes(node));
      actual.push(node);
    }
    assert.equal(actual[0], start);
    assert.equal(actual.at(-1), end);
    assert(
      Math.abs(weight(reference.route(start, end)) - weight(actual)) < 1e-6,
    );
  }
  // Cover coordinates outside signed 16-bit range, a duplicate and a
  // disconnected street. One-way restrictions apply to traffic only.
  const split = await unpack(
    packRoutes([
      [19000, 0, 19001, 0, 12, "", 0],
      [-34000, 0, 0, 0, 7, "", 1],
      [0, 0, -34000, 0, 7, "", 1],
      [0, 0, 18000, 0, 10, "", 1],
    ]),
  );
  assert.deepEqual(
    [...split(19000, 0, -34000, 0)],
    [18000, 0, 0, 0, 0, 0, -34000, 0, 0],
  );
  assert.throws(() => packRoutes([[0, 0, 65536, 0, 12, "", 0]]));
  // Three junctions at one x/z. The vertical road and diagonal were
  // flattened in the legacy streets. Detours must use the actual ramps.
  const crossing = [
    [-80, 0, 0, 0, 10, "", 0],
    [0, 0, 80, 0, 10, "", 0],
    [-80, 0, 0, -80, 10, "", 0],
    [80, 0, 0, 80, 10, "", 0],
    [-80, 0, -80, -80, 10, "", 0],
    [80, 0, 80, 80, 10, "", 0],
  ];
  const spans = [
    { x: 0, z: -80, u: 0, v: 0, a: 0, b: 17, w: 12, oneWay: 1, kind: "ramp" },
    { x: 0, z: 0, u: 0, v: 80, a: 17, b: 0, w: 12, oneWay: 1, kind: "ramp" },
    {
      x: -80,
      z: -80,
      u: 0,
      v: 0,
      a: 0,
      b: 23,
      w: 12,
      oneWay: -1,
      kind: "tunnel",
    },
    {
      x: 0,
      z: 0,
      u: 80,
      v: 80,
      a: 23,
      b: 0,
      w: 12,
      oneWay: -1,
      kind: "tunnel",
    },
    { x: 0, z: -80, u: 0, v: 80, a: 0, b: 0, w: 3, oneWay: 0, kind: "foot" },
  ];
  const flat = crossing.concat(
    spans.slice(0, 4).map((s) => [s.u, s.v, s.x, s.z, s.w, "", 0]),
  );
  const layered = await unpack(packRoutes(flat, spans));
  const local = roadGraph(crossing, extent(crossing), spans);
  const ground = local.closest(0, 0);
  assert.equal(ground.layer, undefined);
  assert.equal(ground.next.length, 2);
  assert.equal(local.nearbyNodes(0, 0, 0).length, 3);
  assert.equal(local.closest(0, -80).next.length, 2);
  for (const s of [spans[0], spans[2]]) {
    const start = local.closestConnected(0, 0, false, s);
    assert.equal(start.layer, s.b);
    assert.equal(start.traffic.length, 1);
    assert.equal(start.traffic[0].z, 80 * s.oneWay);
    const route = local.route(start, ground);
    assert.equal(route.length, 4);
    const points = [...layered(0, 0, 0, 0, s)];
    assert.deepEqual(points.slice(0, 3), [0, 0, s.b]);
    assert.deepEqual(points.slice(-3), [0, 0, 0]);
    assert.equal(points.length, 12);
    assert.equal(Math.abs(points[4]), 80);
  }
  assert.deepEqual([...layered(0, 0, 0, 0)], [0, 0, 0]);
  assert.throws(() => packRoutes(crossing, [{ ...spans[0], b: 65536 }]));
  console.log(
    "City routing passed on",
    roads.length,
    "roads in",
    data.length,
    "compressed bytes",
  );
}
