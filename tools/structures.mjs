// node tools/structures.mjs ways.json steps.json
// Overpass (overpass.openstreetmap.fr, 2026-12-26T19:18:17Z). Save each
// response as JSON. Inputs are OpenStreetMap contributors' data, ODbL 1.0.
// [out:json][timeout:90];
// (way[highway][bridge](35.555,51.075,35.836,51.622);
//  way[highway][tunnel](35.555,51.075,35.836,51.622);
//  way[highway][layer](35.555,51.075,35.836,51.622);
//  way[highway~"^((motorway|trunk)(_link)?|primary_link)$"](35.760,51.35,35.810,51.525););
// out geom;
//
// [out:json][timeout:90];
// way[highway=steps](35.555,51.075,35.836,51.622);
// out geom;
import { writeFileSync } from "node:fs";
import { extract, northBounds, readWays } from "./osm.mjs";
import { bridgeProfiles } from "./bridgeProfiles.mjs";
import { footbridges } from "./structuresFoot.mjs";
import { city, inside, key } from "./structuresCity.mjs";

const ways = readWays(process.argv.slice(2));
const { roads, height } = city();
const spans = [];
const existing = new Map();
const streets = new Map();
for (const r of roads) {
  const [x, z, u, v] = r;
  existing.set(key(x, z, u, v), r);
  for (const p of [[x, z].join(), [u, v].join()]) {
    if (!streets.has(p)) streets.set(p, []);
    streets.get(p).push(r);
  }
}

let nextId = 1;
const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const vertices = new Map(),
  edges = new Map();
function vertex(x, z) {
  const id = [x, z].join();
  if (!vertices.has(id))
    vertices.set(id, {
      x,
      z,
      ground: height(x, z),
      streets: streets.get(id) ?? [],
      links: [],
    });
  return vertices.get(id);
}
function add(r, level) {
  const [x, z, u, v, w, name, oneWay] = r;
  const id = key(x, z, u, v);
  if (edges.has(id) || !inside(x, z) || !inside(u, v) || (x === u && z === v))
    return;
  const p = vertex(x, z),
    q = vertex(u, v);
  const d = distance(p, q);
  const e = { p, q, w, name, oneWay, level, d };
  p.links.push({ to: q, e });
  q.links.push({ to: p, e });
  edges.set(id, e);
}

// The original extract deliberately dropped these links up to the first
// junction with a surviving street, including untagged sections of ramps.
// Use way IDs because several are unnamed and others have different names
// on opposite carriageways. Keep the lower Sadr Expressway independent.
const deck = "بزرگراه طبقاتی صدر";
const sadrLinks = new Set([
  375542004, 375545648, 375545651, 375545652, 375584476, 375989955, 375989968,
  375990010, 375990015, 375990028, 375990037, 438251665, 438251667, 486426754,
]);
const driver =
  /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(residential|unclassified|living_street)$/;
const bounds = [-32000, 16400, -3200, 27200];
for (const way of ways) {
  const { tags: t } = way;
  if (!driver.test(t.highway)) continue;
  const tunnel = t.tunnel === "yes" || t["name:en"] === "Niayesh Tunnel";
  const sadr = t.name === deck || sadrLinks.has(way.id);
  if (!tunnel && !sadr && !t.bridge) continue;
  const layer = Math.max(1, Math.min(3, Math.abs(Number(t.layer) || 1)));
  if (!sadr && !tunnel) {
    // Recover the exact clipped/subdivided game links. Ignore records that
    // no longer line up with this edition instead of overlaying a duplicate.
    for (const r of [
      ...extract([way], [], northBounds).roads,
      ...extract([way], [], bounds, northBounds).roads,
    ]) {
      const road = existing.get(key(...r));
      if (road) add(road, layer);
    }
    continue;
  }

  // Missing roads can gain more grade samples. Keep every original OSM
  // vertex for turns and merges. Never split a link already in the map.
  const name = sadr
    ? t.name === deck
      ? "Sadr Layered Highway"
      : "Sadr ramp"
    : t["name:en"] || t.name || "";
  const tags = {
    ...t,
    tunnel: undefined,
    name: undefined,
    "name:en": undefined,
  };
  for (const [x, z, u, v, w, , oneWay] of extract(
    [{ ...way, tags }],
    [],
    bounds,
  ).roads) {
    if (existing.has(key(x, z, u, v))) continue;
    const n = Math.ceil(Math.hypot(u - x, v - z) / 30);
    let a = x,
      b = z;
    for (let i = 1; i <= n; i++) {
      const c = Math.round(x + ((u - x) * i) / n),
        d = Math.round(z + ((v - z) * i) / n);
      add([a, b, c, d, w, name, oneWay], tunnel ? -layer : layer);
      a = c;
      b = d;
    }
  }
}

