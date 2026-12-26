import { roadGraph, type Node } from "./roadGraph";
import type { Road } from "./region";
import type { Span } from "./structureTypes";

export function makeTraffic(
  roadsNear: (x: number, z: number, radius: number) => Road[],
  coreGraph: ReturnType<typeof roadGraph>,
  bounds: number[],
  spansNear: (x: number, z: number, radius: number) => Span[] = () => [],
) {
  const coreHasMain = coreGraph.network.some((n) => n.main && !n.layer);
  let graph: typeof coreGraph | undefined = coreGraph;
  let cx = Infinity,
    cz = Infinity,
    hasMain = coreHasMain;

  // A true result tells the caller to refresh any actor's retained nodes.
  function update(x: number, z: number) {
    const edge = Math.min(
      x - bounds[0],
      bounds[1] - x,
      z - bounds[2],
      bounds[3] - z,
    );
    // Separate entry and exit thresholds to avoid rebuilding at a seam.
    if (edge >= (graph === coreGraph ? 360 : 480)) {
      if (graph === coreGraph) return false;
      graph = coreGraph;
      hasMain = coreHasMain;
      return true;
    }
    if (graph && graph !== coreGraph && Math.hypot(x - cx, z - cz) < 170)
      return false;

    // Include both ends of long segments crossing the window. Even after
    // moving 170 m we still cover the traffic recycling radius of 145 m.
    const roads = roadsNear(x, z, 480);
    const spans = spansNear(x, z, 480);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    function include(a: number, b: number, u: number, v: number) {
      if (a === u && b === v) return;
      left = Math.min(left, a, u);
      right = Math.max(right, a, u);
      top = Math.min(top, b, v);
      bottom = Math.max(bottom, b, v);
    }
    for (const [a, b, u, v] of roads) include(a, b, u, v);
    for (const s of spans) if (s.kind !== "foot") include(s.x, s.z, s.u, s.v);
    const old = graph;
    graph =
      left === Infinity
        ? undefined
        : roadGraph(roads, [left, right, top, bottom], spans);
    cx = x;
    cz = z;
    hasMain = graph?.network.some((n) => n.main && !n.layer) ?? false;
    return graph !== old;
  }

  function closest(
    x: number,
    z: number,
    main = false,
    connected = false,
    span?: Span,
  ): Node {
    if (graph) return graph.closest(x, z, main && hasMain, connected, span);
    // No actor can spawn here. Keep the usual return type for parked cars
    // and walkers whose navigation fields are inactive.
    return { id: -1, x, z, main: false, component: -1, next: [], traffic: [] };
  }

  function nearbyNodes(x: number, z: number, radius: number) {
    return graph?.nearbyNodes(x, z, radius) ?? [];
  }

  function current(n: Node) {
    // IDs are local to one graph. Never feed an old ID to a new graph's A*.
    return graph?.network[n.id] === n
      ? n
      : nearbyNodes(n.x, n.z, 0).find((p) => p.layer === n.layer);
  }
  function route(start: Node, end: Node) {
    const a = current(start),
      b = current(end);
    return graph && a && b ? graph.route(a, b) : [];
  }
  return { update, closest, nearbyNodes, current, route };
}
