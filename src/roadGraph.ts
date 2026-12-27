import type { Road } from "./region";
import type { Span } from "./structureTypes";

export type Node = {
  id: number;
  x: number;
  z: number;
  next: Node[];
  traffic: Node[];
  main: boolean;
  component: number;
  // Only nodes off the ground have a layer key and a span for placement.
  layer?: number;
  span?: Span;
};

const distance = (a: Node, b: Node) => Math.hypot(b.x - a.x, b.z - a.z);

// The route follows a bidirectional graph. Traffic separately observes
// one-way streets. Callers pass only ground roads plus the separate spans.
export function roadGraph(roads: Road[], bounds: number[], spans: Span[] = []) {
  const [left, right, top, bottom] = bounds;
  const inside = (x: number, z: number) =>
    x >= left && x <= right && z >= top && z <= bottom;
  const network: Node[] = [];
  const nodes = new Map<string | number, Node>();
  function node(x: number, z: number, width: number, layer = 0, span?: Span) {
    // A deck endpoint above a ground intersection can have identical x/z.
    // Only its own ramps and continuation segments share the numeric key.
    const key = layer || x + "/" + z;
    let n = nodes.get(key);
    if (!n) {
      n = {
        id: network.length,
        x,
        z,
        next: [],
        traffic: [],
        main: false,
        component: -1,
      };
      if (layer) {
        n.layer = layer;
        n.span = span;
      }
      network.push(n);
      nodes.set(key, n);
    }
    n.main ||= width >= 10;
    return n;
  }
  function link(
    x: number,
    z: number,
    u: number,
    v: number,
    w: number,
    oneWay: number,
    span?: Span,
  ) {
    if (!inside(x, z) || !inside(u, v) || (x === u && z === v)) return;
    const a = node(x, z, w, span?.a, span),
      b = node(u, v, w, span?.b, span);
    if (!a.next.includes(b)) {
      a.next.push(b);
      b.next.push(a);
    }
    if (oneWay !== -1 && !a.traffic.includes(b)) a.traffic.push(b);
    if (oneWay !== 1 && !b.traffic.includes(a)) b.traffic.push(a);
  }
  for (const [x, z, u, v, w, , oneWay] of roads) link(x, z, u, v, w, oneWay);
  for (const s of spans)
    if (s.kind !== "foot")
      link(s.x, s.z, s.u, s.v, s.roadWidth ?? s.w, s.oneWay, s);
  nodes.clear();
  if (!network.length) throw Error("No roads in the playable district");

  // Snap checkpoints to the largest connected component. A disconnected
  // service road can still support local traffic.
  let largest = network[0],
    size = 0;
  for (const root of network) {
    if (root.component !== -1) continue;
    const queue = [root];
    root.component = root.id;
    for (const n of queue) {
      for (const v of n.next) {
        if (v.component !== -1) continue;
        v.component = root.id;
        queue.push(v);
      }
    }
    if (queue.length > size) {
      largest = root;
      size = queue.length;
    }
  }

  const cell = 120;
  const col = (x: number) => Math.floor((x - left) / cell);
  const row = (z: number) => Math.floor((z - top) / cell);
  const stride = col(right) + 1;
  const cells: Node[][] = Array.from(
    { length: stride * (row(bottom) + 1) },
    () => [],
  );
  for (const n of network) cells[row(n.z) * stride + col(n.x)].push(n);

  function nearbyNodes(x: number, z: number, radius: number) {
    const matches: Node[] = [];
    const x1 = Math.max(0, col(x - radius)),
      x2 = Math.min(col(right), col(x + radius));
    const z1 = Math.max(0, row(z - radius)),
      z2 = Math.min(row(bottom), row(z + radius));
    for (let j = z1; j <= z2; j++)
      for (let i = x1; i <= x2; i++)
        for (const n of cells[j * stride + i])
          if ((x - n.x) ** 2 + (z - n.z) ** 2 <= radius * radius)
            matches.push(n);
    return matches;
  }

  function closest(
    x: number,
    z: number,
    main = false,
    connected = false,
    span?: Span,
  ) {
    // A car in a tunnel must stay on that link even when the surface
    // street has a closer vertex. Include at-grade joins at either end.
    if (span && span.kind !== "foot") {
      const endpoint = (x: number, z: number, layer: number) =>
        nearbyNodes(x, z, 0).find(
          (n) =>
            (n.layer ?? 0) === layer &&
            (!connected || n.component === largest.component),
        );
      const a = endpoint(span.x, span.z, span.a);
      const b = endpoint(span.u, span.v, span.b);
      if (a && b)
        return Math.hypot(a.x - x, a.z - z) <= Math.hypot(b.x - x, b.z - z)
          ? a
          : b;
      if (a) return a;
      if (b) return b;
    }
    const limit = Math.hypot(
      Math.max(Math.abs(x - left), Math.abs(x - right)),
      Math.max(Math.abs(z - top), Math.abs(z - bottom)),
    );
    if (!Number.isFinite(limit)) throw Error("Invalid search position");
    // A result in the current circle is nearer than any point not visited.
    for (let r = cell; ; r *= 2) {
      let at: Node | undefined,
        best = Infinity;
      for (const n of nearbyNodes(x, z, r)) {
        if (n.layer || (connected && n.component !== largest.component))
          continue;
        if (main && !n.main) continue;
        const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < best || (d === best && at && n.id < at.id)) {
          best = d;
          at = n;
        }
      }
      if (at) return at;
      if (r >= limit) return connected ? largest : network[0];
    }
  }

  const closestConnected = (x: number, z: number, main = false, span?: Span) =>
    closest(x, z, main, true, span);
  const cost = new Float64Array(network.length);
  const prev = new Int32Array(network.length);
  const recent = new Map<Node, Node[]>();

  function route(start: Node, end: Node): Node[] {
    if (start.component !== end.component) return [];
    if (start === end) return [start];
    // Reuse a suffix if the driver is still following this route.
    const cached = recent.get(end);
    if (cached) {
      const i = cached.indexOf(start);
      if (i !== -1) return cached.slice(i);
    }
    const frontier = new Frontier();
    cost.fill(Infinity);
    cost[start.id] = 0;
    frontier.push(start, 0, 0);
    while (frontier.items.length) {
      const { node: n, spent } = frontier.pop();
      if (spent !== cost[n.id]) continue;
      if (n === end) {
        const path = [end];
        for (let i = end.id; i !== start.id; i = prev[i])
          path.push(network[prev[i]]);
        path.reverse();
        recent.set(end, path);
        if (recent.size > 6) recent.delete(recent.keys().next().value!);
        return path.slice();
      }
      for (const v of n.next) {
        // Every edge costs at least its length, so straight-line distance
        // is a lower bound on the remaining cost.
        const next = spent + distance(n, v) * (v.main ? 1 : 1.75);
        if (next >= cost[v.id]) continue;
        cost[v.id] = next;
        prev[v.id] = n.id;
        frontier.push(v, next, next + distance(v, end));
      }
    }
    return [];
  }
  return { network, closest, closestConnected, nearbyNodes, route };
}

// A* min-heap. Cheaper paths are reinserted, and the old entries are
// discarded on pop instead of searching through the heap on each update.
class Frontier {
  items: { node: Node; spent: number; estimate: number }[] = [];
  push(node: Node, spent: number, estimate: number) {
    const items = this.items;
    let i = items.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (items[p].estimate <= estimate) break;
      items[i] = items[p];
      i = p;
    }
    items[i] = { node, spent, estimate };
  }
  pop() {
    const items = this.items;
    const first = items[0],
      last = items.pop()!;
    if (items.length) {
      let i = 0;
      while (2 * i + 1 < items.length) {
        let child = 2 * i + 1;
        if (
          child + 1 < items.length &&
          items[child + 1].estimate < items[child].estimate
        )
          child++;
        if (last.estimate <= items[child].estimate) break;
        items[i] = items[child];
        i = child;
      }
      items[i] = last;
    }
    return first;
  }
}