const remaining = (p) => p.streets.filter((r) => !edges.has(key(...r)));
// OSM usually marks just the span over the obstacle. Follow the original
// street in both directions to lay out the slopes. Stop at junctions
// so the retained surface streets meet the ramps at grade.
for (const start of [...vertices.values()]) {
  if (start.links.length !== 1) continue;
  const level = Math.sign(start.links[0].e.level);
  let p = start;
  for (let run = 0; run < 95;) {
    const open = remaining(p);
    if (open.length !== 1 || p.links.length !== 1) break;
    const road = open[0];
    add(road, level);
    const e = edges.get(key(...road));
    if (!e) break;
    run += e.d;
    p = e.p === p ? e.q : e.p;
  }
}

// Keep connected components with at least two exits to the shipped roads.
// Ways cut off at the playable boundary can have fewer.
const seen = new Set(),
  groups = [];
for (const seed of vertices.values()) {
  if (seen.has(seed)) continue;
  const group = new Set([seed]);
  let exits = 0;
  for (const p of group) {
    seen.add(p);
    p.sign = Math.sign(p.links[0].e.level);
    const mixed = p.links.some(({ e }) => Math.sign(e.level) !== p.sign);
    const exit = remaining(p).length > 0;
    if (exit) exits++;
    p.join = exit || mixed || p.links.length === 1;
    for (const { to } of p.links) group.add(to);
  }
  for (const p of group) p.active = exits >= 2;
  if (exits >= 2) groups.push(group);
}

// Measure distance to grade along the network. Two stacked roads can
// pass within a metre of one another in plan view.
const queue = [];
for (const p of vertices.values()) {
  p.run = p.join ? 0 : Infinity;
  if (p.join) queue.push(p);
}
for (let i = 0; i < queue.length; i++) {
  const p = queue[i];
  for (const { to, e } of p.links)
    if (to.run > p.run + e.d) {
      to.run = p.run + e.d;
      queue.push(to);
    }
}

