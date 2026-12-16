// Layout shared with tools/cityRouter.mjs. Coordinates are metre offsets
// within the city, links are signed deltas from the current node ID.
// A street usually continues at the next ID, so gzip compresses these well.
export function routeArrays(bytes: ArrayBuffer) {
  const [version, n, edges, left, top] = new Int32Array(bytes, 0, 5);
  if (
    version !== 1 ||
    n < 1 ||
    edges < 0 ||
    bytes.byteLength !== 20 + 5 * n + 4 * edges
  )
    throw Error("Invalid Tehran routing graph");
  return {
    n,
    left,
    top,
    xy: new Uint16Array(bytes, 20, 2 * n),
    links: new Int32Array(bytes, 20 + 4 * n, edges),
    flags: new Uint8Array(bytes, 20 + 4 * (n + edges), n),
  };
}

export function cityGraph(bytes: ArrayBuffer) {
  const { n, left, top, xy, links, flags } = routeArrays(bytes);
  const offsets = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + (flags[i] & 127);
  if (offsets[n] !== links.length) throw Error("Invalid Tehran route links");

  // Scan packed pairs in the worker, without a second citywide spatial index.
  function closest(x: number, z: number) {
    x -= left;
    z -= top;
    let best = Infinity,
      node = 0;
    for (let i = 0; i < n; i++) {
      const d = (xy[2 * i] - x) ** 2 + (xy[2 * i + 1] - z) ** 2;
      if (d < best) {
        best = d;
        node = i;
      }
    }
    return node;
  }

  // Reverse Dijkstra. Stop as soon as the driver is reached and keep the
  // frontier for wrong turns. Following the route needs no further search.
  const cost = new Float64Array(n),
    next = new Uint32Array(n);
  const heap = new Uint32Array(n + 1),
    position = new Int32Array(n);
  let size = 0,
    goal = -1;
  // One heap entry per node. Zero means unseen and -1 means settled.
  function offer(id: number, distance: number) {
    let i = position[id] || ++size;
    cost[id] = distance;
    while (i > 1) {
      const parent = heap[i >> 1];
      if (cost[parent] <= distance) break;
      heap[i] = parent;
      position[parent] = i;
      i >>= 1;
    }
    heap[i] = id;
    position[id] = i;
  }
  function pop() {
    const id = heap[1],
      tail = heap[size--];
    position[id] = -1;
    if (size > 0) {
      let i = 1;
      while (2 * i <= size) {
        let child = 2 * i;
        if (child < size && cost[heap[child + 1]] < cost[heap[child]]) child++;
        if (cost[heap[child]] >= cost[tail]) break;
        heap[i] = heap[child];
        position[heap[i]] = i;
        i = child;
      }
      heap[i] = tail;
      position[tail] = i;
    }
    return id;
  }
  return function path(x: number, z: number, u: number, v: number) {
    const start = closest(x, z),
      end = closest(u, v);
    if (goal !== end) {
      goal = end;
      size = 0;
      position.fill(0);
      offer(end, 0);
    }
    while (position[start] !== -1) {
      if (!size) throw Error("Disconnected Tehran routing graph");
      const id = pop();
      // roadGraph weights the forward destination. In reverse that is id.
      const weight = flags[id] & 128 ? 1 : 1.75;
      for (let k = offsets[id]; k < offsets[id + 1]; k++) {
        const from = id + links[k];
        if (from < 0 || from >= n) throw Error("Invalid Tehran route node");
        if (position[from] === -1) continue;
        const dx = xy[id * 2] - xy[from * 2],
          dz = xy[id * 2 + 1] - xy[from * 2 + 1];
        const distance = cost[id] + Math.hypot(dx, dz) * weight;
        if (position[from] && distance >= cost[from]) continue;
        next[from] = id;
        offer(from, distance);
      }
    }
    const points = [];
    for (let id = start; ; id = next[id]) {
      points.push(left + xy[2 * id], top + xy[2 * id + 1]);
      if (id === end) break;
    }
    return new Int32Array(points);
  };
}
