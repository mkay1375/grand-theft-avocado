import { project } from "./osm.mjs";
import { inside, key } from "./structuresCity.mjs";

// Keep the mapped bridge centreline. A flight of steps is represented by
// its smooth walking surface, with treads fitted by the mesh generator.
export function footbridges(ways, roads, spans, height, id, emit) {
  const foot = new Map(),
    flights = new Map(),
    decks = [];
  const occupied = new Set(spans.map((s) => key(s.x, s.z, s.u, s.v)));
  function point(x, z) {
    const k = [x, z].join();
    if (!foot.has(k))
      foot.set(k, { x, z, id: id(), ground: height(x, z), links: [] });
    return foot.get(k);
  }
  // Model Tabiat as a single broad deck. Its auxiliary paths and
  // overlooks in OSM are all parts of that same structure.
  const overlooks = new Set([
    451826579, 451826580, 632827899, 704108430, 1428776589, 1428776592,
    1428776593, 1428776594, 1428776595,
  ]);
  for (const { id: wayId, tags: t, geometry } of ways) {
    if (overlooks.has(wayId)) continue;
    if (t.highway === "steps") {
      const a = project(geometry[0]),
        b = project(geometry.at(-1));
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d > 3 && d < 32)
          flights.set(p.join(), Math.atan2(q[1] - p[1], q[0] - p[0]));
      }
      continue;
    }
    if (!t.bridge || !/^(footway|pedestrian|path)$/.test(t.highway)) continue;
    const path = geometry.map(project);
    if (!path.every(([x, z]) => inside(x, z))) continue;
    let length = 0;
    for (let i = 1; i < path.length; i++)
      length += Math.hypot(
        path[i][0] - path[i - 1][0],
        path[i][1] - path[i - 1][1],
      );
    // Small stream crossings and long elevated trails are outside the
    // scope of a pedestrian overpass with landings on either side.
    if (length < 14 || length > 350) continue;
    const name = t["name:en"] || t.name || "";
    const w =
      name === "Tabiat Bridge"
        ? 6
        : Math.max(2, Math.min(5, Number(t.width) || 3));
    let p = point(...path[0]);
    for (let i = 1; i < path.length; i++) {
      const q = point(...path[i]);
      const k = key(p.x, p.z, q.x, q.z);
      if (p !== q && !occupied.has(k)) {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        decks.push({ p, q, w, name, d });
        p.links.push({ to: q, d });
        q.links.push({ to: p, d });
        occupied.add(k);
      }
      p = q;
    }
  }

  // Check potential stair runs against the game streets, whose artificial
  // widths need not leave the original OSM stairs clear. Also sample raised
  // carriageways when estimating the pedestrian bridge's required height.
  const cells = new Map();
  const cell = (x) => Math.floor(x / 64);
  function index(x, z, u, v, w, s) {
    const road = { x, z, u, v, w, s };
    const pad = w / 2 + 3;
    for (
      let i = cell(Math.min(x, u) - pad);
      i <= cell(Math.max(x, u) + pad);
      i++
    )
      for (
        let j = cell(Math.min(z, v) - pad);
        j <= cell(Math.max(z, v) + pad);
        j++
      ) {
        const k = i * 10000 + j;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(road);
      }
  }
  for (const [x, z, u, v, w] of roads) index(x, z, u, v, w);
  for (const s of spans)
    if (s.y0 > 0 || s.y1 > 0) index(s.x, s.z, s.u, s.v, s.w, s);
  function nearby(x, z, deck, landing = false) {
    let value = deck ? height(x, z) + 5.9 : 0;
    for (const r of cells.get(cell(x) * 10000 + cell(z)) ?? []) {
      const { x: a, z: b, u, v, w, s } = r;
      if (deck && !s) continue;
      const dx = u - a,
        dz = v - b;
      const t = Math.max(
        0,
        Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)),
      );
      const separation = Math.hypot(x - a - dx * t, z - b - dz * t) - w / 2;
      if (!deck) {
        // Do not let a stair landing in the middle of a travel lane
        // win over a flight that only grazes a pavement edge.
        const lane =
          s?.kind === "foot"
            ? separation < 1.3
            : landing && w / 2 + separation < 3.8;
        value = Math.max(value, 1.8 - separation + (lane ? 30 : 0));
      } else if (separation < 1.5) {
        const road =
          (height(a, b) + s.y0) * (1 - t) + (height(u, v) + s.y1) * t;
        // High stacked viaducts leave room for a pedestrian deck below.
        if (road < height(x, z) + 11) value = Math.max(value, road + 5.1);
      }
    }
    return value;
  }
  for (const p of foot.values()) p.y = p.ground + 6.55;
  for (const { p, q, d } of decks) {
    const n = Math.ceil(d / 4);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const floor = nearby(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, true);
      const extra = floor - ((1 - t) * p.y + t * q.y);
      if (extra > 0) {
        p.y += extra;
        q.y += extra;
      }
    }
  }
  // At an unconnected crossing, leave room for the lower bridge's
  // canopy. Lift the whole crossing link before smoothing its approaches.
  for (const [i, { p, q }] of decks.entries()) {
    const dx = q.x - p.x,
      dz = q.z - p.z;
    for (let j = 0; j < i; j++) {
      const { p: a, q: b } = decks[j];
      const ex = b.x - a.x,
        ez = b.z - a.z,
        det = dx * ez - dz * ex;
      if (!det) continue;
      const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / det;
      const u = ((a.x - p.x) * dz - (a.z - p.z) * dx) / det;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      const delta = p.y + t * (q.y - p.y) - (a.y + u * (b.y - a.y));
      const rise = 4.2 - Math.abs(delta);
      if (rise <= 0) continue;
      for (const v of delta > 0 ? [p, q] : [a, b]) v.y += rise;
    }
  }
  // Smooth short links beside raised crossings and across the ravines.
  for (let step = 0; step < 20; step++)
    for (const { p, q, d } of decks) {
      p.y = Math.max(p.y, q.y - 0.09 * d);
      q.y = Math.max(q.y, p.y - 0.09 * d);
    }
  for (const { p, q, w, name } of decks) emit(p, q, w, name, 0, "foot");
  for (const p of foot.values()) {
    if (p.links.length !== 1) continue;
    const [{ to }] = p.links;
    const out = Math.atan2(p.z - to.z, p.x - to.x);
    // Prefer the mapped stairs where present. Otherwise estimate a
    // landing in the clearest direction beside the footbridge.
    const azimuth = flights.get([p.x, p.z].join());
    const angles = [
      out + Math.PI / 2,
      out - Math.PI / 2,
      out,
      out + Math.PI / 4,
      out - Math.PI / 4,
    ];
    // A flight that doubles back directly under a deck has no headroom.
    if (azimuth !== undefined && Math.cos(out - azimuth) > -0.8)
      angles.unshift(azimuth);
    let best = Infinity,
      landing;
    for (const angle of angles) {
      const d = (p.y - p.ground) / 0.48;
      const x = Math.round(p.x + d * Math.cos(angle)),
        z = Math.round(p.z + d * Math.sin(angle));
      if (!inside(x, z) || occupied.has(key(p.x, p.z, x, z))) continue;
      const ground = height(x, z);
      if ((p.y - ground) / Math.hypot(x - p.x, z - p.z) >= 0.68) continue;
      let score =
        Math.abs(ground - p.ground) * 0.35 +
        Math.max(0, Math.abs(ground - p.ground) - d * 0.115) * 20;
      for (let i = 1; i <= 6; i++)
        score += nearby(
          p.x + ((x - p.x) * i) / 6,
          p.z + ((z - p.z) * i) / 6,
          false,
          i >= 5,
        );
      if (angle === azimuth) score -= 2;
      if (score < best) {
        best = score;
        landing = { x, z, y: ground, ground, id: 0 };
      }
    }
    if (!landing) throw Error("No pedestrian landing at " + [p.x, p.z]);
    occupied.add(key(p.x, p.z, landing.x, landing.z));
    emit(p, landing, 2.4, "Steps", 0, "foot");
    // Reserve this flight so a neighbouring staircase won't cross it.
    index(p.x, p.z, landing.x, landing.z, 2.4, spans.at(-1));
  }
}

// Four generated flights descend through the outer lanes on the raised
// carriageways. Continue them farther down the verge or rotate toward
// open pavement, keeping the upper landing, deck and walking link intact.
export function clearLandings(spans) {
  const moves = new Map([
    ["-7264,18144,-7277,18141", [-7276, 18137]],
    ["2191,24361,2201,24384", [2176, 24384]],
    ["-357,11461,-358,11434", [-358, 11419]],
    ["-333,11460,-332,11487", [-332, 11503]],
  ]);
  for (const s of spans) {
    if (s.kind !== "foot" || s.name !== "Steps") continue;
    const landing = moves.get([s.x, s.z, s.u, s.v].join());
    if (landing) [s.u, s.v] = landing;
  }
}