// Work in absolute metres. The DEM includes rough terrain and occasional
// roofs. Smooth the deck between supports while constraining both the lift
// from the terrain and the climb on the approaches. OSM layers indicate
// vertical order. The offsets below are estimates in game metres.
for (const p of vertices.values()) {
  const level = Math.max(...p.links.map(({ e }) => Math.abs(e.level)));
  const nominal = (p.sign < 0 ? 10 : 8) + (level - 1) * 7;
  const lift = Math.min(nominal, 0.102 * p.run);
  p.target = p.ground + lift * p.sign;
  p.y = p.target;
  p.id = p.join ? 0 : nextId++;
}
for (let pass = 0; pass < 80; pass++) {
  for (const p of vertices.values()) {
    if (p.join) continue;
    let y = 0,
      total = 0;
    for (const { to, e } of p.links) {
      y += to.y / e.d;
      total += 1 / e.d;
    }
    const weight = 1 / total / (p.sign < 0 ? 160 ** 2 : 68 ** 2);
    const average = (y + weight * p.target) / (total + weight);
    const lower = Math.min(p.sign < 0 ? 8.4 : 6.7, p.run * 0.093);
    const upper = p.run * 0.155;
    const lift = Math.max(
      lower,
      Math.min(upper, (average - p.ground) * p.sign),
    );
    p.y = p.ground + lift * p.sign;
  }
}
// Constrain the absolute grade across a whole interchange at a time.
// Propagate the admissible height interval from every fixed ground join.
// Some northern approaches rise faster than 11.5% in the source DEM.
// Admit a steeper grade only where the given abutments require it.
function feasible(group, grade) {
  const queue = [...group];
  for (const p of group) {
    p.lo = p.join ? p.ground : p.sign > 0 ? p.ground + p.floor : -Infinity;
    p.hi = p.join ? p.ground : p.sign < 0 ? p.ground - p.floor : Infinity;
  }
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const { to, e } of p.links) {
      const rise = grade * e.d;
      if (to.lo < p.lo - rise || to.hi > p.hi + rise) {
        to.lo = Math.max(to.lo, p.lo - rise);
        to.hi = Math.min(to.hi, p.hi + rise);
        if (to.lo > to.hi) return false;
        queue.push(to);
      }
    }
  }
  return true;
}
for (const p of vertices.values()) {
  // The eastern portal of Resalat passes below Africa Street within
  // a few metres of the first mapped tunnel vertex. Seat the bore
  // beneath that crossing even where the terrain rises sharply.
  const resalat = p.links.some(({ e }) => e.name === "Resalat Tunnel");
  p.floor =
    p.sign < 0
      ? Math.min(8.1, p.run * (resalat ? 0.165 : 0.064))
      : Math.min(5.9, p.run * 0.032);
}
// Account for intervening crests and hollows on links that cross several
// terrain cells. On a ground join the renderer blends the native profile
// back in, so measure the same curved section here.
for (const { p, q, d, level } of edges.values()) {
  if (!p.active || (!p.id && !q.id)) continue;
  const sign = Math.sign(level);
  const steps = Math.ceil(d / 3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const ground = height(p.x + t * (q.x - p.x), p.z + t * (q.z - p.z));
    const fade = (!p.id ? 1 - t : !q.id ? t : 0) ** 2;
    const baseline = (1 - t) * p.ground + t * q.ground;
    const gap =
      sign * (baseline - ground) * (1 - fade) + (1 - t) * p.floor + t * q.floor;
    if (gap >= 0) continue;
    const a = p.run;
    const b = q.run;
    const correction = -gap / (a * (1 - t) + b * t);
    p.floor += a * correction;
    q.floor += b * correction;
  }
}
for (const group of groups) {
  let grade = 0.115;
  while (!feasible(group, grade)) grade += 0.005;
  // Clamp desired heights to the interval, then propagate the new upper
  // limits so that even a short link next to a long chord meets the grade.
  const queue = [...group];
  for (const p of group) p.y = Math.max(p.lo, Math.min(p.hi, p.y));
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const { to, e } of p.links)
      if (to.y > p.y + grade * e.d) {
        to.y = p.y + grade * e.d;
        queue.push(to);
      }
  }
}
function emit(p, q, w, name, oneWay, kind) {
  const offset = (p) => Math.round((p.y - p.ground) * 1000) / 1000;
  spans.push({
    x: p.x,
    z: p.z,
    u: q.x,
    v: q.z,
    w,
    name,
    oneWay,
    y0: offset(p),
    y1: offset(q),
    kind,
    a: p.id,
    b: q.id,
  });
}
for (const { p, q, w, name, oneWay, level, d } of edges.values()) {
  if (!p.active || (!p.id && !q.id)) continue;
  let kind = "ramp";
  if (level > 0 && Math.min(p.y - p.ground, q.y - q.ground) > 5.2)
    kind = "bridge";
  if (level < 0) {
    let cover = Infinity;
    const n = Math.ceil(d / 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      for (const side of [-w / 2, 0, w / 2]) {
        const ground = height(
          p.x + t * (q.x - p.x) + (side * (q.z - p.z)) / d,
          p.z + t * (q.z - p.z) - (side * (q.x - p.x)) / d,
        );
        cover = Math.min(cover, ground - (p.y + t * (q.y - p.y)));
      }
    }
    if (cover >= 6.6) kind = "tunnel";
  }
  emit(p, q, w, name, oneWay, kind);
}
footbridges(ways, roads, spans, height, () => nextId++, emit);
bridgeProfiles(spans, roads, height);
writeFileSync("public/structures.json", JSON.stringify(spans));
console.log(
  Object.fromEntries(
    ["bridge", "tunnel", "ramp", "foot"].map((kind) => [
      kind,
      spans.filter((s) => s.kind === kind).length,
    ]),
  ),
);
