import { roads, dist, bounds } from "./city";
export type Node = {
  x: number;
  z: number;
  next: Node[];
  traffic: Node[];
  main: boolean;
};
const nodes = new Map<number, Node>();
function node(x: number, z: number, w: number) {
  const k = x * 10000 + z;
  if (!nodes.has(k)) nodes.set(k, { x, z, next: [], traffic: [], main: false });
  const n = nodes.get(k)!;
  n.main ||= w >= 10;
  return n;
}
for (const [x, z, u, v, w, , oneWay] of roads) {
  const a = node(x, z, w),
    b = node(u, v, w);
  a.next.push(b);
  b.next.push(a);
  a.traffic.push(b);
  if (!oneWay) b.traffic.push(a);
}
export const network = [...nodes.values()].filter(
  (n) =>
    n.x >= bounds[0] &&
    n.x <= bounds[1] &&
    n.z >= bounds[2] &&
    n.z <= bounds[3],
);
export function closest(x: number, z: number, main = false) {
  let best = Infinity,
    at = network[0];
  for (const n of network) {
    if (main && !n.main) continue;
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < best) {
      best = d;
      at = n;
    }
  }
  return at;
}
export function route(start: Node, end: Node) {
  const frontier = [start],
    score = new Map([[start, 0]]),
    prev = new Map<Node, Node>();
  while (frontier.length) {
    frontier.sort((a, b) => score.get(b)! - score.get(a)!);
    const n = frontier.pop()!;
    if (n === end) {
      const path = [n];
      while (path[0] !== start) path.unshift(prev.get(path[0])!);
      return path;
    }
    for (const v of n.next) {
      const cost =
        score.get(n)! + dist(v.x, v.z, n.x, n.z) * (v.main ? 1 : 1.75);
      if (cost < (score.get(v) ?? Infinity)) {
        prev.set(v, n);
        score.set(v, cost);
        if (!frontier.includes(v)) frontier.push(v);
      }
    }
  }
  return [start, end];
}
