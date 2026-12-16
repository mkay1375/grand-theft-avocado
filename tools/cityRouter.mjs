import { gzipSync } from "node:zlib";
import { roadGraph } from "../src/roadGraph.ts";
import { routeArrays } from "../src/cityGraph.ts";

function extent(roads) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const [x, z, u, v] of roads) {
    if (![x, z, u, v].every(Number.isInteger))
      throw Error("Expected whole-metre road coordinates");
    left = Math.min(left, x, u);
    right = Math.max(right, x, u);
    top = Math.min(top, z, v);
    bottom = Math.max(bottom, z, v);
  }
  if (right - left > 65535 || bottom - top > 65535)
    throw Error("Road coordinates exceed the Tehran routing grid");
  return [left, right, top, bottom];
}

export function connectedNodes(roads) {
  const { network, closestConnected } = roadGraph(roads, extent(roads));
  const { component } = closestConnected(0, 0);
  return network.filter((n) => n.component === component);
}

// Reuse the original street graph offline. Keep only the largest connected
// component so even a destination on an isolated access road is reachable.
export function packRoutes(roads, onConnected) {
  const nodes = connectedNodes(roads);
  onConnected?.(nodes);
  const ids = new Uint32Array(roads.length * 2);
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
  const bytes = new ArrayBuffer(20 + count * 5 + 4 * edges);
  new Int32Array(bytes, 0, 5).set([1, count, edges, left, top]);
  const { xy, links, flags } = routeArrays(bytes);
  let k = 0;
  for (const [i, node] of nodes.entries()) {
    if (node.next.length > 127)
      throw Error("Too many roads at " + [node.x, node.z]);
    xy[2 * i] = node.x - left;
    xy[2 * i + 1] = node.z - top;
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
    for (let i = 0; i < points.length; i += 2) {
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
    [18000, 0, 0, 0, -34000, 0],
  );
  assert.throws(() => packRoutes([[0, 0, 65536, 0, 12, "", 0]]));
  console.log(
    "City routing passed on",
    roads.length,
    "roads in",
    data.length,
    "compressed bytes",
  );
}
